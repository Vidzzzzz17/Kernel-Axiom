export const EMBEDDED_MODEL: string;
export const EMBEDDED_AGENT_MODEL: string;
export interface EngineStatus { supported: boolean; downloaded: boolean; running: boolean; installing: boolean }
export class EmbeddedEngine {
  constructor(base: string, options?: { profile?: "text" | "agent-preview" });
  status(): Promise<EngineStatus>;
  install(): Promise<EngineStatus>;
  start(): Promise<{origin: string; key: string}>;
  stop(): void;
}
