export const MAX_AGENT_PLAN_STEPS = 8;
export const MAX_AGENT_PLAN_STEP_LENGTH = 180;

export type AgentPlanValidation =
  | { ok: true; steps: string[] }
  | { ok: false; error: string };

/**
 * Validate model-produced plans before they are shown as accepted task plans.
 * Plans are bounded metadata, not permissions: every tool still passes its own
 * trusted approval and capability checks.
 */
export function validateAgentPlan(value: unknown): AgentPlanValidation {
  if (!Array.isArray(value)) return { ok: false, error: "steps must be an array." };
  if (value.length < 1 || value.length > MAX_AGENT_PLAN_STEPS) {
    return { ok: false, error: `A plan must contain between 1 and ${MAX_AGENT_PLAN_STEPS} steps.` };
  }

  const steps: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") return { ok: false, error: "Every plan step must be text." };
    const step = item.replace(/\s+/g, " ").trim();
    if (!step || step.length > MAX_AGENT_PLAN_STEP_LENGTH) {
      return { ok: false, error: `Each step must contain 1–${MAX_AGENT_PLAN_STEP_LENGTH} characters.` };
    }
    steps.push(step);
  }

  return { ok: true, steps };
}

/**
 * A successful desktop input action must be followed by a fresh inspection
 * before the agent can use another tool. This is a minimal assessor gate:
 * sending input is not treated as proof that the requested outcome happened.
 */
export function toolRequiresComputerAssessment(toolName: string, assessmentPending: boolean): boolean {
  return assessmentPending && toolName !== "computer_inspect";
}
