import { createDecipheriv, timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { parseData } from "../../../data/storage";
import { maxBytes, revisionFormat, sizeError, tokenFormat } from "../../../sync/protocol";

const upload = z.strictObject({
  data: z.looseObject({ version: z.literal(3) }),
  revision: revisionFormat.nullable(),
});

function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

function decode(value: string, bytes: number) {
  const buffer = Buffer.from(value, "base64url");
  return buffer.length === bytes && buffer.toString("base64url") === value ? buffer : null;
}

// 与 scripts/setup-sync.mjs 的格式一致。认证失败时不向 Supabase 发送任何请求。
function unlock(box: Buffer, token: string) {
  const password = decode(token, 32);
  if (!password) return null;
  try {
    const cipher = createDecipheriv("aes-256-gcm", password, box.subarray(0, 12));
    cipher.setAuthTag(box.subarray(-16));
    return Buffer.concat([cipher.update(box.subarray(12, -16)), cipher.final()]).toString("base64url");
  } catch {
    return null;
  }
}

async function readUpload(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return reply({ error: "仅接受 JSON 数据。" }, 415);
  }
  if (Number(request.headers.get("content-length")) > maxBytes) return reply({ error: sizeError }, 413);

  // 流式上传可能没有 Content-Length，按实际读取的字节数执行同一上限。
  const reader = request.body?.getReader();
  if (!reader) return reply({ error: "缺少同步内容。" }, 400);
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel();
        return reply({ error: sizeError }, 413);
      }
      text += decoder.decode(value, { stream: true });
    }
    const { data, revision } = upload.parse(JSON.parse(text + decoder.decode()));
    return { data: parseData(data), revision };
  } catch {
    return reply({ error: "同步内容或版本号无效，请检查本地数据。" }, 400);
  }
}

function syncConfig(request: Request) {
  const url = process.env.SUPABASE_URL?.trim();
  const room = process.env.SYNC_ROOM_ID?.trim() || "zwcsm";
  const token = /^Bearer ([!-~]+)$/.exec(request.headers.get("authorization") ?? "")?.[1] ?? "";
  const unavailable = () => reply({ error: "服务器尚未配置云端同步，仍可在本地使用。" }, 503);
  const denied = () => reply({ error: "同步口令不正确。" }, 401);
  if (!url) return unavailable();
  if (process.env.SYNC_KEY_BOX !== undefined) {
    const key = process.env.SUPABASE_ANON_KEY?.trim();
    const box = decode(process.env.SYNC_KEY_BOX.trim(), 60);
    if (!key || !/^[!-~]+$/.test(key) || !box) return unavailable();
    const syncKey = unlock(box, token);
    if (!syncKey) return denied();
    return { url, key, room, syncKey };
  }

  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const secret = process.env.SYNC_TOKEN?.trim();
  if (!key || !secret || secret === key || !tokenFormat.test(secret)) return unavailable();
  if (token.length !== secret.length || !timingSafeEqual(Buffer.from(token), Buffer.from(secret))) return denied();
  return { url, key, room, syncKey: null };
}

async function sync(request: Request) {
  const config = syncConfig(request);
  if (config instanceof Response) return config;
  const { url, key, syncKey, room } = config;

  try {
    const db = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: {
        headers: syncKey ? { "x-zwcsm-key": syncKey } : {},
        fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }),
      },
    });
    const table = db.from("lunch_states");
    if (request.method === "GET" || request.method === "HEAD") {
      const { data: row, error } = await table.select("data, updated_at").eq("room_id", room).maybeSingle();
      if (error) throw error;
      if (!row) return reply({ data: null, revision: null });
      try {
        return reply({ data: parseData(row.data), revision: row.updated_at });
      } catch {
        return reply({ error: "无法识别云端数据，请检查备份或服务版本。" }, 422);
      }
    }

    const payload = await readUpload(request);
    if (payload instanceof Response) return payload;
    const { data, revision } = payload;
    // 时间戳必须前进，避免同一毫秒内或服务器时钟回拨时旧版本仍可写入。
    const next = revision ? Math.max(Date.now(), Date.parse(revision) + 1) : Date.now();
    const values = { data, updated_at: new Date(next).toISOString() };
    const write = revision
      ? table.update(values).eq("room_id", room).eq("updated_at", revision)
      : table.insert({ room_id: room, ...values });
    const result = await write.select("updated_at").maybeSingle();
    if (result.error && result.error.code !== "23505") throw result.error;
    if (!result.data) {
      return reply({ error: "云端已有其他版本。请先备份本地数据，再拉取最新版本。" }, 409);
    }
    return reply({ revision: result.data.updated_at });
  } catch {
    return reply({ error: "云端数据库暂时不可用，请检查服务配置或稍后重试。" }, 502);
  }
}

export { sync as GET, sync as PUT };
