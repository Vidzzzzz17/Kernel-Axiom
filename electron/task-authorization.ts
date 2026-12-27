import { randomUUID } from "node:crypto";

type ActiveRun = { ownerId: number; activeTaskToken: string | null };
type ActiveTask = { ownerId: number; runToken: string; taskId: string };

/** Main-process ownership of run/task lifetimes. Renderer-visible tokens are opaque capabilities, not task IDs. */
export class TaskAuthorizationStore {
  private readonly runs = new Map<string, ActiveRun>();
  private readonly tasks = new Map<string, ActiveTask>();

  beginRun(ownerId: number): string {
    if (!Number.isInteger(ownerId) || ownerId < 0) throw new Error("Invalid task owner.");
    let ownerRuns = 0;
    for (const run of this.runs.values()) if (run.ownerId === ownerId) ownerRuns++;
    if (ownerRuns >= 8) throw new Error("Too many active task runs for this renderer.");
    const token = randomUUID();
    this.runs.set(token, { ownerId, activeTaskToken: null });
    return token;
  }

  beginTask(ownerId: number, runToken: string, taskId: string): string {
    const run = this.runs.get(runToken);
    if (!run || run.ownerId !== ownerId) throw new Error("Unknown or unowned task run.");
    if (run.activeTaskToken) throw new Error("A task is already active in this run.");
    if (typeof taskId !== "string" || !/^[a-zA-Z0-9_-]{1,40}$/.test(taskId)) throw new Error("Invalid task identifier.");
    const token = randomUUID();
    this.tasks.set(token, { ownerId, runToken, taskId });
    run.activeTaskToken = token;
    return token;
  }

  resolve(ownerId: number, runToken: string, taskToken: string): string | null {
    const run = this.runs.get(runToken);
    const task = this.tasks.get(taskToken);
    if (!run || run.ownerId !== ownerId || run.activeTaskToken !== taskToken) return null;
    if (!task || task.ownerId !== ownerId || task.runToken !== runToken) return null;
    return task.taskId;
  }

  endTask(ownerId: number, runToken: string, taskToken: string): boolean {
    if (!this.resolve(ownerId, runToken, taskToken)) return false;
    this.tasks.delete(taskToken);
    const run = this.runs.get(runToken);
    if (run) run.activeTaskToken = null;
    return true;
  }

  activeTaskToken(ownerId: number, runToken: string): string | null {
    const run = this.runs.get(runToken);
    return run?.ownerId === ownerId ? run.activeTaskToken : null;
  }

  endRun(ownerId: number, runToken: string): boolean {
    const run = this.runs.get(runToken);
    if (!run || run.ownerId !== ownerId) return false;
    if (run.activeTaskToken) this.tasks.delete(run.activeTaskToken);
    this.runs.delete(runToken);
    return true;
  }

  revokeOwner(ownerId: number): string[] {
    const revoked: string[] = [];
    for (const [token, run] of this.runs) {
      if (run.ownerId !== ownerId) continue;
      if (run.activeTaskToken) revoked.push(run.activeTaskToken);
      this.endRun(ownerId, token);
    }
    return revoked;
  }

  get runCount(): number { return this.runs.size; }
  get taskCount(): number { return this.tasks.size; }
}
