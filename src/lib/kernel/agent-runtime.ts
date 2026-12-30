import type { PlanStepAction, PlanStepTransition } from "./agent-planner";
export { MAX_AGENT_PLAN_STEPS, validateAgentPlan } from "./agent-planner";

export const MAX_PLAN_STEP_ATTEMPTS = 3;

/** Enforce ordered, explicit plan progress with bounded retries. */
export function transitionPlanStep(
  current: import("./types").Step[],
  oneBasedIndex: number,
  action: PlanStepAction,
  now = Date.now(),
): PlanStepTransition {
  if (!Number.isInteger(oneBasedIndex) || oneBasedIndex < 1 || oneBasedIndex > current.length) {
    return { ok: false, error: "Step index is outside the accepted plan." };
  }
  const index = oneBasedIndex - 1;
  const step = current[index];
  if (!step) return { ok: false, error: "Step index is outside the accepted plan." };
  const steps = current.map((item) => ({ ...item }));
  if (action === "start") {
    if (step.status === "done" || step.status === "running") {
      return { ok: false, error: "That step is already running or completed." };
    }
    if (step.status === "failed" && (step.attempts ?? 1) >= MAX_PLAN_STEP_ATTEMPTS) {
      return { ok: false, error: "This step has reached its retry limit." };
    }
    if (steps.slice(0, index).some((item) => item.status !== "done")) {
      return { ok: false, error: "Complete earlier plan steps before starting this one." };
    }
    steps[index] = { ...step, status: "running", startedAt: now, endedAt: undefined, attempts: (step.attempts ?? 0) + 1 };
    return { ok: true, steps };
  }
  if (step.status !== "running") return { ok: false, error: "Only a running step can be completed or failed." };
  steps[index] = { ...step, status: action === "complete" ? "done" : "failed", endedAt: now };
  return { ok: true, steps };
}

/**
 * A successful desktop input action must be followed by a fresh inspection
 * before the agent can use another tool. Sending input is not proof of success.
 */
export function toolRequiresComputerAssessment(toolName: string, assessmentPending: boolean): boolean {
  return assessmentPending && toolName !== "computer_inspect" && toolName !== "computer_visual_inspect";
}


/** A newly captured observation must reach a separate model turn before it can authorize input. */
export function toolRequiresDeliveredComputerObservation(toolName: string, observationPending: boolean): boolean {
  return observationPending
    && toolName.startsWith("computer_")
    && toolName !== "computer_inspect"
    && toolName !== "computer_visual_inspect";
}
