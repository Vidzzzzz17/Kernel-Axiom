/**
 * Bridge to the Electron preload (window.kernel). In the browser everything
 * falls back: secrets live in memory only, tools run against local IndexedDB.
 */
export type TaskJournalRecord =
  | { taskId: string; kind: "task-started" | "task-finished" | "task-stopped" | "task-failed"; at?: number }
  | { taskId: string; kind: "status"; label: string; state: string; at?: number }
  | { taskId: string; kind: "step"; stepId: string; title: string; status: string; at?: number }
  | { taskId: string; kind: "approval"; approvalId: string; action: string; decision: "allowed" | "denied"; at?: number }
  | { taskId: string; kind: "plan-created"; tasks: { id: string; title: string; dependsOn: string[] }[]; orderedIds: string[]; at?: number }
  | { taskId: string; kind: "subtask-state"; subtaskId: string; title: string; status: "pending" | "running" | "completed" | "failed" | "blocked" | "cancelled"; error?: string; at?: number };

export interface EmbeddedStatus { supported: boolean; downloaded: boolean; running: boolean; installing: boolean }
export interface VoiceResult { status: "recognized" | "empty" | "unavailable" | "cancelled" | "error"; text: string; confidence: number }
export interface KernelBridge {
  openGuide?: () => Promise<boolean>;
  voice?: { status(): Promise<{supported:boolean}>; recognize(): Promise<VoiceResult>; cancel(): Promise<void> };
  embedded?: { status(): Promise<EmbeddedStatus>; install(): Promise<EmbeddedStatus>; stop(): Promise<EmbeddedStatus> };
  computer?: {
    status(): Promise<{ supported: boolean; enabled: boolean; busy: boolean }>;
    enable(): Promise<{ supported: boolean; enabled: boolean; busy: boolean }>;
    stop(): Promise<{ supported: boolean; enabled: boolean; busy: boolean }>;
    execute(action: unknown): Promise<Record<string, unknown>>;
    onStopped(cb: () => void): () => void;
    onSteer(cb: (text: string) => void): () => void;
  };
  secrets: { get(name: string): Promise<string | null>; set(name: string, value: string): Promise<void> };
  taskJournal?: {
    record(event: TaskJournalRecord): Promise<void>;
    read(taskId: string, limit?: number): Promise<TaskJournalRecord[]>;
    beginRun(): Promise<string>;
    beginTask(runToken: string, taskId: string): Promise<string>;
    endTask(runToken: string, taskToken: string): Promise<boolean>;
    endRun(runToken: string): Promise<boolean>;
  };
  window?: { minimize(): void; toggleMaximize(): void; close(): void };
  workspace?: {
    choose(): Promise<string | null>;
    readFile(rel: string): Promise<string>;
    writeFile(rel: string, content: string): Promise<void>;
    runCode(code: string, lang: string, runToken: string, taskToken: string): Promise<{ stdout: string; stderr: string; code: number }>;
    runCommand(command: string, runToken: string, taskToken: string): Promise<{ stdout: string; stderr: string; code: number }>;
    listFiles(rel: string): Promise<{ name: string; dir: boolean }[]>;
    root(): Promise<string | null>;
  };
  onFocusCommandBar?(cb: () => void): () => void;
}

declare global {
  interface Window {
    kernel?: KernelBridge;
  }
}

const memory = new Map<string, string>();

export const isDesktop = () => typeof window !== "undefined" && !!window.kernel;

export const secrets = {
  async get(name: string) {
    if (typeof window !== "undefined" && window.kernel) return window.kernel.secrets.get(name);
    return memory.get(name) ?? null;
  },
  async set(name: string, value: string) {
    if (typeof window !== "undefined" && window.kernel) return window.kernel.secrets.set(name, value);
    memory.set(name, value);
  },
};

