import { describe, expect, it } from "vitest";
import { validateTaskPlan } from "../lib/kernel/taskPlan";
import {
  blockDependents, completeTask, createExecutionSnapshot, failTask,
  pauseExecution, resumeExecution, startNextTask,
} from "../lib/kernel/taskExecution";

const plan = validateTaskPlan([
  { id: "prepare", title: "Prepare" },
  { id: "build", title: "Build", dependsOn: ["prepare"] },
  { id: "test", title: "Test", dependsOn: ["build"] },
  { id: "docs", title: "Write docs", dependsOn: ["prepare"] },
]);

describe("task execution state", () => {
  it("starts only tasks whose dependencies completed", () => {
    let state = createExecutionSnapshot(plan);
    const first = startNextTask(plan, state);
    expect(first.taskId).toBe("prepare");
    state = completeTask(first.snapshot, "prepare");
    const second = startNextTask(plan, state);
    expect(second.taskId).toBe("build");
    expect(second.snapshot.tasks["docs"]?.status).toBe("pending");
    const whileBuildRuns = startNextTask(plan, second.snapshot);
    expect(whileBuildRuns.taskId).toBeUndefined();
    expect(whileBuildRuns.snapshot).toBe(second.snapshot);
  });

  it("pauses scheduling and resumes without losing task states", () => {
    const initial = createExecutionSnapshot(plan);
    const paused = pauseExecution(initial);
    expect(startNextTask(plan, paused).taskId).toBeUndefined();
    const resumed = resumeExecution(paused);
    expect(startNextTask(plan, resumed).taskId).toBe("prepare");
  });

  it("blocks downstream tasks after prerequisite failure", () => {
    let state = createExecutionSnapshot(plan);
    state = startNextTask(plan, state).snapshot;
    state = failTask(state, "prepare", "verification failed");
    state = blockDependents(plan, state, "prepare");
    expect(state.tasks["build"]?.status).toBe("blocked");
    expect(state.tasks["test"]?.status).toBe("blocked");
    expect(state.tasks["docs"]?.status).toBe("blocked");
  });

  it("does not complete a task that is not running", () => {
    expect(() => completeTask(createExecutionSnapshot(plan), "build")).toThrow("not running");
  });
});
