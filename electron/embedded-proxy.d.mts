import type { EmbeddedEngine } from "./embedded-engine.mjs";
export function embeddedProxy(request: Request, engine: EmbeddedEngine, transport?: typeof fetch): Promise<Response>;
