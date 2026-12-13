import { restoreRoutines, type Routine } from "./routines";
import { isTracked } from "./companion";
import { android } from "./android";
import { validateTodos, type Todo } from "./planner";
import Dexie, { type Table } from "dexie";
import { PROVIDER_PRESETS } from "./modelClient";
import type { ChatMessage, MemoryNote, Settings, Task } from "./types";
import { normalizeProviderSettings } from "./providerSettings";
import { selectBranch } from "./conversation-branch";

class KernelDB extends Dexie {
  routines!: Table<Routine, string>;
  todos!: Table<Todo, string>;
  tasks!: Table<Task, string>;
  messages!: Table<ChatMessage, string>;
  memory!: Table<MemoryNote, string>;
  settings!: Table<Settings, string>;
  constructor() {
    super("kernel-axiom");
    this.version(1).stores({
      tasks: "id, updatedAt",
      messages: "id, taskId, createdAt",
      memory: "id, path, updatedAt",
      settings: "id",
    });
    this.version(2).stores({
      todos: "id,due,source.taskId",
      messages: "id, taskId, createdAt, savedAt",
    });
    this.version(3).stores({ routines: "id,next" });
  }
}

export const db = new KernelDB();

export const DEFAULT_SETTINGS: Settings = {
  id: "settings",
  onboarded: false,
  provider: "opensource",
  baseUrl: PROVIDER_PRESETS.opensource.baseUrl,
  model: PROVIDER_PRESETS.opensource.model,
};

export async function getSettings(): Promise<Settings> {
  const saved = (await db.settings.get("settings")) ?? DEFAULT_SETTINGS;
  return normalizeProviderSettings(android ? { ...saved, provider: "opensource" } : saved);
}

export async function saveSettings(patch: Partial<Settings>) {
  const current = await getSettings();
  await db.settings.put(normalizeProviderSettings({ ...current, ...patch, id: "settings" }));
}

export const uid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2);

export async function deleteTask(id: string) {
  await db.transaction("rw", [db.tasks, db.messages, db.todos], async () => {
    await db.todos
      .where("source.taskId")
      .equals(id)
      .modify((t) => {
        delete t.source;
      });
    await db.messages.where("taskId").equals(id).delete();
    await db.tasks.delete(id);
  });
}

export async function deleteAllChats() {
  await db.transaction("rw", [db.tasks, db.messages, db.todos], async () => {
    await db.todos.toCollection().modify((t) => {
      delete t.source;
    });
    await db.messages.clear();
    await db.tasks.clear();
  });
}

export async function branchConversation(taskId: string, messageId: string) {
  return db.transaction("rw", [db.tasks, db.messages], async () => {
    const task = await db.tasks.get(taskId);
    if (!task) throw new Error("Conversation no longer exists.");
    const messages = await db.messages.where("taskId").equals(taskId).sortBy("createdAt");
    const branch = selectBranch(messages, messageId);
    const id = uid(),
      now = Date.now();
    await db.tasks.add({
      id,
      title: `${task.title.slice(0, 40)} · branch`,
      parentTaskId: taskId,
      createdAt: now,
      updatedAt: now,
    });
    await db.messages.bulkAdd(
      branch.history.map((m) => {
        const copy = { ...m, id: uid(), taskId: id };
        delete copy.savedAt;
        return copy;
      }),
    );
    return { id, prompt: branch.prompt };
  });
}

export async function writeMemory(path: string, content: string) {
  const existing = await db.memory.where("path").equals(path).first();
  await db.memory.put({ id: existing?.id ?? uid(), path, content, updatedAt: Date.now() });
}

/** Export everything except API keys (those never live in IndexedDB). */
export async function exportAll() {
  const [tasks, messages, memory, settings, todos, routines] = await Promise.all([
    db.tasks.toArray(),
    db.messages.toArray(),
    db.memory.toArray(),
    db.settings.toArray(),
    db.todos.toArray(),
    db.routines.toArray(),
  ]);
  return {
    app: "kernel-axiom",
    version: 3,
    routines: restoreRoutines(routines),
    todos,
    exportedAt: new Date().toISOString(),
    tasks,
    messages,
    memory,
    settings,
  };
}

export async function importAll(data: unknown) {
  const d = data as Awaited<ReturnType<typeof exportAll>>;
  if (!d || d.app !== "kernel-axiom") throw new Error("This file is not a Kernel Axiom export.");
  if (
    !Array.isArray(d.tasks) ||
    d.tasks.some((t) => !t || (t.follow !== undefined && !isTracked(t)))
  )
    throw new Error("Invalid conversations or check-ins in this backup.");
  const todos = validateTodos(d.todos);
  const routines = restoreRoutines(d.routines);
  await db.transaction(
    "rw",
    [db.tasks, db.messages, db.memory, db.settings, db.todos, db.routines],
    async () => {
      await Promise.all([
        db.routines.clear(),
        db.todos.clear(),
        db.tasks.clear(),
        db.messages.clear(),
        db.memory.clear(),
        db.settings.clear(),
      ]);
      await db.routines.bulkAdd(routines);
      await db.todos.bulkAdd(todos);
      await db.tasks.bulkPut(d.tasks ?? []);
      await db.messages.bulkPut(d.messages ?? []);
      await db.memory.bulkPut(d.memory ?? []);
      await db.settings.bulkPut(d.settings ?? []);
    },
  );
}

export async function bookmark(id: string) {
  await db.messages
    .where("id")
    .equals(id)
    .modify((m) => {
      if (m.savedAt) delete m.savedAt;
      else m.savedAt = Date.now();
    });
}
