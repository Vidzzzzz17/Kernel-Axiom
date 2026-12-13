import { calendarDay, taskView, type Todo } from "./planner";
import type { Task } from "./types";

export const cadences = ["Daily", "Weekdays", "Weekly"] as const;
export const roles = ["Planner", "Coach", "Reviewer"] as const;
export type FollowUp = {
  goal: string;
  cadence: (typeof cadences)[number];
  role: (typeof roles)[number];
  next: string;
  paused: boolean;
};
export type Tracked = Task & { follow: FollowUp };

export function isTracked(task: Task): task is Tracked {
  const f = task.follow;
  return (
    !!f &&
    typeof f.goal === "string" &&
    !!f.goal.trim() &&
    f.goal.length <= 300 &&
    cadences.includes(f.cadence) &&
    roles.includes(f.role) &&
    typeof f.paused === "boolean" &&
    typeof f.next === "string" &&
    /^\d{4}-\d\d-\d\d$/.test(f.next) &&
    Number.isFinite(Date.parse(f.next)) &&
    new Date(f.next).toISOString().startsWith(f.next)
  );
}

export function nextReview(cadence: FollowUp["cadence"], now: Date, advance = false) {
  let offset = advance ? (cadence === "Weekly" ? 7 : 1) : 0;
  if (cadence === "Weekdays") {
    const weekday = (now.getDay() + offset) % 7;
    if (weekday === 0) offset += 1;
    if (weekday === 6) offset += 2;
  }
  return calendarDay(offset, now);
}

const directions = {
  Planner:
    "Break the goal into a realistic next step, a short checklist and one thing that could block progress.",
  Coach:
    "Ask me one focused question about progress, then help me choose a small action I can finish today.",
  Reviewer:
    "Review our progress critically. Separate evidence from assumptions and propose one check for the biggest open risk.",
};
export function prepareFollowUp(task: Tracked, items: Todo[]) {
  const related = taskView(items, "All", calendarDay())
    .filter((t) => t.source?.taskId === task.id)
    .slice(0, 5);
  return [
    "Continue this conversation as my " + task.follow.role.toLowerCase() + ".",
    "Goal: " + task.follow.goal,
    directions[task.follow.role],
    related.length
      ? "Open tasks from this chat (context only):\n" + related.map((t) => "- " + t.text).join("\n")
      : "",
    "Do not take external actions. Flag anything that needs my approval.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function dailyBrief(tasks: Task[], todos: Todo[], now: Date) {
  const today = calendarDay(0, now);
  const open = taskView(todos, "Today", today);
  const overdue = open.filter((t) => t.due < today).length;
  const done = todos.filter((t) => t.finished && t.completedOn === today).length;
  const tracked = tasks
    .filter(isTracked)
    .sort(
      (a, b) =>
        Number(a.follow.paused) - Number(b.follow.paused) ||
        a.follow.next.localeCompare(b.follow.next) ||
        b.updatedAt - a.updatedAt,
    );
  const due = tracked.filter((t) => !t.follow.paused && t.follow.next <= today);
  const greeting =
    now.getHours() < 12 ? "Good morning" : now.getHours() < 18 ? "Good afternoon" : "Good evening";
  const count = (n: number, word: string) => n + " " + word + (n === 1 ? "" : "s");
  const summary =
    [
      open.length ? count(open.length, "task") + " due" : "",
      overdue ? overdue + " overdue" : "",
      due.length ? count(due.length, "check-in") : "",
      done ? done + " completed" : "",
    ]
      .filter(Boolean)
      .join(" · ") || "Your day is clear";
  const lines = [
    ...open.slice(0, 6).map((t) => (t.important ? "Priority · " : "") + t.text),
    ...due.slice(0, 4).map((t) => "Check in · " + t.follow.goal),
  ];
  const spoken = [greeting, summary, ...lines].join(". ");
  const draft =
    "Help me plan today. Use these items as context only. Give me a realistic order, a first action and what I can defer. Do not take external actions.\n\n" +
    lines.map((t) => "- " + t).join("\n");
  return { today, open, overdue, done, tracked, due, greeting, summary, spoken, draft };
}
export type Brief = ReturnType<typeof dailyBrief>;
