import { describe, expect, it } from "vitest";
import { MAX_AGENT_PLAN_STEPS, MAX_PLAN_STEP_ATTEMPTS, toolRequiresComputerAssessment, toolRequiresDeliveredComputerObservation, transitionPlanStep, validateAgentPlan } from "./agent-runtime";
import type { Step } from "./types";

const plan = (): Step[] => [
  { id: "1", title: "Inspect", status: "pending" },
  { id: "2", title: "Make change", status: "pending" },
];

describe("agent runtime policy", () => {
  it("accepts a bounded, normalized plan", () => {
    expect(validateAgentPlan(["  Inspect the app  ", "Make the requested change\n", "Verify the result"])).toEqual({
      ok: true, steps: ["Inspect the app", "Make the requested change", "Verify the result"],
    });
  });

  it("rejects empty, oversized, malformed and overlong plans", () => {
    expect(validateAgentPlan([]).ok).toBe(false);
    expect(validateAgentPlan([" "]).ok).toBe(false);
    expect(validateAgentPlan(["valid", 42]).ok).toBe(false);
    expect(validateAgentPlan(["x".repeat(181)]).ok).toBe(false);
    expect(validateAgentPlan(Array.from({ length: MAX_AGENT_PLAN_STEPS + 1 }, () => "step")).ok).toBe(false);
  });

  it("requires a plan before tools can execute", () => {
    expect(validateAgentPlan({ steps: ["run something"] }).ok).toBe(false);
  });

  it("enforces sequential plan progress and rejects skipping ahead", () => {
    expect(transitionPlanStep(plan(), 2, "start").ok).toBe(false);
    const started = transitionPlanStep(plan(), 1, "start", 10);
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    expect(started.steps[0]).toMatchObject({ status: "running", startedAt: 10, attempts: 1 });
    expect(transitionPlanStep(started.steps, 1, "complete", 20)).toMatchObject({
      ok: true, steps: [{ status: "done", endedAt: 20 }, { status: "pending" }],
    });
  });

  it("allows bounded retries after failure and prevents retry-limit bypass", () => {
    let steps = plan();
    for (let attempt = 1; attempt <= MAX_PLAN_STEP_ATTEMPTS; attempt++) {
      const started = transitionPlanStep(steps, 1, "start", attempt * 10);
      expect(started.ok).toBe(true);
      if (!started.ok) return;
      const failed = transitionPlanStep(started.steps, 1, "fail", attempt * 10 + 1);
      expect(failed.ok).toBe(true);
      if (!failed.ok) return;
      steps = failed.steps;
    }
    expect(transitionPlanStep(steps, 1, "start").ok).toBe(false);
  });

  it("requires an active step before completion or failure", () => {
    expect(transitionPlanStep(plan(), 1, "complete").ok).toBe(false);
    expect(transitionPlanStep(plan(), 1, "fail").ok).toBe(false);
  });

  it("blocks tools until a fresh accessibility or visual inspection verifies computer actions", () => {
    expect(toolRequiresComputerAssessment("computer_click", true)).toBe(true);
    expect(toolRequiresComputerAssessment("write_file", true)).toBe(true);
    expect(toolRequiresComputerAssessment("computer_inspect", true)).toBe(false);
    expect(toolRequiresComputerAssessment("computer_visual_inspect", true)).toBe(false);
    expect(toolRequiresComputerAssessment("computer_visual_click", true)).toBe(true);
    expect(toolRequiresComputerAssessment("computer_click", false)).toBe(false);
  });
  it("does not allow a computer action until a fresh observation has reached a separate model turn", () => {
    expect(toolRequiresDeliveredComputerObservation("computer_click", true)).toBe(true);
    expect(toolRequiresDeliveredComputerObservation("computer_visual_click", true)).toBe(true);
    expect(toolRequiresDeliveredComputerObservation("computer_type", true)).toBe(true);
    expect(toolRequiresDeliveredComputerObservation("computer_inspect", true)).toBe(false);
    expect(toolRequiresDeliveredComputerObservation("computer_visual_inspect", true)).toBe(false);
    expect(toolRequiresDeliveredComputerObservation("computer_click", false)).toBe(false);
    expect(toolRequiresDeliveredComputerObservation("write_file", true)).toBe(false);
  });

});
