import { describe, expect, it } from "vitest";
import { assessStepEvidence, MAX_AGENT_PLAN_STEPS, MAX_PLAN_STEP_ATTEMPTS, toolRequiresComputerAssessment, transitionPlanStep, validateAgentPlan, validateStepAssessment } from "./agent-runtime";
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

  it("blocks every tool except a fresh inspection while computer verification is pending", () => {
    expect(toolRequiresComputerAssessment("computer_click", true)).toBe(true);
    expect(toolRequiresComputerAssessment("write_file", true)).toBe(true);
    expect(toolRequiresComputerAssessment("computer_inspect", true)).toBe(false);
    expect(toolRequiresComputerAssessment("computer_click", false)).toBe(false);
  });
  it("requires bounded concrete evidence for semantic outcome assessment", () => {
    expect(validateStepAssessment("")).toMatchObject({ ok: false });
    expect(validateStepAssessment("The saved file exists and matches the requested content.")).toMatchObject({ ok: true });
    expect(validateStepAssessment("x".repeat(1001))).toMatchObject({ ok: false });
  });

  it("requires completion evidence to quote an observed read-only result from the active step", () => {
    const observations = [{ toolName: "read_file", output: "Build completed successfully and output matches the expected configuration." }];
    expect(assessStepEvidence("The file looks good.", observations)).toMatchObject({ ok: false });
    expect(assessStepEvidence('Verified because "the output matches the expected configuration".', observations)).toMatchObject({ ok: true, sourceTool: "read_file" });
    expect(assessStepEvidence('Verified because "the output is definitely correct".', observations)).toMatchObject({ ok: false });
    expect(assessStepEvidence('Verified because "the output matches the expected configuration".', [])).toMatchObject({ ok: false });
    expect(assessStepEvidence('Verified because "the output matches the expected configuration".', [{ toolName: "write_file", output: "the output matches the expected configuration" }])).toMatchObject({ ok: false });
  });

});
