import { GatewayError, type Environment } from "./model-gateway.server.ts";

/** Results and citations originate from the search API, never generated URL text. */
export async function searchWeb(
  query: unknown,
  env: Environment,
  signal: AbortSignal,
  fetcher: typeof fetch = fetch,
) {
  if (typeof query !== "string" || !query.trim() || query.length > 500)
    throw new GatewayError("Provide a search query of 1–500 characters.", 400);
  if (env["VITE_KERNEL_FREE_ONLY"] === "true")
    throw new GatewayError(
      "Web search is disabled in free mode. Supply a public URL instead.",
      503,
    );
  const key = env["BRAVE_SEARCH_API_KEY"];
  if (!key)
    throw new GatewayError(
      "Web search is not configured. Set BRAVE_SEARCH_API_KEY on the server.",
      503,
    );
  const response = await fetcher(
    `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=6&text_decorations=false`,
    {
      headers: { "X-Subscription-Token": key, Accept: "application/json" },
      signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
      redirect: "error",
    },
  );
  if (!response.ok) {
    await response.body?.cancel();
    throw new GatewayError("Search provider is unavailable or rate limited.", 503);
  }
  const reader = response.body?.getReader();
  if (!reader) throw new GatewayError("Search response is empty.");
  let size = 0,
    raw = "";
  const decoder = new TextDecoder();
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      size += next.value.length;
      if (size > 1048576) throw new GatewayError("Search response exceeds limit.");
      raw += decoder.decode(next.value, { stream: true });
    }
    raw += decoder.decode();
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  const body = JSON.parse(raw);
  const results: { title: string; url: string; snippet: string }[] = [];
  for (const item of Array.isArray(body.web?.results) ? body.web.results.slice(0, 6) : []) {
    if (
      typeof item.url !== "string" ||
      typeof item.title !== "string" ||
      typeof item.description !== "string"
    )
      continue;
    try {
      const url = new URL(item.url);
      if (url.protocol !== "https:" || url.username || url.password) continue;
    } catch {
      continue;
    }
    results.push({
      title: item.title.slice(0, 300),
      url: item.url,
      snippet: item.description.slice(0, 2000),
    });
  }
  return {
    query,
    results,
    urls: results.map((r) => r.url),
    text: results.map((r, i) => `${i + 1}. ${r.title}\n${r.url}\n${r.snippet}`).join("\n\n"),
    retrievedAt: new Date().toISOString(),
  };
}
