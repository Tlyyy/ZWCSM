import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { GET, PUT } from "../app/api/sync/route";
import { parseData } from "../data/storage";
import { pull, push } from "./client";
import { maxBytes } from "./protocol";

const token = "test-only".repeat(4);
const legacy = {
  app: "ZWCSM", schema: 2, categoryData: null, weeklyPlans: {}, dishRatings: { 1: 5 },
};

// 保留真实的客户端、路由与 Supabase 查询构造，仅替换网络传输。
function setup(t: TestContext, db: (request: Request) => Response | Promise<Response>) {
  const previous = process.env;
  process.env = {
    ...previous,
    SUPABASE_URL: "https://test.invalid",
    SUPABASE_SERVICE_ROLE_KEY: "server-only",
    SYNC_ROOM_ID: "table-for-four",
    SYNC_TOKEN: token,
  };
  delete process.env.SUPABASE_ANON_KEY;
  delete process.env.SYNC_KEY_BOX;
  t.after(() => { process.env = previous; });
  const queries: Request[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    if (url === "/api/sync") {
      const request = new Request(`https://local.invalid${url}`, init);
      return init.method === "PUT" ? PUT(request) : GET(request);
    }
    const query = new Request(url, init);
    queries.push(query);
    return db(query.clone());
  });
  return queries;
}

function generateCredentials(t: TestContext) {
  const cwd = mkdtempSync(join(tmpdir(), "zwcsm-sync-"));
  const file = join(cwd, "token");
  t.after(() => {
    rmSync(file, { force: true });
    rmdirSync(cwd);
  });
  const script = fileURLToPath(new URL("../../scripts/setup-sync.mjs", import.meta.url));
  const output = execFileSync(process.execPath, [script, file], { cwd, encoding: "utf8" });
  const password = readFileSync(file, "utf8").trim();
  const box = /^SYNC_KEY_BOX=([\w-]{80})$/m.exec(output)?.[1];
  assert.ok(box);
  assert.match(password, /^[\w-]{43}$/);
  assert.ok(!output.includes(password));
  return { box, password, output };
}

test("未配置或口令不符时不访问数据库，拒绝 URL 口令和旧版匿名请求", async t => {
  const queries = setup(t, () => Response.json([]));
  const anonymous = await GET(new Request(`https://local.invalid/api/sync?token=${token}`));
  assert.equal(anonymous.status, 401);
  assert.equal(anonymous.headers.has("access-control-allow-origin"), false);
  assert.match(anonymous.headers.get("cache-control") ?? "", /no-store/);
  await assert.rejects(pull("x".repeat(32)), /口令不正确/);
  process.env.SUPABASE_SERVICE_ROLE_KEY = token;
  await assert.rejects(pull(token), /尚未配置/);
  process.env.SUPABASE_SERVICE_ROLE_KEY = "server-only";
  delete process.env.SYNC_TOKEN;
  await assert.rejects(pull(token), /尚未配置/);
  assert.equal(queries.length, 0);
});

test("脚本生成的口令解锁后，仅向数据库发送 SQL 摘要对应的密钥，两种模式均忽略伪造请求头", async t => {
  const queries = setup(t, async request =>
    Response.json(request.method === "GET" ? [] : [await request.json()]));
  const get = (password: string) => GET(new Request("https://local.invalid/api/sync", {
    headers: { Authorization: `Bearer ${password}`, "x-zwcsm-key": "untrusted", apikey: "untrusted" },
  }));
  assert.equal((await get(token)).status, 200);
  assert.equal(queries[0].headers.has("x-zwcsm-key"), false);
  assert.equal(queries[0].headers.get("apikey"), "server-only");

  const { password, box, output } = generateCredentials(t);
  process.env.SUPABASE_ANON_KEY = "anonymous";
  process.env.SYNC_KEY_BOX = box;
  delete process.env.SYNC_ROOM_ID;
  assert.equal((await get(token)).status, 401);
  assert.equal(queries.length, 1);
  assert.equal((await get(password)).status, 200);
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.SYNC_TOKEN;
  const data = parseData(legacy);
  const revision = await push(password, data, null);
  await push(password, data, revision);
  await pull(password);
  assert.deepEqual(queries.slice(1).map(q => q.method), ["GET", "POST", "PATCH", "GET"]);
  assert.match(output, /->> 'x-zwcsm-key'/);
  assert.ok(output.includes("room_id = 'zwcsm'"));
  for (const query of queries.slice(1)) {
    if (query.method === "POST") assert.equal((await query.json()).room_id, "zwcsm");
    else assert.equal(new URL(query.url).searchParams.get("room_id"), "eq.zwcsm");
    assert.equal(query.headers.get("apikey"), "anonymous");
    assert.equal(query.headers.get("Authorization"), "Bearer anonymous");
    const key = query.headers.get("x-zwcsm-key");
    assert.ok(key && /^[\w-]{43}$/.test(key));
    assert.notEqual(key, password);
    assert.ok(!output.includes(key));
    const digest = createHash("sha256").update(key).digest("hex");
    assert.ok(output.includes(`= '${digest}'`));
  }
});

test("错误口令和损坏的密文均在访问数据库前被拒绝", async t => {
  const queries = setup(t, () => Response.json([]));
  const { password, box } = generateCredentials(t);
  process.env.SUPABASE_ANON_KEY = "anonymous";
  process.env.SYNC_KEY_BOX = box;
  const wrong = Buffer.from(password, "base64url");
  wrong[0] ^= 1;
  await assert.rejects(pull(wrong.toString("base64url")), /口令不正确/);
  await assert.rejects(pull(password + "="), /口令不正确/);
  const damaged = Buffer.from(box, "base64url");
  damaged[12] ^= 1;
  process.env.SYNC_KEY_BOX = damaged.toString("base64url");
  await assert.rejects(push(password, parseData(legacy), null), /口令不正确/);
  assert.equal(queries.length, 0);
});

test("单独的 anon 无法启用同步，专用配置缺失或格式错误时禁止回退到 service_role", async t => {
  const queries = setup(t, () => Response.json([]));
  const box = Buffer.alloc(60).toString("base64url");
  process.env.SYNC_KEY_BOX = box;
  await assert.rejects(pull(token), /尚未配置/);
  process.env.SUPABASE_ANON_KEY = "invalid key";
  await assert.rejects(pull(token), /尚未配置/);
  process.env.SUPABASE_ANON_KEY = "anonymous";
  for (const invalid of ["", " ", box.slice(1), box + "=", "+".repeat(80)]) {
    process.env.SYNC_KEY_BOX = invalid;
    await assert.rejects(pull(token), /尚未配置/);
  }
  delete process.env.SYNC_KEY_BOX;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  await assert.rejects(pull(token), /尚未配置/);
  assert.equal(queries.length, 0);
});

test("仅允许带版本号的有效新格式，按字节限制没有 Content-Length 的上传", async t => {
  const queries = setup(t, () => Response.json([]));
  function put(body: unknown) {
    return PUT(new Request("https://local.invalid/api/sync", {
      method: "PUT",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    }));
  }
  const data = parseData(legacy);
  assert.equal((await put({ data })).status, 400);
  assert.equal((await put({ data: legacy, revision: null })).status, 400);
  assert.equal((await put({ data: { version: 3 }, revision: null })).status, 400);
  assert.equal((await put({ data, revision: "yesterday" })).status, 400);
  assert.equal((await put({ data, revision: null, roomId: "other" })).status, 400);
  assert.equal((await put("菜".repeat(Math.ceil(maxBytes / 3)))).status, 413);
  assert.equal(queries.length, 0);
});

test("首次上传只能新建，旧结构可读，条件更新拒绝并发覆盖且保留微秒版本", async t => {
  let row: { data: unknown; updated_at: string } | null = null;
  const queries = setup(t, async request => {
    const params = new URL(request.url).searchParams;
    if (request.method === "POST") {
      if (row) return Response.json({ code: "23505" }, { status: 409 });
      row = await request.json();
    } else if (request.method === "PATCH") {
      if (params.get("updated_at") !== `eq.${row?.updated_at}`) return Response.json([]);
      row = await request.json();
    }
    return Response.json(row ? [row] : []);
  });
  assert.deepEqual(await pull(token), { data: null, revision: null });
  const data = parseData(legacy);
  const first = await push(token, data, null);
  assert.deepEqual(await pull(token), { data, revision: first });
  row = { data: legacy, updated_at: "2099-01-01T00:00:00.123456+00:00" };
  await assert.rejects(push(token, data, null), /已有其他版本/);
  const loaded = await pull(token);
  assert.deepEqual(loaded, { data, revision: row.updated_at });
  const current = await push(token, data, loaded.revision);
  assert.ok(Date.parse(current) > Date.parse(loaded.revision!));
  await assert.rejects(push(token, data, loaded.revision), /已有其他版本/);
  assert.equal((await pull(token)).revision, current);
  for (const query of queries) {
    if (query.method === "POST") assert.equal((await query.json()).room_id, "table-for-four");
    else assert.equal(new URL(query.url).searchParams.get("room_id"), "eq.table-for-four");
    assert.equal(query.headers.get("Authorization"), "Bearer server-only");
  }
});

test("云端损坏或数据库出错时不回传服务端错误详情", async t => {
  let failed = false;
  setup(t, () => failed
    ? Response.json({ message: "private", code: "42P01" }, { status: 400 })
    : Response.json([{ data: {}, updated_at: new Date().toISOString() }]));
  await assert.rejects(pull(token), /无法识别/);
  failed = true;
  await assert.rejects(pull(token), /云端数据库暂时不可用/);
});
