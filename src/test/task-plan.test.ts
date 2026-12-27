import { describe, expect, it } from "vitest";
import { validateTaskPlan } from "../lib/kernel/taskPlan";

describe("task plan validation", () => {
  it("returns a stable topological order for dependencies", () => {
    const plan = validateTaskPlan([
      { id: "publish", title: "Publish", dependsOn: ["verify"] },
      { id: "research", title: "Research" },
      { id: "verify", title: "Verify", dependsOn: ["research"] },
      { id: "draft", title: "Draft", dependsOn: ["research"] },
    ]);
    expect(plan.orderedIds).toEqual(["research", "verify", "draft", "publish"]);
  });

  it("rejects duplicate IDs and unknown dependencies", () => {
    expect(() => validateTaskPlan([
      { id: "a", title: "A" }, { id: "a", title: "Again" },
    ])).toThrow("Duplicate task ID");
    expect(() => validateTaskPlan([
      { id: "a", title: "A", dependsOn: ["missing"] },
    ])).toThrow("unknown task");
  });

  it("rejects cycles and self-dependencies", () => {
    expect(() => validateTaskPlan([
      { id: "a", title: "A", dependsOn: ["b"] },
      { id: "b", title: "B", dependsOn: ["a"] },
    ])).toThrow("cycle");
    expect(() => validateTaskPlan([
      { id: "a", title: "A", dependsOn: ["a"] },
    ])).toThrow("itself");
  });

  it("enforces bounded task counts and valid titles", () => {
    expect(() => validateTaskPlan([])).toThrow("between 1 and 12");
    expect(() => validateTaskPlan(Array.from({ length: 13 }, (_, i) => ({
      id: `t${i}`, title: "Task",
    })))).toThrow("between 1 and 12");
    expect(() => validateTaskPlan([{ id: "a", title: "" }])).toThrow("needs a title");
  });
});
