import { describe, it, expect } from "vitest";
import {
  calendarDay,
  taskDraft,
  taskView,
  parseTasks,
  validateTodos,
  snippet,
  type Todo,
} from "./planner";
const base: Todo = {
  id: "1",
  text: "Review",
  due: "2026-12-13",
  important: false,
  finished: false,
  createdAt: 1,
};
describe("My Day", () => {
  it("uses calendar days at month and year boundaries", () => {
    expect(calendarDay(1, new Date(2026, 11, 31, 23, 59))).toBe("2027-01-01");
    expect(calendarDay(-1, new Date(2024, 2, 1, 0, 1))).toBe("2024-02-29");
  });
  it("extracts unfinished steps and skips code and duplicates", () => {
    expect(
      taskDraft("Review\n1. **Plan**\n- [x] Read\n~~~ts\n- ignore\n~~~\n* [ ] Call\n2) Plan"),
    ).toBe("Plan\nCall");
    expect(taskDraft("- [X] Done")).toBe("");
    expect(taskDraft("A short\nreply")).toBe("A short reply");
    expect(parseTasks(" A \n A\nB")).toEqual(["A", "B"]);
    expect(() => parseTasks(" ")).toThrow();
    expect(() => parseTasks("a".repeat(501))).toThrow();
  });
  it("prioritizes starred work, carries overdue tasks and separates done", () => {
    const items = [
      base,
      { ...base, id: "2", due: "2026-12-12" },
      { ...base, id: "3", important: true },
      { ...base, id: "4", finished: true },
      { ...base, id: "5", due: "2026-12-14" },
    ];
    expect(taskView(items, "Today", base.due).map((t) => t.id)).toEqual(["3", "2", "1"]);
    expect(taskView(items, "Later", base.due).map((t) => t.id)).toEqual(["5"]);
    expect(taskView(items, "Done", base.due).map((t) => t.id)).toEqual(["4"]);
    expect(taskView(items, "All", base.due)).toHaveLength(4);
  });
  it("reads old exports and rejects invalid dates before replacement", () => {
    expect(validateTodos(undefined)).toEqual([]);
    expect(validateTodos([base])).toEqual([base]);
    expect(() => validateTodos([{ ...base, due: "2026-02-31" }])).toThrow();
    expect(() => validateTodos([{ ...base, source: null }])).toThrow();
  });
  it("preserves matches in long answers", () => {
    expect(snippet("x".repeat(400) + "HELLO" + "z".repeat(400), "hello").body).toContain("HELLO");
  });
});
