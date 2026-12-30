export interface PlannedTask {
  id: string;
  title: string;
  dependsOn: string[];
}

export interface ValidatedTaskPlan {
  tasks: PlannedTask[];
  orderedIds: string[];
}

const MAX_TASKS = 12;
const ID_PATTERN = /^[a-zA-Z0-9_-]{1,40}$/;

/** Validate a small dependency graph and return a stable topological order. */
export function validateTaskPlan(value: unknown): ValidatedTaskPlan {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_TASKS) {
    throw new Error(`A task plan must contain between 1 and ${MAX_TASKS} tasks.`);
  }

  const tasks: PlannedTask[] = [];
  const byId = new Map<string, PlannedTask>();

  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new Error("Each planned task must be an object.");
    }
    const raw = item as Record<string, unknown>;
    const id = typeof raw["id"] === "string" ? raw["id"].trim() : "";
    const title = typeof raw["title"] === "string" ? raw["title"].trim() : "";
    const dependencies = raw["dependsOn"] === undefined ? [] : raw["dependsOn"];
    if (!ID_PATTERN.test(id)) throw new Error("Task IDs must be 1–40 letters, numbers, underscores, or hyphens.");
    if (byId.has(id)) throw new Error(`Duplicate task ID: ${id}`);
    if (!title || title.length > 120) throw new Error(`Task ${id} needs a title of 1–120 characters.`);
    if (!Array.isArray(dependencies) || dependencies.length > MAX_TASKS || dependencies.some((d) => typeof d !== "string")) {
      throw new Error(`Task ${id} has an invalid dependsOn list.`);
    }
    const dependsOn = [...new Set(dependencies as string[])];
    const task = { id, title, dependsOn };
    tasks.push(task);
    byId.set(id, task);
  }

  for (const task of tasks) {
    for (const dependency of task.dependsOn) {
      if (!byId.has(dependency)) throw new Error(`Task ${task.id} depends on unknown task ${dependency}.`);
      if (dependency === task.id) throw new Error(`Task ${task.id} cannot depend on itself.`);
    }
  }

  const indegree = new Map(tasks.map((task) => [task.id, task.dependsOn.length]));
  const dependents = new Map(tasks.map((task) => [task.id, [] as string[]]));
  for (const task of tasks) {
    for (const dependency of task.dependsOn) dependents.get(dependency)!.push(task.id);
  }

  const ready = tasks.filter((task) => indegree.get(task.id) === 0).map((task) => task.id);
  const orderedIds: string[] = [];
  while (ready.length) {
    const id = ready.shift()!;
    orderedIds.push(id);
    for (const dependent of dependents.get(id)!) {
      const next = indegree.get(dependent)! - 1;
      indegree.set(dependent, next);
      if (next === 0) ready.push(dependent);
    }
  }

  if (orderedIds.length !== tasks.length) throw new Error("Task plan contains a dependency cycle.");
  return { tasks, orderedIds };
}
