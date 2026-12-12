import test from "node:test";
import assert from "node:assert/strict";
import {
  embedText,
  embeddingConfig,
  indexMemory,
  recallMemory,
} from "../src/lib/server/semantic-memory.server.ts";
import type { ServiceDatabase } from "../src/lib/server/service-database.server.ts";
const env = {
  EMBEDDING_BASE_URL: "https://embeddings.example/v1",
  EMBEDDING_API_KEY: "private",
  EMBEDDING_MODEL: "configured-model",
  EMBEDDING_DIMENSIONS: "3",
};

test("embeddings use server-selected model and validate vectors before persistence", async () => {
  const result = await embedText(
    "Saved preference",
    env,
    new AbortController().signal,
    async (_url, options) => {
      const body = JSON.parse(String(options?.body));
      assert.equal(body.model, "configured-model");
      assert.equal(body.input, "Saved preference");
      assert.equal(body.dimensions, undefined);
      assert.equal(new Headers(options?.headers).get("authorization"), "Bearer private");
      return Response.json({ data: [{ embedding: [1, 0, 0] }] });
    },
  );
  assert.deepEqual(result.vector, [1, 0, 0]);
  assert.equal(result.fingerprint.length, 64);
  assert.notEqual(
    embeddingConfig({ ...env, EMBEDDING_MODEL: "other" })?.fingerprint,
    result.fingerprint,
  );
  for (const vector of [
    [1, 2],
    [0, 0, 0],
    [1, "2", 3],
    [1, null, 3],
  ]) {
    await assert.rejects(
      embedText("x", env, new AbortController().signal, async () =>
        Response.json({ data: [{ embedding: vector }] }),
      ),
      /Invalid embedding/,
    );
  }
});

test("unconfigured semantic retrieval is explicitly lexical and remains owner scoped", async () => {
  const calls: unknown[] = [];
  const db = (async (path: string, body: unknown) => {
    calls.push({ path, body });
    return [];
  }) as ServiceDatabase;
  const result = await recallMemory(
    "owner-a",
    "agent-a",
    "preference",
    {},
    db,
    new AbortController().signal,
  );
  assert.equal(result.mode, "lexical");
  assert.deepEqual(calls, [
    {
      path: "rpc/kernel_recall_memory",
      body: {
        owner: "owner-a",
        agent: "agent-a",
        query_text: "preference",
        query_vector: null,
        model_key: null,
      },
    },
  ]);
});

test("indexing uses a conditional write and does not recreate deleted or changed memories", async () => {
  const db = (async (_path: string, body: Record<string, unknown>) => {
    assert.equal(body["owner"], "a");
    assert.equal(body["expected_content"], "Original");
    return false;
  }) as ServiceDatabase;
  const result = await indexMemory(
    { id: "memory", user_id: "a", content: "Original" },
    env,
    db,
    new AbortController().signal,
    async () => Response.json({ data: [{ embedding: [1, 0, 0] }] }),
  );
  assert.equal(result.status, "changed_or_deleted");
});
