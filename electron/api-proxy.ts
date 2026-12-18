const routes = new Map([
  ["/api/opensource/models", "GET"],
  ["/api/opensource/chat/completions", "POST"],
  ["/api/kernel/chat/completions", "POST"],
  ["/api/kernel/search", "POST"],
  ["/api/kernel/fetch", "POST"],
]);

/** Same-origin desktop gateway. Never forwards browser cookies, keys or arbitrary URLs. */
export async function proxyApi(request: Request, remote: string, transport: (url: string, init: RequestInit) => Promise<Response>): Promise<Response> {
  const url = new URL(request.url);
  const local = url.pathname.match(/^\/api\/local-ollama\/(11434|11435)\/(tags|chat\/completions)$/);
  const method = local ? (local[2] === "tags" ? "GET" : "POST") : routes.get(url.pathname);
  if (url.protocol !== "app:" || url.host !== "kernel" || !method || url.search || request.method !== method) return new Response("Unknown API route", { status: 404 });
  if(local) {
    const endpoint = `http://127.0.0.1:${local[1]}${local[2] === "tags" ? "/api/tags" : "/v1/chat/completions"}`;
    const body = method === "POST" ? await request.text() : null;
    if(body && body.length > 2 * 1024 * 1024) return new Response("Request too large",{status:413});
    if(method === "POST") {
      try { const j=JSON.parse(body ?? ""); if(!Array.isArray(j.messages)||!j.messages.length||j.messages.length>400||typeof j.model!=="string") return new Response("Invalid request",{status:400}); } catch { return new Response("Invalid request",{status:400}); }
    }
    try {
      const response=await transport(endpoint,{method,body,headers:{"Content-Type":"application/json",Accept:"application/json, text/event-stream"},credentials:"omit",redirect:"error",signal:request.signal});
      return new Response(response.body,{status:response.status,headers:{"Content-Type":response.headers.get("Content-Type")||"application/json","Cache-Control":"no-store"}});
    } catch { return Response.json({error:"Local Ollama unavailable."},{status:502}); }
  }
  if(url.pathname.startsWith("/api/opensource/"))return Response.json({error:"The anonymous hosted model is retired. Choose Local Ollama in Settings."},{status:410});
  let upstream: URL;
  try { upstream = new URL(remote); } catch { return new Response("Configure a secure backend URL", { status: 503 }); }
  if (upstream.protocol !== "https:" || upstream.username || upstream.password) return new Response("Configure a secure backend URL", { status: 503 });
  upstream.pathname = url.pathname;
  upstream.search = "";
  upstream.hash = "";
  const body = method === "POST" ? await request.arrayBuffer() : null;
  if (body && body.byteLength > 2 * 1024 * 1024) return new Response("Request too large", { status: 413 });
  try {
    const response = await transport(upstream.toString(), {
      method, body, headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
      credentials: "omit", redirect: "error", signal: request.signal,
    });
    return new Response(response.body, {
      status: response.status,
      headers: { "Content-Type": response.headers.get("Content-Type") || "application/json", "Cache-Control": "no-store" },
    });
  } catch {
    return Response.json({ error: "Cannot reach the hosted model service. Check the connection or choose another model in PC setup." }, { status: 502 });
  }
}
