import fs from "node:fs/promises";
import path from "node:path";

export type TaskJournalEvent =
  | { taskId: string; kind: "task-started" | "task-finished" | "task-stopped" | "task-failed"; at?: number }
  | { taskId: string; kind: "status"; label: string; state: string; at?: number }
  | { taskId: string; kind: "step"; stepId: string; title: string; status: string; at?: number }
  | { taskId: string; kind: "approval"; approvalId: string; action: string; decision: "allowed" | "denied"; at?: number }
  | { taskId: string; kind: "plan-created"; tasks: { id: string; title: string; dependsOn: string[] }[]; orderedIds: string[]; at?: number }
  | { taskId: string; kind: "subtask-state"; subtaskId: string; title: string; status: "pending" | "running" | "completed" | "failed" | "blocked" | "cancelled"; error?: string; at?: number };

const MAX_LINE_BYTES = 8_192;
const MAX_READ_EVENTS = 1_000;
const MAX_JOURNAL_BYTES = 5 * 1024 * 1024;
const RETAIN_JOURNAL_BYTES = 2.5 * 1024 * 1024;
const TASK_ID = /^[a-zA-Z0-9_-]{1,128}$/;
const writeQueues = new Map<string, Promise<void>>();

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
    case "subtask-state":
      if (typeof e.subtaskId !== "string" || !/^[a-zA-Z0-9_-]{1,40}$/.test(e.subtaskId) || typeof e.title !== "string" || !e.title.trim() || e.title.length > 120 || !["pending", "running", "completed", "failed", "blocked", "cancelled"].includes(String(e.status)) || (e.error !== undefined && typeof e.error !== "string")) break;
      return { taskId: e.taskId, kind: "subtask-state", subtaskId: e.subtaskId, title: e.title, status: e.status as "pending" | "running" | "completed" | "failed" | "blocked" | "cancelled", ...(typeof e.error === "string" ? { error: e.error.slice(0, 240) } : {}), at };
    case "plan-created": {
      if (!Array.isArray(e.tasks) || e.tasks.length < 1 || e.tasks.length > 12 || !Array.isArray(e.orderedIds) || e.orderedIds.length !== e.tasks.length) break;
      const tasks: { id: string; title: string; dependsOn: string[] }[] = [];
      for (const item of e.tasks) {
        if (!item || typeof item !== "object" || Array.isArray(item)) { tasks.length = 0; break; }
        const task = item as Record<string, unknown>;
        if (typeof task["id"] !== "string" || !/^[a-zA-Z0-9_-]{1,40}$/.test(task["id"]) || typeof task["title"] !== "string" || !task["title"].trim() || task["title"].length > 120 || !Array.isArray(task["dependsOn"]) || task["dependsOn"].length > 12 || task["dependsOn"].some((id) => typeof id !== "string" || id.length > 40)) { tasks.length = 0; break; }
        tasks.push({ id: task["id"], title: task["title"], dependsOn: [...task["dependsOn"]] as string[] });
      }
      if (tasks.length !== e.tasks.length || e.orderedIds.some((id) => typeof id !== "string" || id.length > 40)) break;
      const ids = new Set(tasks.map((task) => task["id"]));
      const order = e.orderedIds as string[];
      if (ids.size !== tasks.length || order.length !== ids.size || new Set(order).size !== ids.size || order.some((id) => !ids.has(id))) break;
      const positions = new Map(order.map((id, index) => [id, index]));
      if (tasks.some((task) => task["dependsOn"].some((dependency) => !ids.has(dependency) || (positions.get(dependency) ?? Infinity) >= (positions.get(task["id"]) ?? -1)))) break;
      return { taskId: e.taskId, kind: "plan-created", tasks, orderedIds: [...order], at };
    }
  }
  throw new Error("Unsupported or malformed task event.");
}

async function rotateJournal(file: string, currentSize: number): Promise<void> {
  const keepBytes = Math.min(currentSize, RETAIN_JOURNAL_BYTES + MAX_LINE_BYTES);
  const start = Math.max(0, currentSize - keepBytes);
  const handle = await fs.open(file, "r");
  let retained: Buffer;
  try {
    const buffer = Buffer.alloc(keepBytes);
    const { bytesRead } = await handle.read(buffer, 0, keepBytes, start);
    retained = buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
  if (start > 0) {
    const newline = retained.indexOf(0x0a);
    retained = newline < 0 ? Buffer.alloc(0) : retained.subarray(newline + 1);
  }
  const temporary = `${file}.${process.pid}.tmp`;
  await fs.writeFile(temporary, retained, { mode: 0o600 });
  await fs.rename(temporary, file);
  await fs.chmod(file, 0o600);
}

export async function appendTaskEvent(directory: string, input: unknown): Promise<void> {
  const event = validateEvent(input);
  const line = JSON.stringify(event) + "\n";
  const lineBytes = Buffer.byteLength(line, "utf8");
  if (lineBytes > MAX_LINE_BYTES) throw new Error("Task event is too large.");

  const key = path.resolve(directory);
  const previous = writeQueues.get(key) ?? Promise.resolve();
  const pending = previous.catch(() => undefined).then(async () => {
    await fs.mkdir(key, { recursive: true });
    const file = path.join(key, "events.jsonl");
    let size = 0;
    try { size = (await fs.stat(file)).size; }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    if (size + lineBytes > MAX_JOURNAL_BYTES) await rotateJournal(file, size);
    await fs.appendFile(file, line, { encoding: "utf8", mode: 0o600 });
    await fs.chmod(file, 0o600);
  });
  writeQueues.set(key, pending);
  try { await pending; }
  finally { if (writeQueues.get(key) === pending) writeQueues.delete(key); }
}

export async function readTaskEvents(directory: string, taskId: string, limit = 200): Promise<TaskJournalEvent[]> {
  if (!TASK_ID.test(taskId)) throw new Error("Invalid task identifier.");
  const key = path.resolve(directory);
  await writeQueues.get(key)?.catch(() => undefined);
  const boundedLimit = Math.max(1, Math.min(MAX_READ_EVENTS, Math.floor(limit)));
  try {
    const raw = await fs.readFile(path.join(key, "events.jsonl"), "utf8");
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
export type RecoveredTaskPlan = {
  taskId: string;
  orderedIds: string[];
  requiresReview: boolean;
  tasks: { id: string; title: string; dependsOn: string[]; status: "pending" | "running" | "completed" | "failed" | "blocked" | "cancelled"; error?: string }[];
};

/** Rebuild the latest durable plan without replaying work that may have side effects. */
export function recoverTaskPlan(events: TaskJournalEvent[]): RecoveredTaskPlan | null {
  let plan: Extract<TaskJournalEvent, { kind: "plan-created" }> | null = null;
  for (const event of events) if (event.kind === "plan-created") plan = event;
  if (!plan) return null;

  const latest = new Map<string, Extract<TaskJournalEvent, { kind: "subtask-state" }>>();
  for (const event of events) {
    if (event.kind === "subtask-state" && plan.tasks.some((task) => task.id === event.subtaskId)) latest.set(event.subtaskId, event);
  }
  let requiresReview = false;
  const tasks = plan.tasks.map((task) => {
    const state = latest.get(task.id);
    if (!state) return { ...task, status: "pending" as const };
    if (state.status === "running") {
      requiresReview = true;
      return { ...task, status: "cancelled" as const, error: "Interrupted by application shutdown; review before retrying." };
    }
    return { ...task, status: state.status, ...(state.error ? { error: state.error } : {}) };
  });
  return { taskId: plan.taskId, orderedIds: [...plan.orderedIds], tasks, requiresReview };
}
