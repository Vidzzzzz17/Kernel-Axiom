import { describe, expect, it } from "vitest";
import { TaskAuthorizationStore } from "./task-authorization";

describe("TaskAuthorizationStore", () => {
  it("binds opaque task tokens to the owning renderer and active run", () => {
    const store = new TaskAuthorizationStore();
    const run = store.beginRun(7);
    const task = store.beginTask(7, run, "task_1");
    expect(task).not.toBe("task_1");
    expect(store.resolve(7, run, task)).toBe("task_1");
    expect(store.resolve(8, run, task)).toBeNull();
    expect(store.resolve(7, "another-run", task)).toBeNull();
  });

  it("allows only one active task per run and requires explicit completion", () => {
    const store = new TaskAuthorizationStore();
    const run = store.beginRun(7);
    const first = store.beginTask(7, run, "first");
    expect(() => store.beginTask(7, run, "second")).toThrow("A task is already active");
    expect(store.endTask(7, run, first)).toBe(true);
    const second = store.beginTask(7, run, "second");
    expect(store.resolve(7, run, first)).toBeNull();
    expect(store.resolve(7, run, second)).toBe("second");
  });

  it("rejects unknown, invalid and cross-owner task starts", () => {
    const store = new TaskAuthorizationStore();
    const run = store.beginRun(7);
    expect(() => store.beginTask(8, run, "task")).toThrow("Unknown or unowned task run");
    expect(() => store.beginTask(7, run, "../outside")).toThrow("Invalid task identifier");
    expect(() => store.beginTask(7, "missing", "task")).toThrow("Unknown or unowned task run");
  });

  it("limits leaked or concurrent runs per renderer", () => {
    const store = new TaskAuthorizationStore();
    for (let index = 0; index < 8; index++) store.beginRun(7);
    expect(() => store.beginRun(7)).toThrow("Too many active task runs");
    expect(store.beginRun(8)).toBeTruthy();
  });

  it("revokes active tasks when a run or renderer ends", () => {
    const store = new TaskAuthorizationStore();
    const runA = store.beginRun(7);
    const taskA = store.beginTask(7, runA, "a");
    const runB = store.beginRun(8);
    const taskB = store.beginTask(8, runB, "b");
    expect(store.endRun(7, runA)).toBe(true);
    expect(store.resolve(7, runA, taskA)).toBeNull();
    expect(store.revokeOwner(8)).toEqual([taskB]);
    expect(store.resolve(8, runB, taskB)).toBeNull();
    expect(store.runCount).toBe(0);
    expect(store.taskCount).toBe(0);
  });
});
