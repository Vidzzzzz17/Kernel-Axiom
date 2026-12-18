import type { ProviderKind, Settings } from "./types";
import { secrets, isDesktop } from "./bridge";
import { normalizeProviderSettings, localOllamaPort, LOCAL_BASE, LOCAL_MODEL } from "./providerSettings";

export const PROVIDER_PRESETS: Record<ProviderKind, { label: string; baseUrl: string; model: string; needsKey: boolean }> = {
  opensource: { label: "Retired anonymous service", baseUrl: "/api/opensource", model: "openai-fast", needsKey: false },
  openrouterfree: { label: "Gemma (free, free key)", baseUrl: "https://openrouter.ai/api/v1", model: "google/gemma-4-31b-it:free", needsKey: true },
  kernel: { label: "Kernel AI (built in)", baseUrl: "/api/kernel", model: "openai/gpt-6-astra", needsKey: false },
  demo: { label: "Demo (simulated)", baseUrl: "", model: "", needsKey: false },
  openai: { label: "OpenAI-compatible", baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini", needsKey: true },
  openrouter: { label: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", model: "openai/gpt-4o-mini", needsKey: true },
  together: { label: "Together", baseUrl: "https://api.together.xyz/v1", model: "meta-llama/Llama-3.3-70B-Instruct-Turbo", needsKey: true },
  embedded: { label: "Built-in local text (no Ollama)", baseUrl: "/api/local-embedded", model: "qwen2.5-coder-1.5b-instruct-q4_k_m", needsKey: false },
  ollama: { label: "Local Ollama (no API key)", baseUrl: LOCAL_BASE, model: LOCAL_MODEL, needsKey: false },
};

/** Built-in calls stay same-origin; Electron's app:// handler forwards them server-side. */
export function resolveBase(base: string) {
  return base.replace(/\/$/, "");
}

export const apiKeyName = (p: ProviderKind) => `apiKey:${p}`;

export type WireMessage =
  | { role: "system" | "user"; content: string }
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
  if (provider === "embedded") return "Local text model could not respond. Open Settings → Model, download or verify the local model, and try a shorter text prompt.";
  if (provider === "ollama") {
    if (status === 404) return "The selected Ollama model is not installed. Open Settings → Model → Find models, choose an installed model, and save it.";
    if (!status || status === 502 || status === 503) return "Cannot reach the local Ollama model. Start Ollama, check Settings → Model → Find models, and confirm the model is installed.";
  }
  if (provider === "opensource" && (status === 402 || status === 429)) {
    return "The old anonymous hosted model is no longer a dependable free connection. Choose Local Ollama or an explicitly configured provider."
  }
  if (status === 402) return "AI credits are used up for this workspace. Add credits to keep going.";
  if (status === 429) return "Too many requests right now. Wait a moment and try again.";
  return raw;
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
export async function listOllamaModels(baseUrl: string, signal?: AbortSignal): Promise<string[]> {
  const port = isDesktop() ? localOllamaPort(baseUrl) : null;
  const root = baseUrl.replace(/\/v1\/?$/, "");
  const res = await fetch(port ? `/api/local-ollama/${port}/tags` : `${root}/api/tags`, { signal: signal ?? AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`Ollama answered ${res.status}`);
  const json = (await res.json()) as { models?: { name: string }[] };
  return (json.models ?? []).map((m) => m.name);
}

/** Fixed local endpoints only; do not probe hosted or arbitrary configured addresses. */
export async function discoverLocalOllama(baseUrl:string, preferredModel:string, signal?:AbortSignal):Promise<{baseUrl:string;models:string[]}> {
  const port=localOllamaPort(baseUrl);
  if (!port) return {baseUrl,models:await listOllamaModels(baseUrl,signal)};
  const candidates=[baseUrl,`http://127.0.0.1:${port==="11434"?"11435":"11434"}/v1`];
  let found:{baseUrl:string;models:string[]}|null=null, reachable=false;
  for (const candidate of candidates) {
    try {
      const combined=signal?AbortSignal.any([signal,AbortSignal.timeout(8000)]):AbortSignal.timeout(8000);
      const models=await listOllamaModels(candidate,combined);
      reachable=true;
      if (models.includes(preferredModel)) return {baseUrl:candidate,models};
      if(models.length && !found) found={baseUrl:candidate,models};
    } catch { if(signal?.aborted)throw signal.reason; }
  }
  if(found)return found;
  if(reachable)throw new ModelError("Ollama is running but has no models on ports 11434 or 11435. Install a model or start its existing model-library service, then click Find models.");
  throw new ModelError("Ollama is not reachable on ports 11434 or 11435. Start Ollama and try Find models. In a browser, only use a local origin that Ollama permits.");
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
  let settings = normalizeProviderSettings(opts.settings);
  if(settings.provider==="ollama" && localOllamaPort(settings.baseUrl || LOCAL_BASE)) {
    const local=await discoverLocalOllama(settings.baseUrl || LOCAL_BASE,settings.model || LOCAL_MODEL,opts.signal);
    if(!local.models.includes(settings.model || LOCAL_MODEL)) throw new ModelError("The selected local model is not installed. Open Settings → Model → Find models and choose one of: "+local.models.slice(0,8).join(", "));
    settings={...settings,baseUrl:local.baseUrl};
  }
  const preset = PROVIDER_PRESETS[settings.provider];
  if(settings.provider === "embedded") {
    if (!isDesktop() || !window.kernel?.embedded) throw new ModelError("Built-in model requires the Windows desktop app.");
    if (opts.tools?.length) throw new ModelError("Built-in local text model cannot use tools. Choose another model for Agent or PC control.");
    settings={...settings,baseUrl:preset.baseUrl,model:preset.model};
  }
  const key = preset.needsKey ? (opts.apiKey || await secrets.get(apiKeyName(settings.provider))) : undefined;
  if (preset.needsKey && !key) throw new Error("No API key set for this provider. Add it in Settings.");

  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (key) headers["Authorization"] = `Bearer ${key}`;
  if (settings.provider === "openrouter" || settings.provider === "openrouterfree") headers["X-Title"] = "Kernel Axiom";

  const port = settings.provider === "ollama" && isDesktop() ? localOllamaPort(settings.baseUrl || preset.baseUrl) : null;
  const base = port ? `/api/local-ollama/${port}` : resolveBase(settings.baseUrl || preset.baseUrl);
  const deadline = AbortSignal.timeout(180000);
  const signal = opts.signal ? AbortSignal.any([opts.signal, deadline]) : deadline;
  let res: Response;
  try { res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers,
    signal,
    body: JSON.stringify({
      model: settings.model || preset.model,
      messages: opts.messages,
      tools: opts.tools?.length ? opts.tools : undefined,
      stream: true,
    }),
  }); } catch (error) {
    if(opts.signal?.aborted) throw opts.signal.reason;
    if(deadline.aborted) throw new ModelError("Model connection timed out. Check Settings → Model and try a smaller installed model.");
    throw new ModelError(friendlyMessage(settings.provider, undefined, "Could not reach the model. Check Settings → Model, then test the connection."));
  }
  if (!res.ok || !res.body) {
    await res.body?.cancel().catch(() => undefined);
    throw new ModelError(friendlyMessage(settings.provider, res.status, `Model service returned HTTP ${res.status}. Check Settings → Model and test the connection.`), res.status);
  }

  if (!res.headers.get("content-type")?.includes("text/event-stream")) {
    const json = await res.json().catch(() => null);
    const message = json?.choices?.[0]?.message;
    if (!message || (typeof message.content !== "string" && !Array.isArray(message.tool_calls))) throw new ModelError("The provider did not return a valid chat reply. Check the model connection.");
    const text = typeof message.content === "string" ? message.content : "";
    const rawCalls: unknown = message.tool_calls ?? [];
    if (!Array.isArray(rawCalls) || !validToolCalls(rawCalls) ||
        (rawCalls.length && ["length", "content_filter"].includes(json.choices[0].finish_reason))) {
      throw new ModelError("The model did not complete valid tool requests. Retry instead of executing them.");
    }
    const toolCalls = rawCalls;
    if (!text.trim() && !toolCalls.length) throw new ModelError("The model returned an empty reply. Try another model.");
    if (text) opts.onToken(text);
    return { text, toolCalls };
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let text = "";
  const calls: ToolCall[] = [];
  let completed = false;

  try { stream: for (;;) {
    const { done, value } = await reader.read();
    signal.throwIfAborted();
    buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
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
          opts.onToken(delta.content);
        }
        for (const tc of delta.tool_calls ?? []) {
          const i = tc.index ?? 0;
          if (!Number.isInteger(i) || i < 0 || i >= 64) throw new ModelError("The provider returned an invalid tool call index.");
          calls[i] ??= { id: tc.id ?? `call_${i}`, type: "function", function: { name: "", arguments: "" } };
          if (tc.id) calls[i].id = tc.id;
          if (tc.function?.name) calls[i].function.name += tc.function.name;
          if (tc.function?.arguments) calls[i].function.arguments += tc.function.arguments;
        }
        if (["length", "content_filter"].includes(choice?.finish_reason) && calls.length) throw new ModelError("The model stopped before completing its tool requests. Retry instead of executing them.");
        // Some compatible servers send a terminal choice but never send [DONE] or close the socket.
        // A terminal tool choice still passes the full atomic validation below; plain stop never authorizes tools.
        if (choice?.finish_reason === "tool_calls") { completed = true; break stream; }
        if (choice?.finish_reason === "stop" && !calls.length) break stream;
      } catch (e) {
        if (e instanceof ModelError) throw e;
        throw new ModelError("The provider returned an invalid stream frame. Retry the request.");
      }
    }
    if (done) break;
  } } catch(error) {
    if(opts.signal?.aborted) throw opts.signal.reason;
    if(deadline.aborted) throw new ModelError("Model response timed out. Try a smaller local model or test your connection.");
    throw error;
  } finally { void reader.cancel().catch(() => undefined); reader.releaseLock(); }
  signal.throwIfAborted();
  if (calls.length && (!completed || !validToolCalls(calls.filter(Boolean)))) {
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
