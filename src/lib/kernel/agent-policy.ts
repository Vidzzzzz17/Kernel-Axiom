import { isAgentToolAvailable, type AgentCapabilityEnvironment } from "./agent-capabilities";

export interface AgentToolPolicyState {
  planAccepted: boolean;
  hasRunningPlanStep: boolean;
  computerAssessmentPending: boolean;
}

const PLAN_CONTROL_TOOLS = new Set(["plan", "complete_task", "fail_task"]);

/**
 * Central fail-closed dispatch policy. This is a precondition check only;
 * individual handlers remain responsible for approvals and native enforcement.
 */
export function getAgentToolPolicyDenial(
  name: string,
  environment: AgentCapabilityEnvironment,
  state: AgentToolPolicyState,
): string | null {
  if (!isAgentToolAvailable(name, environment)) {
    return `Tool "${name}" is not granted by the current runtime capability manifest. No action was performed.`;
  }
  if (name !== "plan" && !state.planAccepted) {
    return "Before using tools, call plan with a short, bounded sequence of steps. No action was performed.";
  }
  if (state.planAccepted && !PLAN_CONTROL_TOOLS.has(name) && !state.hasRunningPlanStep) {
    return "Start the next accepted plan step before using tools. No action was performed.";
  }
  if (state.computerAssessmentPending && name !== "computer_inspect" && name !== "computer_visual_inspect") {
    return "A computer action is awaiting verification. Inspect the same target app now before using any other tool. No further action was performed.";
  }
  return null;
}
