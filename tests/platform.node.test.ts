import test from "node:test";
import assert from "node:assert/strict";
import { readSSE } from "../src/lib/kernel/sse.ts";
import {
  configuredProviders,
  gatewayStream,
  providerHealth,
  validateChat,
} from "../src/lib/server/model-gateway.server.ts";
import { cloudHandler, readJSON } from "../src/lib/server/cloud.server.ts";
import { searchWeb } from "../src/lib/server/research.server.ts";
import { embeddingConfig } from "../src/lib/server/semantic-memory.server.ts";
import { workerHandler } from "../src/lib/server/worker.server.ts";

const encode = (s: string) => new TextEncoder().encode(s);
const frame = (s: string) =>
  `data: ${JSON.stringify({ choices: [{ delta: { content: s } }] })}\n\n`;
const stream = (s: string) => new Response(s, { headers: { "Content-Type": "text/event-stream" } });
const providers = [
  { id: "first", key: "never-expose", model: "configured", baseURL: "https://first.example/v1" },
  { id: "second", key: "other-secret", model: "fallback", baseURL: "https://second.example/v1" },
];
const input = { messages: [{ role: "user", content: "Hello" }] };

test("SSE retains split UTF-8, CRLF, multiline data and final frame", async () => {
  const bytes = encode('data: {"text":"☀️"}\r\n\r\ndata: one\ndata: two');
  const result: string[] = [];
  for await (const value of readSSE(
    new ReadableStream({
      start(c) {
        for (const byte of bytes) c.enqueue(new Uint8Array([byte]));
        c.close();
      },
    }),
  ))
    result.push(value);
  assert.deepEqual(result, ['{"text":"☀️"}', "one\ntwo"]);
});
test("SSE cancels the underlying reader when consumer stops", async () => {
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(encode("data: first\n\n"));
    },
    cancel() {
      cancelled = true;
    },
  });
  for await (const value of readSSE(body)) {
    assert.equal(value, "first");
    break;
  }
  assert.equal(cancelled, true);
});
test("SSE rejects oversized frames", async () => {
  await assert.rejects(async () => {
    for await (const _ of readSSE(new Response("data: " + "a".repeat(270000)).body!)) {
      /* Consume until the size guard rejects. */
    }
  });
});
test("gateway falls back before first useful token and retains all output", async () => {
  const calls: string[] = [];
  const fetcher: typeof fetch = async (url, options) => {
    calls.push(String(url));
    const body = JSON.parse(String(options?.body));
    assert.notEqual(body.model, "client-model");
    return calls.length === 1
      ? new Response("private failure detail", { status: 429 })
      : stream(frame("Hello") + frame(" world") + "data: [DONE]\n\n");
  };
  const response = await gatewayStream(
    { ...input, model: "client-model", baseURL: "https://evil.example" },
    providers,
    new AbortController().signal,
    fetcher,
  );
  const result = await response.text();
  assert.equal(calls.length, 2);
  assert.match(result, /Hello/);
  assert.match(result, / world/);
  assert.match(result, /\[DONE\]/);
  assert.doesNotMatch(result, /secret|private failure/);
});
test("empty and embedded-error providers trigger fallback", async () => {
  for (const first of ["data: [DONE]\n\n", 'data: {"error":{"message":"secret"}}\n\n']) {
    let calls = 0;
    const response = await gatewayStream(input, providers, new AbortController().signal, async () =>
      stream(++calls === 1 ? first : frame("ok") + "data: [DONE]\n\n"),
    );
    assert.match(await response.text(), /ok/);
    assert.equal(calls, 2);
  }
});
test("gateway never switches provider after output begins", async () => {
  let calls = 0;
  const response = await gatewayStream(input, providers, new AbortController().signal, async () => {
    calls++;
    return stream(frame("partial"));
  });
  const body = await response.text();
  assert.match(body, /interrupted/);
  assert.equal(calls, 1);
});
test("gateway cancellation cancels upstream and does not retry", async () => {
  let calls = 0,
    cancelled = false;
  const controller = new AbortController();
  const response = await gatewayStream(input, providers, controller.signal, async () => {
    calls++;
    return new Response(
      new ReadableStream({
        start(c) {
          c.enqueue(encode(frame("ready")));
        },
        cancel() {
          cancelled = true;
        },
      }),
      { headers: { "Content-Type": "text/event-stream" } },
    );
  });
  await response.body!.cancel();
  assert.equal(cancelled, true);
  assert.equal(calls, 1);
});
test("missing provider credentials fail with actionable configuration error", async () => {
  assert.deepEqual(configuredProviders({ GROQ_API_KEY: "secret" }), []);
  await assert.rejects(
    gatewayStream(input, [], new AbortController().signal),
    /No cloud model configured/,
  );
  assert.throws(() => validateChat({ messages: [{ role: "root", content: "x" }] }), /role/);
  assert.throws(
    () =>
      configuredProviders({
        COMPATIBLE_API_KEY: "x",
        COMPATIBLE_MODEL: "x",
        COMPATIBLE_BASE_URL: "http://localhost:80",
      }),
    /URL/,
  );
});
test("cloud API rejects missing auth, cross-origin mutations and missing infrastructure", async () => {
  const env = {
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_PUBLISHABLE_KEY: "publishable",
  };
  let fetches = 0;
  const noFetch: typeof fetch = async () => {
    fetches++;
    throw new Error("Must not fetch");
  };
  assert.equal(
    (await cloudHandler(new Request("https://kernel.example/api/cloud/agents"), env, noFetch))
      .status,
    401,
  );
  assert.equal(
    (
      await cloudHandler(
        new Request("https://kernel.example/api/cloud/agents", {
          method: "POST",
          headers: { origin: "https://evil.example" },
        }),
        env,
        noFetch,
      )
    ).status,
    403,
  );
  assert.equal(
    (await cloudHandler(new Request("https://kernel.example/api/cloud/agents"), {}, noFetch))
      .status,
    503,
  );
  assert.equal(fetches, 0);
});
test("API ignores forged owner and uses verified user plus RLS credentials", async () => {
  const id = "00000000-0000-4000-8000-000000000001";
  const env = {
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_PUBLISHABLE_KEY: "publishable",
  };
  let inserted: Record<string, string> | undefined;
  const response = await cloudHandler(
    new Request("https://kernel.example/api/cloud/agents", {
      method: "POST",
      headers: {
        origin: "https://kernel.example",
        cookie: "kernel_session=user-token",
        "content-type": "application/json",
      },
      body: JSON.stringify({ name: "Researcher", instructions: "Analyze", user_id: "victim" }),
    }),
    env,
    async (url, options) => {
      if (String(url).endsWith("/auth/v1/user")) return Response.json({ id });
      assert.equal(new Headers(options?.headers).get("Authorization"), "Bearer user-token");
      if (String(url).includes("kernel_consume_quota")) return Response.json(true);
      inserted = JSON.parse(String(options?.body));
      return Response.json([inserted]);
    },
  );
  assert.equal(response.status, 201);
  assert.equal(inserted?.["user_id"], id);
});
test("request body limit is enforced before JSON parse", async () => {
  await assert.rejects(
    readJSON(
      new Request("https://kernel.example", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "x".repeat(100),
      }),
      20,
    ),
    /too large/,
  );
});
test("worker cannot be invoked with absent or incorrect secret", async () => {
  const response = await workerHandler(new Request("https://kernel.example/api/worker"), {});
  assert.equal(response.status, 401);
});

test("free mode keeps keys off the wire and never falls back on quota exhaustion", async () => {
  const env = {
    VITE_KERNEL_FREE_ONLY: "true",
    GROQ_API_KEY: "unused",
    GROQ_MODEL: "paid",
    COMPATIBLE_BASE_URL: "https://paid.example",
    COMPATIBLE_MODEL: "paid",
    COMPATIBLE_API_KEY: "unused",
    BRAVE_SEARCH_API_KEY: "unused",
    EMBEDDING_BASE_URL: "https://paid.example",
    EMBEDDING_API_KEY: "unused",
    EMBEDDING_MODEL: "paid",
    EMBEDDING_DIMENSIONS: "128",
  };
  const free = configuredProviders(env);
  const signal = new AbortController().signal;
  const calls: string[] = [];
  const fetcher: typeof fetch = async (url, options) => {
    calls.push(String(url));
    assert.equal(new Headers(options?.headers).has("authorization"), false);
    if (options?.method === "POST") {
      assert.equal(JSON.parse(String(options.body)).model, "openai-fast");
      return new Response("private quota detail", { status: 429 });
    }
    return new Response("[]");
  };
  await assert.rejects(gatewayStream({ ...input, model: "paid" }, free, signal, fetcher), {
    status: 429,
  });
  await assert.rejects(gatewayStream({ ...input, provider: "groq" }, free, signal, fetcher), {
    status: 400,
  });
  assert.equal((await providerHealth(free, fetcher))[0]?.reachable, true);
  assert.equal(embeddingConfig(env), null);
  await assert.rejects(searchWeb("example", env, signal, fetcher), /disabled in free mode/);
  assert.deepEqual(calls, [
    "https://text.pollinations.ai/openai/chat/completions",
    "https://text.pollinations.ai/models",
  ]);
});
