import type { Settings } from "./types";

/** Built-in providers are fixed endpoints; custom providers retain their configuration. */
export function normalizeProviderSettings(settings: Settings): Settings {
  if (settings.provider === "demo")
    return {
      ...settings,
      provider: "opensource",
      baseUrl: "/api/opensource",
      model: "openai-fast",
    };
  if (settings.provider === "cloud")
    return {
      ...settings,
      baseUrl: "/api/cloud",
      model: ["auto", "groq", "openrouter", "gemini", "compatible"].includes(settings.model)
        ? settings.model
        : "auto",
    };
  if (settings.provider === "opensource")
    return { ...settings, baseUrl: "/api/opensource", model: "openai-fast" };
  return settings;
}
