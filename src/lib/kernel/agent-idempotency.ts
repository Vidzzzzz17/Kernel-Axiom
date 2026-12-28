import type { AgentActionRecord } from "./types";

export interface AgentActionLedger {
  get(id: string): Promise<AgentActionRecord | undefined>;
  add(record: AgentActionRecord): Promise<unknown>;
  put(record: AgentActionRecord): Promise<unknown>;
  listForRun(runId: string): Promise<AgentActionRecord[]>;
}

const SIDE_EFFECT_TOOLS = new Set([
  "write_file", "open_url", "copy_to_clipboard", "share", "notify", "remember",
  "computer_click", "computer_type", "computer_key", "computer_scroll",
]);

// Serialize side effects within this renderer so two concurrent agent calls
// cannot both pass the unresolved-action check before either writes its claim.
// The durable ledger remains the recovery boundary after a process restart.
const runLocks = new Map<string, Promise<void>>();

function stable(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(stable).join(",") + "]";
  if (value && typeof value === "object") {
    const object = value as Record<string, unknown>;
    return "{" + Object.keys(object).sort().map((key) => JSON.stringify(key) + ":" + stable(object[key])).join(",") + "}";
  }
  return JSON.stringify(value) ?? "undefined";
}

/** Compact deterministic fingerprint; raw tool arguments are never stored in ledger keys. */
export function actionLedgerId(runId: string, toolName: string, args: Record<string, unknown>): string {
  const input = stable(args);
  const seeds = [2166136261, 2246822519, 3266489917, 668265263];
  const hashes = seeds.map((seed, index) => {
    let hash = seed >>> 0;
    const prime = 16777619 + index * 2;
    for (let i = 0; i < input.length; i++) hash = Math.imul(hash ^ input.charCodeAt(i), prime);
    return (hash >>> 0).toString(16).padStart(8, "0");
  });
  return `${runId}:${toolName}:${hashes.join("")}`;
}

/** At-most-once guard for side-effecting tools within a run. */
export async function runActionOnce(
  ledger: AgentActionLedger,
  runId: string,
  toolName: string,
  args: Record<string, unknown>,
  execute: () => Promise<string>,
): Promise<string> {
  if (!SIDE_EFFECT_TOOLS.has(toolName)) return execute();

  const previous = runLocks.get(runId) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const tail = previous.then(() => gate);
  runLocks.set(runId, tail);
  await previous;

  try {
    const id = actionLedgerId(runId, toolName, args);
    const existing = await ledger.get(id);
    if (existing?.status === "completed") return existing.result ?? "Action already completed; cached result unavailable.";
    if (existing) return "This action has an unresolved prior attempt. It was not repeated to avoid a duplicate side effect. Inspect the current state and ask the user before trying again.";
    const unresolved = (await ledger.listForRun(runId)).find((row) => row.status === "pending" || row.status === "uncertain");
    if (unresolved) return `A prior ${unresolved.toolName} action has an unresolved outcome. No further side effects are allowed in this recovery run; inspect current state and ask the user to start a new task if another attempt is needed.`;
    const record: AgentActionRecord = { id, runId, toolName, status: "pending", createdAt: Date.now() };
    try {
      await ledger.add(record);
    } catch (error) {
      // IndexedDB add is an atomic unique-key claim. If another recovery attempt
      // won the race, read its state rather than executing the side effect twice.
      const raced = await ledger.get(id);
      if (!raced) throw error;
      if (raced.status === "completed") return raced.result ?? "Action already completed; cached result unavailable.";
      return "This action has an unresolved prior attempt. It was not repeated to avoid a duplicate side effect. Inspect the current state and ask the user before trying again.";
    }
    try {
      const result = await execute();
      await ledger.put({ ...record, status: "completed", result, completedAt: Date.now() });
      return result;
    } catch (error) {
      await ledger.put({ ...record, status: "uncertain", completedAt: Date.now() });
      throw error;
    }
  } finally {
    release();
    if (runLocks.get(runId) === tail) runLocks.delete(runId);
  }
}
