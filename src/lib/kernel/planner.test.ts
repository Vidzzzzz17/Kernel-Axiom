import { describe, it, expect } from "vitest";
import {
  calendarDay,
  finishTodo,
  nextDue,
  weekAgenda,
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
  it("shows each open task on its due date, without rolling overdue work into Week", () => {
    const tasks = [
      base,
      { ...base, id: "old", due: "2026-12-12" },
      { ...base, id: "done", finished: true },
    ];
    const days = weekAgenda(tasks, base.due, 0);
    expect(days.map((d) => d.count)).toEqual([1, 0, 0, 0, 0, 0, 0]);
    expect(weekAgenda(tasks, base.due, -7)[6]).toEqual({ day: "2026-12-12", count: 1 });
    expect(weekAgenda(tasks, "2026-12-29", 7)[0]?.day).toBe("2027-01-05");
    expect(taskView(tasks, "Week", base.due)).toEqual([base]);
    expect(taskView(tasks, "Week", base.due, "2026-12-12")).toEqual([tasks[1]]);
  });
  it("skips missed runs and weekends, preserving the weekly anchor even when early", () => {
    expect(nextDue("2026-12-11", "Weekdays", "2026-12-11")).toBe("2026-12-14");
    expect(nextDue("2026-12-11", "Weekdays", "2026-12-20")).toBe("2026-12-21");
    expect(nextDue(base.due, "Weekly", "2026-12-29")).toBe("2027-01-03");
    expect(nextDue(base.due, "Weekly", "2026-12-10")).toBe("2026-12-20");
    expect(nextDue(base.due, "Daily", "2026-12-31")).toBe("2027-01-01");
    expect(nextDue("2024-02-28", "Daily", "2024-02-28")).toBe("2024-02-29");
    expect(nextDue("2026-03-08", "Daily", "2026-03-08")).toBe("2026-03-09");
    expect(() => nextDue("9999-12-31", "Daily", base.due)).toThrow();
  });
  it("copies links and priority only to one successor and validates recurring backups", () => {
    const task: Todo = {
      ...base,
      important: true,
      repeat: "Daily",
      source: { id: "m", taskId: "t" },
    };
    const { completed, next } = finishTodo(task, base.due, "next", 42);
    expect(next).toEqual({ ...task, id: "next", due: "2026-12-14", createdAt: 42 });
    expect(completed.completedOn).toBe(base.due);
    expect(completed.repeat).toBeUndefined();
    expect(
      finishTodo({ ...completed, finished: false }, base.due, "another", 43).next,
    ).toBeUndefined();
    expect(validateTodos([completed, next])).toEqual([completed, next]);
    expect(() => validateTodos([{ ...base, repeat: "Sometimes" }])).toThrow();
    expect(() => validateTodos([{ ...completed, repeat: "Daily" }])).toThrow();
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
