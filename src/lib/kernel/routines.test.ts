import { describe, expect, it } from "vitest";
import { messageFor, nextTime, restoreRoutines, settle, type Routine } from "./routines";
const row: Routine = {
  id: "r",
  title: "Private name",
  prompt: "Teach a concept",
  repeat: "Weekdays",
  weekday: 1,
  time: "09:00",
  next: 1,
  enabled: true,
  token: "claimed",
  started: 1,
  failures: 0,
  results: [],
};
const at = new Date(2026, 11, 11, 9);
describe("Local routines", () => {
  it("skips the weekend even at the exact minute", () => {
    expect(new Date(nextTime(row, at))).toEqual(new Date(2026, 11, 14, 9));
    expect(new Date(nextTime(row, new Date(2026, 11, 11, 8, 59)))).toEqual(at);
  });
  it("anchors a weekly run and folds missed work into one result", () => {
    const r = settle(
      { ...row, repeat: "Weekly" },
      { at: at.getTime(), failed: false, text: "complete", unread: true },
    );
    expect(new Date(r.next)).toEqual(new Date(2026, 11, 14, 9));
    expect(r.results).toHaveLength(1);
    expect(r.token).toBe("");
  });
  it("disables one-shots and pauses after three failures", () => {
    const result = { at: at.getTime(), failed: true, text: "Retry", unread: true };
    expect(settle({ ...row, repeat: "Once" }, result).enabled).toBe(false);
    expect(settle({ ...row, failures: 2 }, result).enabled).toBe(false);
    expect(settle({ ...row, failures: 2 }, { ...result, failed: false }).failures).toBe(0);
  });
  it("bounds history and resets grants on import", () => {
    let r = row;
    for (let i = 0; i < 10; i++)
      r = settle(r, { at: at.getTime() + i, text: String(i), unread: true, failed: false });
    expect(r.results).toHaveLength(7);
    expect(r.results[0]?.text).toBe("9");
    expect(restoreRoutines([row])[0]).toMatchObject({
      enabled: false,
      next: 0,
      token: "",
      started: 0,
    });
    expect(restoreRoutines(undefined)).toEqual([]);
    expect(() => restoreRoutines([{ ...row, time: "24:60" }])).toThrow();
  });
  it("only sends the approved message and local date", () => {
    expect(messageFor(row, at)).toBe("Local date: 2026-12-11\n\nTeach a concept");
  });
});
