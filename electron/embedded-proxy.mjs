import { EMBEDDED_MODEL } from "./embedded-engine.mjs";
/** This route accepts only bounded text messages and never forwards arbitrary parameters. */
export async function embeddedProxy(request, engine, transport = fetch) {
  const url = new URL(request.url);
  if (url.protocol !== "app:" || url.host !== "kernel" || url.pathname !== "/api/local-embedded/chat/completions" || url.search || request.method !== "POST") return new Response("Unknown embedded route", { status: 404 });
  if (!request.headers.get("content-type")?.startsWith("application/json") || (request.headers.get("origin") && request.headers.get("origin") !== "app://kernel")) return new Response("Invalid embedded origin or content type",{status:403});
  let messages;
  try {
    const raw = await request.text();
    if (raw.length > 65536) return new Response("Local text request too large", { status: 413 });
    const data = JSON.parse(raw);
    if (!data || data.model !== EMBEDDED_MODEL || data.stream !== true || data.tools != null || !Array.isArray(data.messages) || !data.messages.length || data.messages.length > 100 || data.messages.some(m => !m || !["system","assistant","user"].includes(m.role) || typeof m.content !== "string" || m.tool_calls != null)) return new Response("Embedded provider accepts text-only messages", { status: 400 });
    messages = data.messages.map(({role,content})=>({role,content}));
  } catch { return new Response("Invalid text request", { status: 400 }); }
  try {
    if (!(await engine.status()).downloaded) return new Response("Download model in Settings first", { status: 503 });
    const session = await engine.start();
    request.signal.throwIfAborted();
    const response = await transport(session.origin + "/v1/chat/completions", {
      method: "POST", credentials:"omit", redirect:"error", signal:AbortSignal.any([request.signal,AbortSignal.timeout(120000)]),
      headers: {Authorization:"Bearer "+session.key,"Content-Type":"application/json",Accept:"text/event-stream"},
      body:JSON.stringify({model:EMBEDDED_MODEL,stream:true,temperature:0.2,max_tokens:1024,messages}),
    });
    // Do not expose upstream error content or headers (including credentials).
    if (!response.ok || !response.headers.get("content-type")?.includes("text/event-stream")) { await response.body?.cancel(); return new Response("Local text inference failed", { status: response.ok ? 502 : response.status }); }
    return new Response(response.body,{headers:{"Content-Type":"text/event-stream","Cache-Control":"no-store"}});
  } catch { return new Response("Embedded model unavailable", {status:502}); }
}
