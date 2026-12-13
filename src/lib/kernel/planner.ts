import type { ChatMessage } from "./types";

export const cadences = ["Daily", "Weekdays", "Weekly"] as const;
export type Cadence = (typeof cadences)[number];

export type Todo = {
  repeat?: Cadence;
  id: string;
  text: string;
  due: string;
  important: boolean;
  finished: boolean;
  completedOn?: string;
  createdAt: number;
  source?: { taskId: string; id: string };
};

export type PlannerPage = "Tasks" | "Saved" | "Find";
export type PlannerStart = {
  page: PlannerPage;
  view?: TaskView;
  query?: string;
  draft?: string;
  source?: ChatMessage;
};
export type TaskView = "Today" | "Week" | "Later" | "All" | "Done";

// Use the local calendar date, including across UTC midnight and DST transitions.
export function calendarDay(offset = 0, now = new Date()) {
  const d = new Date(now);
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + offset);
  return [
    String(d.getFullYear()).padStart(4, "0"),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}

export function taskView(items: Todo[], view: TaskView, today: string, selected = today) {
  return items
    .filter((t) =>
      view === "Done"
        ? t.finished
        : view === "Week"
          ? !t.finished && t.due === selected
          : !t.finished && (view === "All" || (view === "Today" ? t.due <= today : t.due > today)),
    )
    .sort(
      (a, b) =>
        Number(b.important) - Number(a.important) ||
        a.due.localeCompare(b.due) ||
        a.createdAt - b.createdAt,
    );
}

export function weekAgenda(items: Todo[], today: string, offset: number) {
  const totals = new Map<string, number>();
  for (const item of items) {
    if (!item.finished) totals.set(item.due, (totals.get(item.due) ?? 0) + 1);
  }
  const start = new Date(today + "T12:00");
  return Array.from({ length: 7 }, (_, i) => {
    const day = calendarDay(offset + i, start);
    return { day, count: totals.get(day) ?? 0 };
  });
}

// A late completion skips missed dates. Weekly tasks keep their chosen weekday.
export function nextDue(due: string, repeat: Cadence, today: string) {
  const anchor = new Date(due + "T12:00");
  const start = new Date((today > due ? today : due) + "T12:00");
  for (let step = 1; step <= 7; step++) {
    const day = calendarDay(step, start);
    if (!validDay(day)) throw new Error("Choose an earlier due date or turn off repeat.");
    const weekday = new Date(day + "T12:00").getDay();
    if (repeat === "Weekly" && weekday !== anchor.getDay()) continue;
    if (repeat === "Weekdays" && (weekday === 0 || weekday === 6)) continue;
    return day;
  }
  throw new Error("Could not schedule the next task.");
}

// History is a single occurrence. Reopening it never starts a second series.
export function finishTodo(
  task: Todo,
  today: string,
  newId: string,
  now: number,
): { completed: Todo; next?: Todo } {
  const completed = { ...task, finished: true, completedOn: today };
  delete completed.repeat;
  if (task.finished || !task.repeat) return { completed };
  const next = {
    ...task,
    id: newId,
    due: nextDue(task.due, task.repeat, today),
    createdAt: now,
  };
  delete next.completedOn;
  return { completed, next };
}

// Suggest list items only. The user can change every line before adding anything.
export function taskDraft(text: string) {
  const entries: string[] = [];
  let hasList = false;
  let fence = "";
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (fence) {
      if (line.startsWith(fence)) fence = "";
      continue;
    }
    if (line.startsWith("~~~") || line.startsWith("\x60\x60\x60")) {
      fence = line.slice(0, 3);
      continue;
    }
    const match = line.match(/^(?:[-*+•]|\d+[.)])\s+(.+)/);
    if (!match?.[1]) continue;
    hasList = true;
    if (/^\[[xX]\]\s/.test(match[1])) continue;
    const item = match[1]
      .replace(/^\[ \]\s+/, "")
      .replace(/\*\*(.+?)\*\*/g, "$1")
      .trim();
    if (item) entries.push(item);
  }
  return hasList ? Array.from(new Set(entries)).join("\n") : text.trim().replace(/\s+/g, " ");
}
export function parseTasks(value: string) {
  const lines = [
    ...new Set(
      value
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ];
  if (!lines.length) throw new Error("Write at least one task.");
  if (lines.length > 50) throw new Error("Add up to 50 tasks at a time.");
  if (lines.some((line) => line.length > 500))
    throw new Error("Keep each task under 501 characters.");
  return lines;
}
export function snippet(text: string, query: string) {
  const start = Math.max(0, text.toLowerCase().indexOf(query.toLowerCase()) - 42);
  const end = start + Math.max(160, query.length + 65);
  return {
    prefix: start ? "…" : "",
    body: text.slice(start, end),
    suffix: end < text.length ? "…" : "",
  };
}

function validDay(value: unknown) {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}
export function validateTodos(input: unknown): Todo[] {
  if (input === undefined) return [];
  if (
    !Array.isArray(input) ||
    input.some(
      (t) =>
        !t ||
        typeof t.id !== "string" ||
        typeof t.text !== "string" ||
        !t.text.trim() ||
        t.text.length > 500 ||
        !validDay(t.due) ||
        (t.repeat !== undefined && (!cadences.includes(t.repeat) || t.finished)) ||
        (t.completedOn !== undefined && !validDay(t.completedOn)) ||
        typeof t.important !== "boolean" ||
        typeof t.finished !== "boolean" ||
        !Number.isFinite(t.createdAt) ||
        (t.source !== undefined &&
          (!t.source || typeof t.source.id !== "string" || typeof t.source.taskId !== "string")),
    )
  )
    throw new Error("The task list in this backup is invalid.");
  return input;
}
