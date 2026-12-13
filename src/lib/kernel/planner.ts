import type { ChatMessage } from "./types";

export type Todo = {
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
  query?: string;
  draft?: string;
  source?: ChatMessage;
};
export type TaskView = "Today" | "Later" | "All" | "Done";

// Use the local calendar date, including across UTC midnight and DST transitions.
export function calendarDay(offset = 0, now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, 12);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}

export function taskView(items: Todo[], view: TaskView, today: string) {
  return items
    .filter((t) =>
      view === "Done"
        ? t.finished
        : !t.finished && (view === "All" || (view === "Today" ? t.due <= today : t.due > today)),
    )
    .sort(
      (a, b) =>
        Number(b.important) - Number(a.important) ||
        a.due.localeCompare(b.due) ||
        a.createdAt - b.createdAt,
    );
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
