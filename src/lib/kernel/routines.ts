import { calendarDay } from "./planner";
export const repeats = ["Once", "Daily", "Weekdays", "Weekly"] as const;
export type Repeat = (typeof repeats)[number];
export type RoutineResult = { at: number; text: string; failed: boolean; unread: boolean };
export type Routine = {
  id: string;
  title: string;
  prompt: string;
  time: string;
  repeat: Repeat;
  weekday: number;
  next: number;
  enabled: boolean;
  token: string;
  started: number;
  failures: number;
  results: RoutineResult[];
};
export const examples = [
  {
    title: "Coding warm-up",
    prompt:
      "Give me one short TypeScript coding challenge inspired by today's date. Include example inputs and outputs, two edge cases, and a hint. Hold back the solution.",
  },
  {
    title: "Study sprint",
    prompt:
      "Give me a 15-minute study session on a different computer science concept based on the date. Explain it with one real example, then ask three quick questions.",
  },
  {
    title: "English practice",
    prompt:
      "Teach me three useful expressions for professional conversations. Pick a scenario based on the date. Include examples and a short role-play I can answer.",
  },
];

export function messageFor(r: Pick<Routine, "prompt">, date: Date) {
  return "Local date: " + calendarDay(0, date) + "\n\n" + r.prompt;
}
export function validTime(s: string) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
}
// Pick the next local occurrence, skipping missed intervals and DST gaps.
export function nextTime(r: Pick<Routine, "repeat" | "weekday" | "time">, after: Date) {
  if (!validTime(r.time)) throw new Error("Choose a local time.");
  const hour = Number(r.time.slice(0, 2)),
    minute = Number(r.time.slice(3));
  for (let i = 0; i <= 7; i++) {
    const at = new Date(after.getFullYear(), after.getMonth(), after.getDate() + i, hour, minute);
    if (at <= after) continue;
    if (r.repeat === "Weekdays" && (at.getDay() === 0 || at.getDay() === 6)) continue;
    if (r.repeat === "Weekly" && at.getDay() !== r.weekday) continue;
    return at.getTime();
  }
  throw new Error("Choose a valid day.");
}

export function settle(r: Routine, result: RoutineResult): Routine {
  const failures = result.failed ? r.failures + 1 : 0;
  const enabled = r.repeat !== "Once" && failures < 3;
  return {
    ...r,
    token: "",
    started: 0,
    enabled,
    failures,
    next: enabled ? nextTime(r, new Date(result.at)) : 0,
    results: [result, ...r.results].slice(0, 7),
  };
}
export function restoreRoutines(value: unknown): Routine[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 10) throw new Error("Invalid routine backup.");
  return value.map((r: Routine) => {
    if (
      !r ||
      typeof r.id !== "string" ||
      !r.id ||
      typeof r.title !== "string" ||
      !r.title.trim() ||
      r.title.length > 70 ||
      typeof r.prompt !== "string" ||
      !r.prompt.trim() ||
      r.prompt.length > 2000 ||
      typeof r.time !== "string" ||
      !validTime(r.time) ||
      !repeats.includes(r.repeat) ||
      !Number.isInteger(r.weekday) ||
      r.weekday < 0 ||
      r.weekday > 6 ||
      !Array.isArray(r.results) ||
      r.results.length > 7 ||
      r.results.some(
        (v) =>
          !v ||
          !Number.isSafeInteger(v.at) ||
          typeof v.failed !== "boolean" ||
          typeof v.unread !== "boolean" ||
          typeof v.text !== "string" ||
          v.text.length > 30000,
      )
    )
      throw new Error("Invalid routine backup.");
    // A backup cannot grant permission to use the network.
    return {
      id: r.id,
      title: r.title,
      prompt: r.prompt,
      repeat: r.repeat,
      weekday: r.weekday,
      time: r.time,
      results: r.results,
      enabled: false,
      started: 0,
      next: 0,
      token: "",
      failures: 0,
    };
  });
}
