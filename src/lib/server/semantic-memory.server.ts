import { createHash } from "node:crypto";
import type { Environment } from "./model-gateway.server.ts";
import type { ServiceDatabase } from "./service-database.server.ts";

export function embeddingConfig(env: Environment) {
  if (env["VITE_KERNEL_FREE_ONLY"] === "true") return null;
  const base = env["EMBEDDING_BASE_URL"],
    key = env["EMBEDDING_API_KEY"],
    model = env["EMBEDDING_MODEL"];
  if (!base || !key || !model) return null;
  const url = new URL(base);
  const dimensions = Number(env["EMBEDDING_DIMENSIONS"]);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !Number.isInteger(dimensions) ||
    dimensions < 1 ||
    dimensions > 3072
  )
    throw new Error("Invalid embedding configuration");
  const fingerprint = createHash("sha256")
    .update(`${url.href}|${model}|${dimensions}`)
    .digest("hex");
  return {
    base: base.replace(/\/$/, ""),
    key,
    model,
    dimensions,
    fingerprint,
    sendDimensions: env["EMBEDDING_SEND_DIMENSIONS"] === "true",
  };
}

export async function embedText(
  text: string,
  env: Environment,
  signal: AbortSignal,
  fetcher: typeof fetch = fetch,
) {
  const config = embeddingConfig(env);
  if (!config) throw new Error("Embeddings are not configured");
  if (!text.trim() || text.length > 16000) throw new Error("Invalid embedding input");
  const response = await fetcher(`${config.base}/embeddings`, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
    headers: { Authorization: `Bearer ${config.key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: config.model,
      input: text,
      ...(config.sendDimensions ? { dimensions: config.dimensions } : {}),
    }),
  });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error("Embedding provider unavailable");
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let raw = "",
    size = 0;
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      size += next.value.length;
      if (size > 262144) throw new Error("Embedding response exceeds limit");
      raw += decoder.decode(next.value, { stream: true });
    }
    raw += decoder.decode();
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  const vector: unknown = JSON.parse(raw).data?.[0]?.embedding;
  if (
    !Array.isArray(vector) ||
    vector.length !== config.dimensions ||
    vector.some((v) => typeof v !== "number" || !Number.isFinite(v) || Math.abs(v) > 1e20) ||
    !vector.some((v) => v !== 0)
  )
    throw new Error("Invalid embedding vector");
  return { vector: vector as number[], fingerprint: config.fingerprint };
}

export async function recallMemory(
  owner: string,
  agent: string | null,
  query: string,
  env: Environment,
  db: ServiceDatabase,
  signal: AbortSignal,
  fetcher: typeof fetch = fetch,
) {
  if (!query.trim() || query.length > 500) throw new Error("Invalid memory query");
  const configured = embeddingConfig(env);
  const embedding = configured ? await embedText(query, env, signal, fetcher) : null;
  const records = await db<{ id: string; category: string; content: string; score: number }[]>(
    "rpc/kernel_recall_memory",
    {
      owner,
      agent,
      query_text: query,
      query_vector: embedding ? JSON.stringify(embedding.vector) : null,
      model_key: embedding?.fingerprint ?? null,
    },
  );
  return {
    mode: embedding ? "semantic" : "lexical",
    records: records.map((m) => ({
      ...m,
      content: m.content.slice(0, 2000),
      truncated: m.content.length > 2000,
    })),
  };
}

export async function indexMemory(
  memory: { id: string; user_id: string; content: string },
  env: Environment,
  db: ServiceDatabase,
  signal: AbortSignal,
  fetcher: typeof fetch = fetch,
) {
  try {
    if (!embeddingConfig(env)) return { status: "not_configured" };
    const embedding = await embedText(memory.content, env, signal, fetcher);
    const indexed = await db("rpc/kernel_index_memory", {
      memory: memory.id,
      owner: memory.user_id,
      expected_content: memory.content,
      value: JSON.stringify(embedding.vector),
      model_key: embedding.fingerprint,
    });
    return { status: indexed ? "indexed" : "changed_or_deleted" };
  } catch {
    return { status: "failed" };
  }
}
