import { describe, expect, it } from "vitest";
import { assessOutcome } from "./assessor";
import type { Step } from "./types";

function doneStep(title: string): Step {
  return { id: "s1", title, status: "done", startedAt: 0, endedAt: 1 };
}
function failStep(title: string): Step {
  return { id: "s2", title, status: "failed", startedAt: 0, endedAt: 1 };
}

describe("assessOutcome", () => {
  it("success: all steps done, write confirmed", () => {
    const result = assessOutcome(
      "Save a summary to notes",
      [doneStep("Planning"), doneStep("Wrote file")],
      ["Plan noted. Proceed.", "Wrote 312 characters to notes/summary.md."],
    );
    expect(result.success).toBe(true);
    expect(result.confidence).toBe("high");
  });

  it("failure: steps done but write was denied", () => {
    const result = assessOutcome(
      "Save a summary to notes",
      [doneStep("Planning"), doneStep("Write file")],
      ["Plan noted. Proceed.", "The user denied this write."],
    );
    expect(result.success).toBe(false);
    expect(result.reason).toMatch(/denied/i);
  });

  it("failure: search intent with no results", () => {
    const result = assessOutcome(
      "Search for recent TypeScript releases",
      [doneStep("Searching the web")],
      ["No results."],
    );
    expect(result.success).toBe(false);
    expect(result.reason).toMatch(/no results/i);
  });

  it("low-confidence: write intent but no write_file tool result", () => {
    // Steps all done but the agent only planned and searched — no write confirmed.
    const result = assessOutcome(
      "Write a poem to a file",
      [doneStep("Planning"), doneStep("Thinking")],
      ["Plan noted. Proceed.", "Here are some ideas..."],
    );
    // Should succeed (no hard failure), but confidence is not high because no write confirmed.
    expect(result.success).toBe(true);
    // partial caveat about missing write evidence
    expect(result.partial).toBeDefined();
  });

  it("failure: contradictory — write confirmed but read returns empty", () => {
    const result = assessOutcome(
      "Write and then verify a file",
      [doneStep("Wrote file"), doneStep("Read file")],
      ["Wrote 100 characters to data.txt.", "No file at data.txt"],
    );
    expect(result.success).toBe(false);
    expect(result.reason).toMatch(/contradict/i);
  });

  it("failure: failed step in steps array", () => {
    const result = assessOutcome(
      "Run a command",
      [doneStep("Planning"), failStep("Run command")],
      ["Plan noted. Proceed.", "Error: permission denied"],
    );
    expect(result.success).toBe(false);
  });

  it("success: pure text answer with no steps", () => {
    const result = assessOutcome("What is 2+2?", [], []);
    expect(result.success).toBe(true);
    expect(result.confidence).toBe("medium");
  });

  it("low-confidence: all steps done but no concrete output", () => {
    const result = assessOutcome(
      "Do something",
      [doneStep("Step A")],
      ["Plan noted. Proceed."],
    );
    expect(result.success).toBe(true);
    expect(result.confidence).toBe("low");
  });
});
