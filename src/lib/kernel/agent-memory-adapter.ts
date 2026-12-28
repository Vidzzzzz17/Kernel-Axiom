import type { ApprovalRequest } from "./types";
import type { AgentTaskGrantStore } from "./agent-grants";

export interface AgentMemoryAdapterOptions {
  list: () => Promise<Array<{ path: string; content: string }>>;
  write: (path: string, content: string) => Promise<void>;
  approve: (request: Omit<ApprovalRequest, "id">) => Promise<boolean>;
  signal: AbortSignal;
  grants: AgentTaskGrantStore;
  createId: () => string;
  onSaving?: () => void;
}

export function createAgentMemoryAdapter(options: AgentMemoryAdapterOptions) {
  const check = () => options.signal.throwIfAborted();
  const loadContext = async () => {
    check();
    const notes = await options.list();
    check();
    return notes
      .filter((note) => note.path.startsWith("memory/"))
      .map((note) => `- ${note.content}`)
      .join("\n");
  };
  const save = async (key: string, fact: string) => {
    check();
    if (!fact.trim()) return "A non-empty fact is required.";
    const safeKey = key.replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 100) || options.createId();
    if (!(await options.approve({ kind: "send-data", title: "Remember this about you", preview: fact }))) return "The user declined.";
    check();
    const resource = "memory:" + safeKey;
    const grant = options.grants.issue(resource);
    if (!options.grants.consume(grant, resource)) return "The task grant expired or was revoked.";
    options.onSaving?.();
    await options.write(`memory/${safeKey}`, fact);
    check();
    return "Saved.";
  };
  return { loadContext, save };
}
