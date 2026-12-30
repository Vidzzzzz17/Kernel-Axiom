import type { Settings } from "./types";

/** Built-in providers are fixed endpoints; custom providers retain their configuration. */
export function normalizeProviderSettings(settings: Settings): Settings {
  if (settings.provider === "opensource") return { ...settings, baseUrl: "/api/opensource", model: "openai-fast" };
  if (settings.provider === "embedded") return { ...settings, baseUrl: "/api/local-embedded", model: "qwen2.5-coder-1.5b-instruct-q4_k_m" };
  return settings;
}