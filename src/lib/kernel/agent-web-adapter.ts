import { resolveBase } from "./modelClient";

export interface AgentWebResult {
  text?: string;
  title?: string;
  urls?: string[];
  error?: string;
}

async function post<T>(path: string, payload: Record<string, string>, signal: AbortSignal): Promise<T> {
  const response = await fetch(`${resolveBase("/api/kernel")}/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });
  if (!response.ok) {
    throw new Error(`Web request failed with HTTP ${response.status}.`);
  }
  return (await response.json()) as T;
}

/** Narrow web-service adapter. It performs no approvals or side effects. */
export function createAgentWebAdapter(signal: AbortSignal) {
  return {
    async fetchPage(url: string): Promise<string> {
      const result = await post<AgentWebResult>("fetch", { url }, signal);
      return result.error ? `Error: ${result.error}` : `Title: ${result.title ?? "Untitled"}\n\n${result.text ?? ""}`;
    },
    async search(query: string): Promise<string> {
      const result = await post<AgentWebResult>("search", { query }, signal);
      return result.error ? `Error: ${result.error}` : result.text || "No results.";
    },
  };
}
