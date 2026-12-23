import { describe, expect, it } from "vitest";
import { MAX_AGENT_PLAN_STEPS, toolRequiresComputerAssessment, validateAgentPlan } from "./agent-runtime";

describe("agent runtime policy", () => {
  it("accepts a bounded, normalized plan", () => {
    expect(validateAgentPlan(["  Inspect the app  ", "Make the requested change\n", "Verify the result"])).toEqual({
      ok: true,
      steps: ["Inspect the app", "Make the requested change", "Verify the result"],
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
    // The caller owns this state; validation rejects malformed plans rather
    // than granting capabilities based on model-generated text.
    expect(validateAgentPlan({ steps: ["run something"] }).ok).toBe(false);
  });

  it("blocks every tool except a fresh inspection while computer verification is pending", () => {
    expect(toolRequiresComputerAssessment("computer_click", true)).toBe(true);
    expect(toolRequiresComputerAssessment("write_file", true)).toBe(true);
    expect(toolRequiresComputerAssessment("computer_inspect", true)).toBe(false);
    expect(toolRequiresComputerAssessment("computer_click", false)).toBe(false);
  });
});
