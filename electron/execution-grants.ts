import { randomUUID } from "node:crypto";

export type ExecutionCapability = "process.execute-code" | "process.execute-command";
type Grant = { taskId: string; capability: ExecutionCapability; expiresAt: number };

/** Main-process-only, task-scoped, single-use authorization for a single local execution. */
export class ExecutionGrantStore {
  private readonly grants = new Map<string, Grant>();

  issue(taskId: string, capability: ExecutionCapability, ttlMs = 30_000): string {
    if (typeof taskId !== "string" || !/^[a-zA-Z0-9_-]{1,40}$/.test(taskId)) throw new Error("Invalid task identifier.");
    if (capability !== "process.execute-code" && capability !== "process.execute-command") throw new Error("Invalid execution capability.");
    const ttl = Math.max(1, Math.min(30_000, Math.floor(ttlMs)));
    const id = randomUUID();
    this.grants.set(id, { taskId, capability, expiresAt: Date.now() + ttl });
    return id;
  }

  consume(id: string, taskId: string, capability: ExecutionCapability): boolean {
    if (typeof id !== "string" || typeof taskId !== "string") return false;
    const grant = this.grants.get(id);
    if (!grant) return false;
    this.grants.delete(id);
    return grant.taskId === taskId && grant.capability === capability && grant.expiresAt > Date.now();
  }

  revoke(id: string): void { this.grants.delete(id); }
  revokeAll(): void { this.grants.clear(); }
  get size(): number { return this.grants.size; }
}
