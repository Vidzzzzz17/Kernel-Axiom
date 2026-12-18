import type { Settings } from "./types";

export const LOCAL_BASE = "http://127.0.0.1:11434/v1";
export const LOCAL_MODEL = "qwen3.5:2b-q4_K_M";
/** Migrate the retired anonymous Pollinations provider to local inference only.
 * Never automatically switch to a paid provider or send conversation data elsewhere. */
export function normalizeProviderSettings(settings: Settings): Settings {
  if (settings.provider === "opensource") return { ...settings, provider: "ollama", baseUrl: LOCAL_BASE, model: LOCAL_MODEL };
  return settings;
}

/** Only fixed loopback ports may bypass the renderer's CORS via the Electron bridge. */
export function localOllamaPort(baseUrl:string):string|null {
  try { const u = new URL(baseUrl); if(u.protocol==="http:" && (u.hostname==="127.0.0.1"||u.hostname==="localhost") && (u.port==="11434"||u.port==="11435") && /^\/v1\/?$/.test(u.pathname) && !u.username && !u.password && !u.search && !u.hash) return u.port; } catch { /* custom endpoint */ }
  return null;
}
