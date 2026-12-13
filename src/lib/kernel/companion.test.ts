import { describe, expect, it } from "vitest";
import { dailyBrief, nextReview, isTracked, prepareFollowUp, type Tracked } from "./companion";
import type { Todo } from "./planner";

const friday = new Date(2026, 11, 11, 23, 58);
const chat: Tracked = {
  id: "1",
  title: "Launch",
  createdAt: 1,
  updatedAt: 2,
  follow: {
    goal: "Prepare the launch",
    cadence: "Daily",
    next: "2026-12-11",
    paused: false,
    role: "Reviewer",
  },
};
const item: Todo = {
  id: "t",
  text: "Check the build",
  important: true,
  finished: false,
  due: "2026-12-10",
  createdAt: 1,
  source: { id: "m", taskId: "1" },
};
describe("Companion", () => {
  it("rolls local dates over weekends and years", () => {
    expect(nextReview("Weekdays", friday, true)).toBe("2026-12-14");
    expect(nextReview("Weekdays", new Date(2026, 11, 12))).toBe("2026-12-14");
    expect(nextReview("Weekly", new Date(2026, 11, 29), true)).toBe("2027-01-05");
    expect(nextReview("Daily", friday, true)).toBe("2026-12-12");
  });
  it("keeps missed reviews visible, excludes paused and future goals", () => {
    const brief = dailyBrief(
      [
        chat,
        { ...chat, id: "2", follow: { ...chat.follow, paused: true } },
        { ...chat, id: "3", follow: { ...chat.follow, next: "2026-12-15" } },
      ],
      [item],
      new Date(2026, 11, 13),
    );
    expect(brief.due.map((t) => t.id)).toEqual(["1"]);
    expect(brief.overdue).toBe(1);
    expect(brief.spoken).toContain(item.text);
    expect(brief.draft).toContain(chat.follow.goal);
  });
  it("only includes open tasks linked to the selected chat", () => {
    const prepared = prepareFollowUp(chat, [
      item,
      { ...item, source: { id: "n", taskId: "2" }, text: "Private" },
      { ...item, text: "Finished", finished: true },
    ]);
    expect(prepared).toContain("reviewer");
    expect(prepared).toContain(item.text);
    expect(prepared).not.toContain("Private");
    expect(prepared).not.toContain("Finished");
  });
  it("rejects bad dates and migrated goals of the wrong type", () => {
    expect(isTracked({ ...chat, follow: { ...chat.follow, next: "2027-02-29" } })).toBe(false);
    expect(isTracked({ ...chat, follow: { ...chat.follow, goal: " " } })).toBe(false);
    expect(isTracked(chat)).toBe(true);
  });
});
