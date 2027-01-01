import type { ProviderKind, Settings } from "./types";
import { secrets, isDesktop } from "./bridge";
import { normalizeProviderSettings } from "./providerSettings";

export const PROVIDER_PRESETS: Record<ProviderKind, { label: string; baseUrl: string; model: string; needsKey: boolean }> = {
  opensource: { label: "Legacy anonymous model · availability limited", baseUrl: "/api/opensource", model: "openai-fast", needsKey: false },
  openrouterfree: { label: "Gemma (free, free key)", baseUrl: "https://openrouter.ai/api/v1", model: "google/gemma-4-31b-it:free", needsKey: true },
  kernel: { label: "Kernel AI (built in)", baseUrl: "/api/kernel", model: "openai/gpt-6-astra", needsKey: false },
  demo: { label: "Demo (simulated)", baseUrl: "", model: "", needsKey: false },
  openai: { label: "OpenAI-compatible", baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini", needsKey: true },
  openrouter: { label: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", model: "openai/gpt-4o-mini", needsKey: true },
  together: { label: "Together", baseUrl: "https://api.together.xyz/v1", model: "meta-llama/Llama-3.3-70B-Instruct-Turbo", needsKey: true },
  embedded: { label: "Built-in local text (no Ollama)", baseUrl: "/api/local-embedded", model: "qwen2.5-coder-1.5b-instruct-q4_k_m", needsKey: false },
  ollama: { label: "Local (Ollama)", baseUrl: "http://localhost:11434/v1", model: "llama3.1", needsKey: false },
};

/** Built-in calls stay same-origin; Electron's app:// handler forwards them server-side. */
export function resolveBase(base: string) {
  return base.replace(/\/$/, "");
}

export const apiKeyName = (p: ProviderKind) => `apiKey:${p}`;

export type WireContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string; detail?: "auto" | "low" | "high" } };

export type WireMessage =
  | { role: "system"; content: string }
  | { role: "user"; content: string | WireContentPart[] }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[] | undefined }
  | { role: "tool"; tool_call_id: string; content: string };

export interface ToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

export interface ToolDef {
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown> };
}

/** Turn a raw provider failure into something the user can act on. */
export function friendlyMessage(provider: ProviderKind, status: number | undefined, raw: string): string {
  if (provider === "embedded") return "Local text model could not respond. Open Settings → Model, download or verify the local model, and try a shorter prompt.";
  if (provider === "opensource" && [401, 402, 403, 404, 429].includes(status ?? 0)) {
    return "The legacy anonymous model is unavailable or rate limited. Choose a local or configured model for reliable tasks; do not retry repeatedly.";
  }
  if (status === 402) return "AI credits are used up for this workspace. Add credits to keep going.";
  if (status === 429) return "Too many requests right now. Wait a moment and try again.";
  if (status === 401 || status === 403) return "The model refused access. Check your API key or choose another connection.";
  if (status === 404) return "Model not found. Check the model name and address.";
  if (status === 408 || status === 504) return "The model took too long to reply. Try a shorter request or switch connections.";
  if (status && status >= 500) return "The model service is unavailable. Try again later or change connection.";
  if (/image_url|image input|vision|multimodal|unsupported.*image|image.*unsupported/i.test(raw)) return "The selected model rejected image input.";
  return "The model could not answer this request. Check the connection or try a shorter message.";
}

export class ModelError extends Error {
  constructor(message: string, public status?: number) {
    super(message);
  }
}

export interface StreamResult {
  text: string;
  toolCalls: ToolCall[];
}

/** List the free open-source models (our own /api/opensource/models bridge). */
export async function listOpenSourceModels(): Promise<string[]> {
  const res = await fetch(`${resolveBase("/api/opensource")}/models`);
  if (!res.ok) throw new Error(`Open-source model list answered ${res.status}`);
  const json = (await res.json()) as { models?: string[] };
  return json.models ?? [];
}

/** List OpenRouter's free (":free") models. */
export async function listFreeOpenRouterModels(): Promise<string[]> {
  const res = await fetch("https://openrouter.ai/api/v1/models");
  if (!res.ok) throw new Error(`OpenRouter answered ${res.status}`);
  const json = (await res.json()) as { data?: { id: string }[] };
  return (json.data ?? []).map((m) => m.id).filter((id) => id.endsWith(":free"));
}

/** List local Ollama models (uses the native /api/tags endpoint). */
export async function listOllamaModels(baseUrl: string): Promise<string[]> {
  const root = baseUrl.replace(/\/v1\/?$/, "");
  const res = await fetch(`${root}/api/tags`);
  if (!res.ok) throw new Error(`Ollama answered ${res.status}`);
  const json = (await res.json()) as { models?: { name: string }[] };
  return (json.models ?? []).map((m) => m.name);
}

/** One streaming chat-completions call against any OpenAI-compatible endpoint. */
export async function streamChat(opts: {
  settings: Settings;
  messages: WireMessage[];
  tools?: ToolDef[];
  signal?: AbortSignal;
  onToken: (delta: string) => void;
  onReasoning?: (delta: string) => void;
  apiKey?: string;
}): Promise<StreamResult> {
  const settings = normalizeProviderSettings(opts.settings);
  const preset = PROVIDER_PRESETS[settings.provider];
  if (settings.provider === "embedded") {
    if (!isDesktop() || !window.kernel?.embedded) throw new ModelError("Built-in local text requires the Windows desktop app.");
    if (opts.tools?.length || opts.messages.some(m => typeof m.content !== "string" || m.role === "tool" || (m.role === "assistant" && m.tool_calls?.length))) throw new ModelError("Built-in local text cannot use tools or images. Choose another model for agent tasks.");
  }
  const key = preset.needsKey ? (opts.apiKey || await secrets.get(apiKeyName(settings.provider))) : undefined;
  if (preset.needsKey && !key) throw new Error("No API key set for this provider. Add it in Settings.");

  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (key) headers["Authorization"] = `Bearer ${key}`;
  if (settings.provider === "openrouter" || settings.provider === "openrouterfree") headers["X-Title"] = "Kernel Axiom";

  const deadline = AbortSignal.timeout(180_000);
  const signal = opts.signal ? AbortSignal.any([opts.signal, deadline]) : deadline;
  signal.throwIfAborted();
  const res = await fetch(`${resolveBase(settings.baseUrl || preset.baseUrl)}/chat/completions`, {
    method: "POST",
    headers,
    signal,
    body: JSON.stringify({
      model: settings.model || preset.model,
      messages: opts.messages,
      tools: opts.tools?.length ? opts.tools : undefined,
      stream: true,
    }),
  }).catch(() => {
    if (opts.signal?.aborted) throw opts.signal.reason;
    if (deadline.aborted) throw new ModelError("The model took too long to connect. Try another connection.");
    throw new ModelError("Could not reach the model. Check your network or local model connection.");
  });
  if (!res.ok || !res.body) {
    void res.body?.cancel().catch(() => undefined);
    throw new ModelError(friendlyMessage(settings.provider, res.status, ""), res.status);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let text = "";
  const calls: ToolCall[] = [];
  let completed = false;
  const cancel = () => { void reader.cancel().catch(() => undefined); };
  signal.addEventListener("abort", cancel, { once: true });

  try { stream: for (;;) {
    signal.throwIfAborted();
    const { done, value } = await reader.read();
    signal.throwIfAborted();
    buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
    if (buffer.length > 4 * 1024 * 1024) throw new ModelError("Provider frame exceeds the response limit.");
    const lines = buffer.split("\n");
    buffer = done ? "" : lines.pop() ?? "";
    for (const raw of lines) {
      const line = raw.trim();
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") { completed = true; break stream; }
      try {
        const json = JSON.parse(data);
        if (json.error) throw new ModelError(friendlyMessage(settings.provider, json.error.status, json.error.message ?? "Model error"), json.error.status);
        const choice = json.choices?.[0];
        const delta = choice?.delta ?? {};
        if (typeof delta.reasoning === "string") opts.onReasoning?.(delta.reasoning);
        else if (typeof delta.reasoning_content === "string") opts.onReasoning?.(delta.reasoning_content);
        if (typeof delta.content === "string" && delta.content) {
          text += delta.content;
          if (text.length > 2 * 1024 * 1024) throw new ModelError("Model response exceeds the allowed size.");
          opts.onToken(delta.content);
        }
        for (const tc of delta.tool_calls ?? []) {
          const i = tc.index ?? 0;
          if (!Number.isInteger(i) || i < 0 || i >= 64) throw new ModelError("The provider returned an invalid tool call index.");
          if ((tc.type != null && tc.type !== "function") ||
              (tc.id != null && typeof tc.id !== "string") ||
              (tc.function?.name != null && typeof tc.function.name !== "string") ||
              (tc.function?.arguments != null && typeof tc.function.arguments !== "string") ||
              (tc.id && calls[i]?.id && calls[i].id !== tc.id)) {
            throw new ModelError("The provider returned an invalid tool request.");
          }
          calls[i] ??= { id: tc.id ?? "", type: "function", function: { name: "", arguments: "" } };
          if (tc.id) calls[i].id = tc.id;
          if (tc.function?.name) calls[i].function.name += tc.function.name;
          if (tc.function?.arguments) calls[i].function.arguments += tc.function.arguments;
          if (calls[i].function.arguments.length > 2 * 1024 * 1024) throw new ModelError("Tool arguments exceed the allowed size.");
        }
        if (["length", "content_filter"].includes(choice?.finish_reason) && calls.length) throw new ModelError("The model stopped before completing its tool requests. Retry instead of executing them.");
        // Some compatible servers send a terminal choice but never send [DONE] or close the socket.
        // A terminal tool choice still passes the full atomic validation below; plain stop never authorizes tools.
        if (choice?.finish_reason === "tool_calls") { completed = true; break stream; }
        if (choice?.finish_reason === "stop") break stream;
      } catch (e) {
        if (e instanceof ModelError) throw e;
        throw new ModelError("The provider returned an invalid stream frame. Retry the request.");
      }
    }
    if (done) break;
  } } catch(error) {
    if(opts.signal?.aborted) throw opts.signal.reason;
    if(deadline.aborted) throw new ModelError("Model response timed out. Try a smaller local model or test your connection.");
    if (error instanceof ModelError) throw error;
    throw new ModelError("The connection dropped before the reply finished. Review any completed steps before trying again.");
  } finally { signal.removeEventListener("abort", cancel); cancel(); reader.releaseLock(); }
  signal.throwIfAborted();
  if (calls.length && (!completed || !validToolCalls(calls))) {
    throw new ModelError("The model did not complete valid tool requests. Retry instead of executing them.");
  }
  if (!text.trim() && !calls.some(c => c.function.name)) throw new ModelError("The model returned an empty reply. Try again or check your model connection.");
  return { text, toolCalls: calls.filter(Boolean) };
}


// Tool arguments must describe a complete object before reaching the agent loop.
function validToolArguments(raw: string): boolean {
  try {
    const value: unknown = JSON.parse(raw);
    return value !== null && typeof value === "object" && !Array.isArray(value);
  } catch { return false; }
}

// Validate every call atomically. Never execute a valid prefix of a malformed batch.
function validToolCalls(raw: unknown[]): raw is ToolCall[] {
  const ids = new Set<string>();
  for (const item of raw) {
    const call = item as Partial<ToolCall> | null;
    if (!call || call.type !== "function" || typeof call.id !== "string" || !call.id.trim() ||
        ids.has(call.id) || typeof call.function?.name !== "string" || !call.function.name.trim() ||
        typeof call.function.arguments !== "string" || !validToolArguments(call.function.arguments)) return false;
    ids.add(call.id);
  }
  return true;
}
