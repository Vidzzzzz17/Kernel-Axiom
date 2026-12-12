import { readSSE } from "../kernel/sse.ts";

export type Environment = Record<string, string | undefined>;
export type Provider = { id: string; baseURL: string; key: string; model: string };
export class GatewayError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.status = status;
  }
}

/** Provider credentials and model allowlist come only from server configuration. */
export function configuredProviders(env: Environment): Provider[] {
  if (env["VITE_KERNEL_FREE_ONLY"] === "true")
    return [
      {
        id: "pollinations",
        baseURL: "https://text.pollinations.ai/openai",
        key: "",
        model: "openai-fast",
      },
    ];
  const definitions = [
    ["groq", "GROQ", "https://api.groq.com/openai/v1"],
    ["openrouter", "OPENROUTER", "https://openrouter.ai/api/v1"],
    ["gemini", "GEMINI", "https://generativelanguage.googleapis.com/v1beta/openai"],
    ["compatible", "COMPATIBLE", env["COMPATIBLE_BASE_URL"] ?? ""],
  ];
  return definitions.flatMap(([id, prefix, baseURL]) => {
    const key = env[`${prefix}_API_KEY`],
      model = env[`${prefix}_MODEL`];
    if (!id || !baseURL || !key || !model) return [];
    const url = new URL(baseURL);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash)
      throw new GatewayError("Invalid server provider URL.", 503);
    return [{ id, key, model, baseURL: baseURL.replace(/\/$/, "") }];
  });
}

export function validateChat(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new GatewayError("Expected a chat request.", 400);
  const body = input as Record<string, unknown>;
  if (!Array.isArray(body["messages"]) || !body["messages"].length || body["messages"].length > 200)
    throw new GatewayError("Provide 1–200 messages.", 400);
  for (const message of body["messages"]) {
    if (!message || !["system", "user", "assistant", "tool"].includes(message.role))
      throw new GatewayError("Invalid message role.", 400);
    if (
      typeof message.content !== "string" &&
      !(
        message.role === "assistant" &&
        message.content === null &&
        Array.isArray(message.tool_calls)
      )
    )
      throw new GatewayError("Text messages are required by this endpoint.", 400);
    if (message.role === "tool" && typeof message.tool_call_id !== "string")
      throw new GatewayError("Missing tool call ID.", 400);
  }
  if (
    body["tools"] !== undefined &&
    (!Array.isArray(body["tools"]) ||
      body["tools"].length > 32 ||
      body["tools"].some(
        (t) =>
          !t ||
          t.type !== "function" ||
          !/^[a-zA-Z0-9_-]{1,64}$/.test(t.function?.name ?? "") ||
          !t.function?.parameters ||
          typeof t.function.parameters !== "object",
      ))
  )
    throw new GatewayError("Invalid tool definitions.", 400);
  return {
    messages: body["messages"],
    ...(body["tools"] ? { tools: body["tools"] } : {}),
    stream: true,
    max_tokens: 4096,
  };
}

function meaningful(frame: {
  choices?: { delta?: { content?: string; tool_calls?: unknown[] } }[];
}) {
  return frame.choices?.some((c) => c.delta?.content || c.delta?.tool_calls?.length);
}

/** Fail over only before a useful output frame; never concatenate different models. */
export async function gatewayStream(
  input: unknown,
  providers: Provider[],
  signal: AbortSignal,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  const body = validateChat(input);
  if (!providers.length)
    throw new GatewayError(
      "No cloud model configured. Set a provider API key and model on the server.",
      503,
    );
  const requested = (input as Record<string, unknown>)["provider"];
  const candidates =
    requested && requested !== "auto" ? providers.filter((p) => p.id === requested) : providers;
  if (!candidates.length) throw new GatewayError("That provider is not configured.", 400);
  const started = Date.now();
  for (const provider of candidates) {
    signal.throwIfAborted();
    const aborter = new AbortController();
    const relay = () => aborter.abort(signal.reason);
    signal.addEventListener("abort", relay, { once: true });
    // Classic can queue consecutive requests. Worker and client cancellation still win.
    const firstTimer = setTimeout(() => aborter.abort(), provider.key ? 12000 : 65000);
    const budget = provider.key ? 55000 : 85000;
    const totalTimer = setTimeout(() => aborter.abort(), budget - (Date.now() - started));
    const cleanup = () => {
      clearTimeout(firstTimer);
      clearTimeout(totalTimer);
      signal.removeEventListener("abort", relay);
      aborter.abort();
    };
    let iterator: AsyncGenerator<string> | undefined;
    try {
      const upstream = await fetcher(`${provider.baseURL}/chat/completions`, {
        method: "POST",
        redirect: "error",
        signal: aborter.signal,
        headers: {
          "Content-Type": "application/json",
          ...(provider.key ? { Authorization: `Bearer ${provider.key}` } : {}),
        },
        body: JSON.stringify({ ...body, model: provider.model }),
      });
      if (
        !upstream.ok ||
        !upstream.body ||
        !upstream.headers.get("content-type")?.includes("text/event-stream")
      ) {
        await upstream.body?.cancel();
        if (provider.id === "pollinations" && upstream.status === 429)
          throw new GatewayError("The free model is busy. Try again later.", 429);
        throw new GatewayError("Provider unavailable.");
      }
      iterator = readSSE(upstream.body, aborter.signal);
      let first = "";
      for (;;) {
        const next = await iterator.next();
        if (next.done) break;
        const frame = next.value;
        if (frame === "[DONE]") throw new GatewayError("Empty provider response.");
        const parsed = JSON.parse(frame);
        if (parsed.error) throw new GatewayError("Provider rejected the request.");
        if (meaningful(parsed)) {
          first = frame;
          break;
        }
      }
      if (!first) throw new GatewayError("Empty provider response.");
      clearTimeout(firstTimer);
      const enc = new TextEncoder();
      let finished = false;
      const send = (value: string) => enc.encode(`data: ${value}\n\n`);
      const active = iterator;
      return new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(send(first));
          },
          async pull(controller) {
            if (finished) return;
            try {
              const next = await active.next();
              if (next.done)
                throw new GatewayError("The model connection ended early. Retry the response.");
              if (next.value === "[DONE]") {
                finished = true;
                controller.enqueue(send("[DONE]"));
                controller.close();
                cleanup();
                await active.return(undefined);
                return;
              }
              const parsed = JSON.parse(next.value);
              if (parsed.error)
                throw new GatewayError("The model stopped responding. Retry the response.");
              controller.enqueue(send(next.value));
            } catch {
              finished = true;
              controller.enqueue(
                send(
                  JSON.stringify({
                    error: {
                      message: "The model connection was interrupted. Retry the response.",
                      status: 502,
                    },
                  }),
                ),
              );
              controller.close();
              cleanup();
              await active.return(undefined);
            }
          },
          async cancel() {
            finished = true;
            cleanup();
            await active.return(undefined);
          },
        }),
        {
          headers: {
            "Content-Type": "text/event-stream",
            "Cache-Control": "no-store",
            "X-Accel-Buffering": "no",
            "X-Kernel-Provider": provider.id,
          },
        },
      );
    } catch (error) {
      cleanup();
      await iterator?.return(undefined);
      signal.throwIfAborted();
      if (provider.id === "pollinations") {
        if (error instanceof GatewayError && error.status === 429) throw error;
        throw new GatewayError("Free model unavailable. Please try again later.", 503);
      }
      if (Date.now() - started >= 45000) break;
    }
  }
  throw new GatewayError(
    "All configured cloud providers are unavailable. Check server credentials, model access and quotas.",
    503,
  );
}

export async function providerHealth(providers: Provider[], fetcher: typeof fetch = fetch) {
  return Promise.all(
    providers.map(async (p) => {
      try {
        const url = p.key ? `${p.baseURL}/models` : "https://text.pollinations.ai/models";
        const response = await fetcher(url, {
          headers: p.key ? { Authorization: `Bearer ${p.key}` } : {},
          signal: AbortSignal.timeout(5000),
          redirect: "error",
        });
        const ok = response.ok;
        await response.body?.cancel();
        return { provider: p.id, model: p.model, reachable: ok, status: response.status };
      } catch {
        return { provider: p.id, model: p.model, reachable: false, status: 0 };
      }
    }),
  );
}
