// Run with Node 24 and server environment variables. No keys or generated text are logged.
// This makes real, billable provider calls; it is intentionally outside ordinary CI.
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { configuredProviders, gatewayStream } from "../src/lib/server/model-gateway.server.ts";
import { readSSE } from "../src/lib/kernel/sse.ts";

async function verify(providers, fetcher = fetch) {
  const started = performance.now();
  const signal = AbortSignal.timeout(60000);
  const response = await gatewayStream(
    { messages: [{ role: "user", content: "Reply with a single short greeting." }] },
    providers,
    signal,
    fetcher,
  );
  let characters = 0;
  let firstOutputMs;
  let completed = false;
  for await (const frame of readSSE(response.body, signal)) {
    if (frame === "[DONE]") {
      completed = true;
      break;
    }
    const parsed = JSON.parse(frame);
    assert.equal(Boolean(parsed.error), false, "Provider stream failed");
    for (const choice of parsed.choices ?? []) {
      const text = choice.delta?.content;
      if (typeof text === "string" && text.length) {
        firstOutputMs ??= Math.round(performance.now() - started);
        characters += text.length;
      }
    }
  }
  assert.ok(completed && characters > 0, "Provider did not complete a text response");
  return {
    provider: response.headers.get("X-Kernel-Provider"),
    firstOutputMs,
    elapsedMs: Math.round(performance.now() - started),
    characters,
  };
}

try {
  const providers = configuredProviders(process.env);
  if (!providers.length) {
    console.error("BLOCKED: configure a provider API key and model from .env.example.");
    process.exitCode = 2;
  } else {
    for (const provider of providers) {
      const result = await verify([provider]);
      assert.equal(result.provider, provider.id);
      console.log(JSON.stringify({ check: "real-provider-response", ...result }));
    }
    // Inject only the outage. The fallback response must come from the real provider.
    const unavailable = {
      id: "controlled-outage",
      baseURL: "https://outage.invalid/v1",
      key: "unused",
      model: "unused",
    };
    let failures = 0;
    const result = await verify([unavailable, providers[0]], async (url, options) => {
      if (String(url) === `${unavailable.baseURL}/chat/completions`) {
        failures++;
        return new Response(null, { status: 503 });
      }
      return fetch(url, options);
    });
    assert.equal(failures, 1);
    assert.equal(result.provider, providers[0].id);
    console.log(JSON.stringify({ check: "controlled-outage-real-fallback", ...result }));
    console.log(
      "PASS: live gateway checks. Auth, database and worker deployment are separate checks.",
    );
  }
} catch {
  // Provider/network errors can contain headers or request bodies. Do not print them.
  console.error("FAIL: live inference did not pass. Check provider access, quotas and network.");
  process.exitCode = 1;
}
