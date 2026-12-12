import { expect, it } from "vitest";
import { sanitize, summarize, empty, phaseOf } from "./peek";
it("keeps widget data free of prompts and step details", () => {
  const screen = summarize("speaking", false, [
    { id: "secret", title: "private", status: "done" },
    { id: "2", title: "private", status: "running" },
  ]);
  expect(screen).toEqual({ phase: "writing", done: 1, total: 2 });
  expect(sanitize({ ...screen, notes: "secret" })).toEqual(screen);
  expect(sanitize({ phase: "toString", done: 0, total: 2 })).toEqual(empty);
  expect(sanitize({ phase: "working", done: 30, total: 3 })).toEqual({
    phase: "working",
    done: 3,
    total: 3,
  });
});
it("prioritizes pending decisions and distinguishes stopping from success", () => {
  expect(phaseOf("reading", true)).toBe("approval");
  expect(phaseOf("paused", false)).toBe("paused");
  expect(phaseOf("error", false)).toBe("error");
  expect(phaseOf("done", false)).toBe("done");
});
