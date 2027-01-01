import type { AgentActionRecord } from "./types";

// Only the trusted approval path raises this before dispatching any input.
export class ActionDeclined extends Error {}

export interface AgentActionLedger {
  get(id: string): Promise<AgentActionRecord | undefined>;
  /** Atomically claim the run before starting a side effect; false means another unresolved action owns it. */
  claim(record: AgentActionRecord): Promise<boolean>;
  put(record: AgentActionRecord): Promise<unknown>;
  listForRun(runId: string): Promise<AgentActionRecord[]>;
}

const SIDE_EFFECT_TOOLS = new Set([
  "write_file", "open_url", "copy_to_clipboard", "share", "notify", "remember",
  "computer_click", "computer_type", "computer_key", "computer_scroll", "computer_visual_click", "run_command",
]);

export const isSideEffectTool = (name: string) => SIDE_EFFECT_TOOLS.has(name);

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
  options: { redactResult?: boolean } = {},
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
    if (existing?.status === "declined") return "This action was declined. It was not performed.";
    if (existing?.status === "completed") return existing.result ?? "This action was already attempted and recorded. It was not repeated; inspect current state before claiming success.";
    if (existing) return "This action has an unresolved prior attempt. It was not repeated to avoid a duplicate side effect. Inspect the current state and ask the user before trying again.";
    const record: AgentActionRecord = { id, runId, toolName, status: "pending", createdAt: Date.now() };
    // The database implementation performs the unresolved-run check and insert
    // in one read/write transaction. This protects separate renderer instances,
    // not just calls serialized by the in-memory lock above.
    if (!(await ledger.claim(record))) {
      const raced = await ledger.get(id);
      if (raced?.status === "declined") return "This action was declined. It was not performed.";
      if (raced?.status === "completed") return raced.result ?? "This action was already attempted and recorded. It was not repeated; inspect current state before claiming success.";
      const unresolved = (await ledger.listForRun(runId)).find((row) => row.status === "pending" || row.status === "uncertain");
      return `A prior ${unresolved?.toolName ?? toolName} action has an unresolved outcome. No further side effects are allowed in this recovery run; inspect current state and ask the user to start a new task if another attempt is needed.`;
    }
    try {
      const result = await execute();
      await ledger.put({ ...record, status: "completed", result: options.redactResult ? undefined : result, completedAt: Date.now() });
      return result;
    } catch (error) {
      if (error instanceof ActionDeclined) {
        await ledger.put({ ...record, status:"declined", completedAt:Date.now() });
        return "Approval withdrawn. No action was performed. Respect the new instruction and do not retry without permission.";
      }
      await ledger.put({ ...record, status: "uncertain", completedAt: Date.now() });
      throw error;
    }
  } finally {
    release();
    if (runLocks.get(runId) === tail) runLocks.delete(runId);
  }
}
