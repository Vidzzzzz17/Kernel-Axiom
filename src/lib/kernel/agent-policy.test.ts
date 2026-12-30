import { describe, expect, it } from "vitest";
import { getAgentToolPolicyDenial } from "./agent-policy";

const browser = { desktop: false, computerSessionEnabled: false };
const active = { planAccepted: true, hasRunningPlanStep: true, computerAssessmentPending: false };

describe("agent tool dispatch policy", () => {
  it("fails closed for unknown and environment-ineligible tools", () => {
    expect(getAgentToolPolicyDenial("run_shell", browser, active)).toContain("capability manifest");
    expect(getAgentToolPolicyDenial("computer_click", browser, active)).toContain("capability manifest");
  });

  it("requires an accepted plan before ordinary tools", () => {
    expect(getAgentToolPolicyDenial("read_file", browser, {
      planAccepted: false, hasRunningPlanStep: false, computerAssessmentPending: false,
    })).toContain("call plan");
    expect(getAgentToolPolicyDenial("plan", browser, {
      planAccepted: false, hasRunningPlanStep: false, computerAssessmentPending: false,
    })).toBeNull();
  });

  it("requires an active step for non-control tools after planning", () => {
    expect(getAgentToolPolicyDenial("read_file", browser, {
      ...active, hasRunningPlanStep: false,
    })).toContain("Start the next accepted plan step");
    expect(getAgentToolPolicyDenial("start_plan_step", browser, {
      ...active, hasRunningPlanStep: false,
    })).toContain("capability manifest");
    expect(getAgentToolPolicyDenial("complete_task", browser, active)).toBeNull();
  });

  it("blocks every tool except fresh computer inspection while an action awaits assessment", () => {
    const state = { ...active, computerAssessmentPending: true };
    expect(getAgentToolPolicyDenial("read_file", { desktop: true, computerSessionEnabled: true }, state)).toContain("awaiting verification");
    expect(getAgentToolPolicyDenial("computer_click", { desktop: true, computerSessionEnabled: true }, state)).toContain("awaiting verification");
    expect(getAgentToolPolicyDenial("computer_inspect", { desktop: true, computerSessionEnabled: true }, state)).toBeNull();
    expect(getAgentToolPolicyDenial("computer_visual_inspect", { desktop: true, computerSessionEnabled: true }, state)).toBeNull();
  });

  it("allows eligible tools when all dispatch preconditions hold", () => {
    expect(getAgentToolPolicyDenial("read_file", browser, active)).toBeNull();
  });
});
