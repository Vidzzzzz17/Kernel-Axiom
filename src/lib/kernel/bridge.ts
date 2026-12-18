/**
 * Bridge to the Electron preload (window.kernel). In the browser everything
 * falls back: secrets live in memory only, tools run against local IndexedDB.
 */
export interface EmbeddedStatus { supported: boolean; downloaded: boolean; running: boolean; installing: boolean }
export interface KernelBridge {
  embedded?: { status(): Promise<EmbeddedStatus>; install(): Promise<EmbeddedStatus>; stop(): Promise<EmbeddedStatus> };
  computer?: {
    openOverlay(): Promise<void>;
    setOverlayState(state: { running: boolean; blocked: boolean; pending: boolean; label: string; reply: string }): Promise<void>;
    onOverlayCommand(callback: (text: string) => void): () => void;
    onOverlaySetup(callback: () => void): () => void;
    status(): Promise<{ supported: boolean; enabled: boolean; busy: boolean }>;
    enable(): Promise<{ supported: boolean; enabled: boolean; busy: boolean }>;
    stop(): Promise<{ supported: boolean; enabled: boolean; busy: boolean }>;
    execute(action: unknown): Promise<Record<string, unknown>>;
    onStopped(cb: () => void): () => void;
  };
  secrets: { get(name: string): Promise<string | null>; set(name: string, value: string): Promise<void> };
  window?: { minimize(): void; toggleMaximize(): void; close(): void };
  workspace?: {
    choose(): Promise<string | null>;
    readFile(rel: string): Promise<string>;
    writeFile(rel: string, content: string): Promise<void>;
    runCode(code: string, lang: string): Promise<{ stdout: string; stderr: string; code: number }>;
    runCommand(command: string): Promise<{ stdout: string; stderr: string; code: number }>;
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

