import type { ValidatedTaskPlan } from "./taskPlan";

export type PlannedTaskStatus = "pending" | "running" | "completed" | "failed" | "blocked" | "cancelled";
export interface TaskExecutionState {
  status: PlannedTaskStatus;
  error?: string;
}
export interface TaskExecutionSnapshot {
  paused: boolean;
  tasks: Record<string, TaskExecutionState>;
}

export function createExecutionSnapshot(plan: ValidatedTaskPlan): TaskExecutionSnapshot {
  return {
    paused: false,
    tasks: Object.fromEntries(plan.tasks.map((task) => [task.id, { status: "pending" as const }])),
  };
}

export function pauseExecution(snapshot: TaskExecutionSnapshot): TaskExecutionSnapshot {
  return { ...snapshot, paused: true };
}

export function resumeExecution(snapshot: TaskExecutionSnapshot): TaskExecutionSnapshot {
  return { ...snapshot, paused: false };
}

/** Only one ready task is started at a time; prerequisites must all be completed. */
export function startNextTask(plan: ValidatedTaskPlan, snapshot: TaskExecutionSnapshot): { snapshot: TaskExecutionSnapshot; taskId?: string } {
  if (snapshot.paused || Object.values(snapshot.tasks).some((task) => task.status === "running")) {
    return { snapshot };
  }
  const task = plan.orderedIds
    .map((id) => plan.tasks.find((candidate) => candidate.id === id)!)
    .find((candidate) => {
      const state = snapshot.tasks[candidate.id];
      return state?.status === "pending" &&
        candidate.dependsOn.every((dependency) => snapshot.tasks[dependency]?.status === "completed");
    });
  if (!task) return { snapshot };
  return {
    taskId: task.id,
    snapshot: {
      ...snapshot,
      tasks: { ...snapshot.tasks, [task.id]: { status: "running" } },
    },
  };
}

export function completeTask(snapshot: TaskExecutionSnapshot, taskId: string): TaskExecutionSnapshot {
  return updateRunningTask(snapshot, taskId, { status: "completed" });
}

export function failTask(snapshot: TaskExecutionSnapshot, taskId: string, reason: string): TaskExecutionSnapshot {
  return updateRunningTask(snapshot, taskId, {
    status: "failed",
    error: reason.slice(0, 240),
  });
}

/** Mark all still-pending descendants of a failed task as blocked. */
export function blockDependents(plan: ValidatedTaskPlan, snapshot: TaskExecutionSnapshot, failedTaskId: string): TaskExecutionSnapshot {
  if (snapshot.tasks[failedTaskId]?.status !== "failed") return snapshot;
  const blocked = new Set<string>([failedTaskId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const task of plan.tasks) {
      if (task.dependsOn.some((dependency) => blocked.has(dependency)) && !blocked.has(task.id)) {
        blocked.add(task.id);
        changed = true;
      }
    }
  }
  const tasks = { ...snapshot.tasks };
  for (const id of blocked) {
    if (id !== failedTaskId && tasks[id]?.status === "pending") tasks[id] = { status: "blocked", error: `Blocked by failed prerequisite ${failedTaskId}.` };
  }
  return { ...snapshot, tasks };
}

function updateRunningTask(snapshot: TaskExecutionSnapshot, taskId: string, state: TaskExecutionState): TaskExecutionSnapshot {
  if (snapshot.tasks[taskId]?.status !== "running") {
    throw new Error(`Task ${taskId} is not running.`);
  }
  return { ...snapshot, tasks: { ...snapshot.tasks, [taskId]: state } };
}
