import type { AgentActionRecord } from "./types";

export interface AgentActionLedger {
  get(id: string): Promise<AgentActionRecord | undefined>;
  put(record: AgentActionRecord): Promise<unknown>;
}

const SIDE_EFFECT_TOOLS = new Set([
  "write_file", "open_url", "copy_to_clipboard", "share", "notify", "remember",
  "computer_click", "computer_type", "computer_key", "computer_scroll",
]);

function stable(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(stable).join(",") + "]";
  if (value && typeof value === "object") {
    const object = value as Record<string, unknown>;
    return "{" + Object.keys(object).sort().map((key) => JSON.stringify(key) + ":" + stable(object[key])).join(",") + "}";
  }
  return JSON.stringify(value) ?? "undefined";
}

/**
 * At-most-once guard for side-effecting tools within a run.
 * A pending record after a crash is treated as indeterminate and is never replayed
 * automatically: the action may have reached the outside world before the crash.
 */
export async function runActionOnce(
  ledger: AgentActionLedger,
  runId: string,
  toolName: string,
  args: Record<string, unknown>,
  execute: () => Promise<string>,
): Promise<string> {
  if (!SIDE_EFFECT_TOOLS.has(toolName)) return execute();
  const id = runId + ":" + toolName + ":" + stable(args);
  const existing = await ledger.get(id);
  if (existing?.status === "completed") return existing.result ?? "Action already completed; cached result unavailable.";
  if (existing) return "This action has an unresolved prior attempt. It was not repeated to avoid a duplicate side effect. Inspect the current state and ask the user before trying again.";
  const record: AgentActionRecord = { id, runId, toolName, status: "pending", createdAt: Date.now() };
  await ledger.put(record);
  try {
    const result = await execute();
    await ledger.put({ ...record, status: "completed", result, completedAt: Date.now() });
    return result;
  } catch (error) {
    await ledger.put({ ...record, status: "uncertain", completedAt: Date.now() });
    throw error;
  }
}
