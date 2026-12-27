import fs from "node:fs/promises";
import path from "node:path";

export type TaskJournalEvent =
  | { taskId: string; kind: "task-started" | "task-finished" | "task-stopped" | "task-failed"; at?: number }
  | { taskId: string; kind: "status"; label: string; state: string; at?: number }
  | { taskId: string; kind: "step"; stepId: string; title: string; status: string; at?: number }
  | { taskId: string; kind: "approval"; approvalId: string; action: string; decision: "allowed" | "denied"; at?: number };

const MAX_LINE_BYTES = 8_192;
const MAX_READ_EVENTS = 1_000;
const TASK_ID = /^[a-zA-Z0-9_-]{1,128}$/;

function validateEvent(input: unknown): TaskJournalEvent {
  if (!input || typeof input !== "object") throw new Error("Invalid task event.");
  const e = input as Record<string, unknown>;
  if (typeof e.taskId !== "string" || !TASK_ID.test(e.taskId)) throw new Error("Invalid task identifier.");
  const at = typeof e.at === "number" && Number.isFinite(e.at) ? e.at : Date.now();
  switch (e.kind) {
    case "task-started":
    case "task-finished":
    case "task-stopped":
    case "task-failed":
      return { taskId: e.taskId, kind: e.kind, at };
    case "status":
      if (typeof e.label !== "string" || typeof e.state !== "string") break;
      return { taskId: e.taskId, kind: "status", label: e.label.slice(0, 160), state: e.state.slice(0, 48), at };
    case "step":
      if (typeof e.stepId !== "string" || typeof e.title !== "string" || typeof e.status !== "string") break;
      return { taskId: e.taskId, kind: "step", stepId: e.stepId.slice(0, 128), title: e.title.slice(0, 240), status: e.status.slice(0, 32), at };
    case "approval":
      if (typeof e.approvalId !== "string" || typeof e.action !== "string" || (e.decision !== "allowed" && e.decision !== "denied")) break;
      return { taskId: e.taskId, kind: "approval", approvalId: e.approvalId.slice(0, 128), action: e.action.slice(0, 160), decision: e.decision, at };
  }
  throw new Error("Unsupported or malformed task event.");
}

export async function appendTaskEvent(directory: string, input: unknown): Promise<void> {
  const event = validateEvent(input);
  const line = JSON.stringify(event);
  if (Buffer.byteLength(line, "utf8") > MAX_LINE_BYTES) throw new Error("Task event is too large.");
  await fs.mkdir(directory, { recursive: true });
  await fs.appendFile(path.join(directory, "events.jsonl"), line + "\n", { encoding: "utf8", mode: 0o600 });
}

export async function readTaskEvents(directory: string, taskId: string, limit = 200): Promise<TaskJournalEvent[]> {
  if (!TASK_ID.test(taskId)) throw new Error("Invalid task identifier.");
  const boundedLimit = Math.max(1, Math.min(MAX_READ_EVENTS, Math.floor(limit)));
  try {
    const raw = await fs.readFile(path.join(directory, "events.jsonl"), "utf8");
    const events: TaskJournalEvent[] = [];
    for (const line of raw.split("\n").slice(-MAX_READ_EVENTS)) {
      if (!line || Buffer.byteLength(line, "utf8") > MAX_LINE_BYTES) continue;
      try {
        const event = validateEvent(JSON.parse(line));
        if (event.taskId === taskId) events.push(event);
      } catch { /* Ignore a malformed or partially-written journal line. */ }
    }
    return events.slice(-boundedLimit);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}
