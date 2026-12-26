import { z } from "zod";
import { parseData } from "../data/storage";
import type { LunchData } from "../domain/types";
import { maxBytes, revisionFormat, sizeError, tokenFormat } from "./protocol";

const invalidResponse = "云端响应格式无效，请检查同步服务。";
const responseSchema = z.object({ data: z.unknown().optional(), revision: revisionFormat.nullable() });

async function request(token: string, body?: string) {
  const secret = token.trim();
  if (!tokenFormat.test(secret)) throw new Error("同步口令至少需要 32 位可见英文字符、数字或符号。");
  if (body && new TextEncoder().encode(body).length > maxBytes) throw new Error(sizeError);

  const response = await fetch("/api/sync", {
    method: body ? "PUT" : "GET",
    headers: {
      Authorization: `Bearer ${secret}`,
      ...(body && { "Content-Type": "application/json" }),
    },
    body,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  }).catch(() => {
    throw new Error("连接云端失败，请检查网络后重试。");
  });
  const result: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 413) throw new Error(sizeError);
    const error = z.object({ error: z.string() }).safeParse(result);
    throw new Error(error.success ? error.data.error : "同步服务暂时不可用。");
  }
  const parsed = responseSchema.safeParse(result);
  if (!parsed.success) throw new Error(invalidResponse);
  return parsed.data;
}

export async function pull(token: string): Promise<{ data: LunchData | null; revision: string | null }> {
  const { data, revision } = await request(token);
  if (data === null && revision === null) return { data, revision };
  if (!revision) throw new Error(invalidResponse);
  return { data: parseData(data), revision };
}

export async function push(token: string, data: LunchData, revision: string | null): Promise<string> {
  const result = await request(token, JSON.stringify({ data, revision }));
  if (!result.revision) throw new Error(invalidResponse);
  return result.revision;
}
