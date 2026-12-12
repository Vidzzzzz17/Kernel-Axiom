import { createHash } from "node:crypto";
import { publicURL, readPublicPage } from "./public-web.server.ts";
import type { ServiceDatabase } from "./service-database.server.ts";

export type ScheduleConfig = {
  frequency: "daily" | "weekly" | "interval";
  timezone: string;
  time: string;
  weekdays: number[];
  interval_minutes: number;
  condition: { kind: "always" | "page_changed" | "page_contains"; url: string; text: string };
};
export function validateSchedule(input: unknown): ScheduleConfig {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new Error("Invalid schedule");
  const c = input as ScheduleConfig;
  if (
    !["daily", "weekly", "interval"].includes(c.frequency) ||
    typeof c.timezone !== "string" ||
    c.timezone.length > 80
  )
    throw new Error("Invalid schedule frequency or timezone");
  new Intl.DateTimeFormat("en", { timeZone: c.timezone });
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(c.time)) throw new Error("Invalid wall-clock time");
  if (
    !Array.isArray(c.weekdays) ||
    !c.weekdays.length ||
    c.weekdays.length > 7 ||
    c.weekdays.some((n) => !Number.isInteger(n) || n < 0 || n > 6)
  )
    throw new Error("Invalid weekdays");
  if (
    !Number.isInteger(c.interval_minutes) ||
    c.interval_minutes < 15 ||
    c.interval_minutes > 40320
  )
    throw new Error("Invalid interval");
  if (!c.condition || !["always", "page_changed", "page_contains"].includes(c.condition.kind))
    throw new Error("Invalid condition");
  if (
    typeof c.condition.url !== "string" ||
    typeof c.condition.text !== "string" ||
    c.condition.text.length > 1000
  )
    throw new Error("Invalid condition parameters");
  if (c.condition.kind !== "always") publicURL(c.condition.url);
  if (c.condition.kind === "page_contains" && !c.condition.text.trim())
    throw new Error("Condition needs text");
  return {
    frequency: c.frequency,
    timezone: c.timezone,
    time: c.time,
    weekdays: [...new Set(c.weekdays)],
    interval_minutes: c.interval_minutes,
    condition: { kind: c.condition.kind, url: c.condition.url, text: c.condition.text },
  };
}

/** Nonexistent DST times are skipped; repeated wall-clock times run once per local date. */
export function nextOccurrence(config: ScheduleConfig, after: Date, previousDue?: Date): Date {
  if (!Number.isFinite(after.getTime())) throw new Error("Invalid date");
  if (config.frequency === "interval") {
    const interval = config.interval_minutes * 60000,
      anchor = previousDue?.getTime() ?? after.getTime();
    return new Date(anchor + (Math.floor((after.getTime() - anchor) / interval) + 1) * interval);
  }
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: config.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    weekday: "short",
  });
  const wall = (date: Date) => {
    const p = Object.fromEntries(formatter.formatToParts(date).map((v) => [v.type, v.value]));
    return {
      date: p["year"] + "-" + p["month"] + "-" + p["day"],
      time: p["hour"] + ":" + p["minute"],
      day: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p["weekday"] ?? ""),
    };
  };
  const last = previousDue ? wall(previousDue).date : null,
    start = wall(after);
  const first = Math.floor(after.getTime() / 60000) * 60000 + 60000;
  for (let t = first; t <= first + 8 * 86400000; t += 60000) {
    const candidate = wall(new Date(t));
    if (candidate.date === last || (candidate.date === start.date && candidate.time <= start.time))
      continue;
    if (
      candidate.time === config.time &&
      (config.frequency === "daily" || config.weekdays.includes(candidate.day))
    )
      return new Date(t);
  }
  throw new Error("No occurrence within schedule horizon");
}

type DueSchedule = {
  id: string;
  user_id: string;
  agent_id: string;
  lease_token: string;
  config: ScheduleConfig;
  next_run: string;
  fingerprint: string | null;
  matched: boolean;
};
export async function advanceSchedule(
  db: ServiceDatabase,
  signal: AbortSignal,
  reader = readPublicPage,
) {
  const due = (await db<DueSchedule[]>("rpc/kernel_claim_schedule", {}))[0];
  if (!due) return { claimed: 0 };
  try {
    const config = validateSchedule(due.config);
    let run = config.condition.kind === "always",
      fingerprint = due.fingerprint,
      matched = false;
    if (config.condition.kind !== "always") {
      const agents = await db<{ allowed_tools: string[] }[]>(
        "kernel_agents?id=eq." +
          due.agent_id +
          "&user_id=eq." +
          due.user_id +
          "&select=allowed_tools&limit=1",
      );
      if (!agents[0]?.allowed_tools.includes("read_web"))
        throw new Error("Monitoring permission revoked");
      const page = await reader(config.condition.url, signal);
      fingerprint = createHash("sha256").update(page.text).digest("hex");
      matched = page.text.includes(config.condition.text);
      run =
        config.condition.kind === "page_changed"
          ? due.fingerprint !== null && due.fingerprint !== fingerprint
          : matched && !due.matched;
    }
    const next = nextOccurrence(config, new Date(), new Date(due.next_run));
    const committed = await db("rpc/kernel_finish_schedule", {
      schedule: due.id,
      lease: due.lease_token,
      next_due: next.toISOString(),
      should_run: run,
      observed_fingerprint: fingerprint,
      observed_match: matched,
      failure: null,
    });
    return { claimed: 1, committed, conditionMet: run };
  } catch {
    await db("rpc/kernel_finish_schedule", {
      schedule: due.id,
      lease: due.lease_token,
      next_due: due.next_run,
      should_run: false,
      observed_fingerprint: null,
      observed_match: false,
      failure: "Schedule check failed; verify permissions, public URL and worker configuration.",
    });
    return { claimed: 1, failed: true };
  }
}
