import Dexie, { type Table } from "dexie";
import { PROVIDER_PRESETS } from "./modelClient";
import type { AgentActionRecord, AgentTraceRecord, ChatMessage, MemoryNote, Settings, Task } from "./types";
import { findInterruptedAgentRuns } from "./agent-recovery";
import { normalizeProviderSettings } from "./providerSettings";

class KernelDB extends Dexie {
  tasks!: Table<Task, string>;
  messages!: Table<ChatMessage, string>;
  memory!: Table<MemoryNote, string>;
  settings!: Table<Settings, string>;
  agentTrace!: Table<AgentTraceRecord, string>;
  agentActions!: Table<import("./types").AgentActionRecord, string>;
  constructor() {
    super("kernel-axiom");
    this.version(1).stores({
      tasks: "id, updatedAt",
      messages: "id, taskId, createdAt",
      memory: "id, path, updatedAt",
      settings: "id",
    });
    this.version(2).stores({
      tasks: "id, updatedAt",
      messages: "id, taskId, createdAt",
      memory: "id, path, updatedAt",
      settings: "id",
      agentTrace: "id, runId, createdAt, [runId+createdAt]",
    });
    this.version(3).stores({
      tasks: "id, updatedAt",
      messages: "id, taskId, createdAt",
      memory: "id, path, updatedAt",
      settings: "id",
      agentTrace: "id, runId, createdAt, [runId+createdAt]",
      agentActions: "id, runId, createdAt, [runId+createdAt]",
    });
    this.version(4).stores({
      tasks: "id, updatedAt",
      messages: "id, taskId, createdAt",
      memory: "id, path, updatedAt",
      settings: "id",
      agentTrace: "id, runId, taskId, createdAt, [runId+createdAt], [taskId+createdAt]",
      agentActions: "id, runId, createdAt, [runId+createdAt]",
    });
  }
}

export const db = new KernelDB();

/** Atomically reserve a run for one unresolved side effect across renderer instances. */
export async function claimAgentAction(record: AgentActionRecord): Promise<boolean> {
  return db.transaction("rw", db.agentActions, async () => {
    const unresolved = await db.agentActions.where("runId").equals(record.runId)
      .filter((row) => row.status === "pending" || row.status === "uncertain").first();
    if (unresolved) return false;
    try {
      await db.agentActions.add(record);
      return true;
    } catch (error) {
      // A same-action claim may have been inserted by another context.
      if (await db.agentActions.get(record.id)) return false;
      throw error;
    }
  });
}

export const DEFAULT_SETTINGS: Settings = {
  id: "settings",
  onboarded: false,
  provider: "opensource",
  baseUrl: PROVIDER_PRESETS.opensource.baseUrl,
  model: PROVIDER_PRESETS.opensource.model,
};

export async function getSettings(): Promise<Settings> {
  return normalizeProviderSettings((await db.settings.get("settings")) ?? DEFAULT_SETTINGS);
}

export async function saveSettings(patch: Partial<Settings>) {
  const current = await getSettings();
  await db.settings.put(normalizeProviderSettings({ ...current, ...patch, id: "settings" }));
}

export const uid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2);

export async function getAgentTrace(runId: string) {
  return db.agentTrace.where("runId").equals(runId).sortBy("createdAt");
}

export async function deleteAgentTrace(runId: string) {
  await db.agentTrace.where("runId").equals(runId).delete();
}

export async function deleteTask(id: string) {
  const traces = await db.agentTrace.where("taskId").equals(id).toArray();
  const runIds = [...new Set(traces.map((row) => row.runId))];
  await db.transaction("rw", [db.tasks, db.messages, db.agentTrace, db.agentActions], async () => {
    await db.messages.where("taskId").equals(id).delete();
    await db.agentTrace.where("taskId").equals(id).delete();
    if (runIds.length) await db.agentActions.where("runId").anyOf(runIds).delete();
    await db.tasks.delete(id);
  });
}

export async function getInterruptedAgentRuns(taskId: string) {
  const traces = await db.agentTrace.where("taskId").equals(taskId).toArray();
  const runIds = [...new Set(traces.filter((row) => row.kind === "run").map((row) => row.runId))];
  const actions = runIds.length ? await db.agentActions.where("runId").anyOf(runIds).toArray() : [];
  return findInterruptedAgentRuns(traces, actions);
}

export async function deleteAllChats() {
  await db.transaction("rw", [db.tasks, db.messages, db.agentTrace, db.agentActions], async () => {
    await db.messages.clear();
    await db.tasks.clear();
    await db.agentTrace.clear();
    await db.agentActions.clear();
  });
}

export async function writeMemory(path: string, content: string) {
  const existing = await db.memory.where("path").equals(path).first();
  await db.memory.put({ id: existing?.id ?? uid(), path, content, updatedAt: Date.now() });
}

/** Export everything except API keys (those never live in IndexedDB). */
export async function exportAll() {
  const [tasks, messages, memory, settings, agentTrace, agentActions] = await Promise.all([
    db.tasks.toArray(),
    db.messages.toArray(),
    db.memory.toArray(),
    db.settings.toArray(),
    db.agentTrace.toArray(),
    db.agentActions.toArray(),
  ]);
  return { app: "kernel-axiom", version: 4, exportedAt: new Date().toISOString(), tasks, messages, memory, settings, agentTrace, agentActions };
}

export async function importAll(data: unknown) {
  const d = data as Awaited<ReturnType<typeof exportAll>>;
  if (!d || d.app !== "kernel-axiom") throw new Error("This file is not a Kernel Axiom export.");
  await db.transaction("rw", [db.tasks, db.messages, db.memory, db.settings, db.agentTrace, db.agentActions], async () => {
    await Promise.all([db.tasks.clear(), db.messages.clear(), db.memory.clear(), db.settings.clear(), db.agentTrace.clear(), db.agentActions.clear()]);
    await db.tasks.bulkPut(d.tasks ?? []);
    await db.messages.bulkPut(d.messages ?? []);
    await db.memory.bulkPut(d.memory ?? []);
    await db.settings.bulkPut(d.settings ?? []);
    await db.agentTrace.bulkPut(d.agentTrace ?? []);
    await db.agentActions.bulkPut(d.agentActions ?? []);
  });
}
