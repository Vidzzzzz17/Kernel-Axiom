import test from "node:test";
import assert from "node:assert/strict";
import {
  validateSchedule,
  nextOccurrence,
  advanceSchedule,
} from "../src/lib/server/schedule.server.ts";
import type { ServiceDatabase } from "../src/lib/server/service-database.server.ts";
const config = (overrides = {}) =>
  validateSchedule({
    frequency: "daily",
    timezone: "America/New_York",
    time: "02:30",
    weekdays: [1],
    interval_minutes: 15,
    condition: { kind: "always", url: "", text: "" },
    ...overrides,
  });
test("daily schedules skip nonexistent DST times and execute folds once", () => {
  assert.equal(
    nextOccurrence(config(), new Date("2026-03-08T06:00:00Z")).toISOString(),
    "2026-03-09T06:30:00.000Z",
  );
  assert.equal(
    nextOccurrence(config({ time: "01:30" }), new Date("2026-11-01T05:31:00Z")).toISOString(),
    "2026-11-02T06:30:00.000Z",
  );
  assert.equal(
    nextOccurrence(
      config({ time: "01:30" }),
      new Date("2026-11-01T06:00:00Z"),
      new Date("2026-11-01T05:30:00Z"),
    ).toISOString(),
    "2026-11-02T06:30:00.000Z",
  );
});
test("weekly schedules use the selected timezone and intervals preserve cadence", () => {
  assert.equal(
    nextOccurrence(
      config({ frequency: "weekly", timezone: "Asia/Kolkata", time: "09:00" }),
      new Date("2026-12-06T00:00:00Z"),
    ).toISOString(),
    "2026-12-07T03:30:00.000Z",
  );
  assert.equal(
    nextOccurrence(
      config({ frequency: "interval" }),
      new Date("2026-12-07T01:17:00Z"),
      new Date("2026-12-07T00:50:00Z"),
    ).toISOString(),
    "2026-12-07T01:20:00.000Z",
  );
});
test("schedule configuration rejects private targets and invalid cadence", () => {
  assert.throws(() => config({ timezone: "Invalid/Zone" }));
  assert.throws(() => config({ interval_minutes: 1 }));
  assert.throws(() =>
    config({ condition: { kind: "page_changed", url: "https://127.0.0.1", text: "" } }),
  );
  assert.throws(() =>
    config({ condition: { kind: "page_contains", url: "https://example.com", text: "" } }),
  );
});
test("monitor establishes a baseline, detects changes, and rechecks permission", async () => {
  let permission = true,
    reads = 0;
  const due = {
    id: "schedule",
    user_id: "owner",
    agent_id: "agent",
    lease_token: "lease",
    config: config({
      frequency: "interval",
      condition: { kind: "page_changed", url: "https://example.com", text: "" },
    }),
    next_run: new Date(Date.now() - 60000).toISOString(),
    fingerprint: null as string | null,
    matched: false,
  };
  const finishes: Record<string, unknown>[] = [];
  const db = (async (path: string, body?: unknown) => {
    if (path === "rpc/kernel_claim_schedule") return [due];
    if (path.startsWith("kernel_agents?"))
      return [{ allowed_tools: permission ? ["read_web"] : [] }];
    finishes.push(body as Record<string, unknown>);
    return true;
  }) as ServiceDatabase;
  const reader = async () => {
    reads++;
    return {
      status: 200,
      url: "https://example.com/",
      title: "Example",
      text: "Updated public page",
    };
  };
  await advanceSchedule(db, new AbortController().signal, reader);
  assert.equal(finishes[0]?.["should_run"], false);
  assert.equal(typeof finishes[0]?.["observed_fingerprint"], "string");
  due.fingerprint = "old-baseline";
  await advanceSchedule(db, new AbortController().signal, reader);
  assert.equal(finishes[1]?.["should_run"], true);
  permission = false;
  await advanceSchedule(db, new AbortController().signal, reader);
  assert.equal(reads, 2);
  assert.equal(finishes[2]?.["should_run"], false);
  assert.equal(typeof finishes[2]?.["failure"], "string");
});
