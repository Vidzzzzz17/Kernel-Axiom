export const MAX_AGENT_PLAN_STEPS = 8;
export const MAX_AGENT_PLAN_STEP_LENGTH = 180;
export const MAX_PLAN_STEP_ATTEMPTS = 3;

export type AgentPlanValidation =
  | { ok: true; steps: string[] }
  | { ok: false; error: string };

export type PlanStepAction = "start" | "complete" | "fail";
export type PlanStepTransition =
  | { ok: true; steps: import("./types").Step[] }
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
  return assessmentPending && toolName !== "computer_inspect";
}


/** Require concise, evidence-backed outcome assessment before a plan step completes. */
export function validateStepAssessment(value: unknown): { ok: true; evidence: string } | { ok: false; error: string } {
  if (typeof value !== "string") return { ok: false, error: "Verification evidence must be text." };
  const evidence = value.replace(/\s+/g, " ").trim();
  if (evidence.length < 12 || evidence.length > 1000) return { ok: false, error: "Outcome assessment requires 12–1000 characters of concrete verification evidence." };
  return { ok: true, evidence };
}


export interface VerificationObservation {
  toolName: string;
  output: string;
}

export const READ_ONLY_VERIFICATION_TOOLS = new Set([
  "read_file",
  "list_files",
  "fetch_url",
  "web_search",
  "computer_inspect",
]);

function normalizeEvidenceText(value: string): string {
  return value.replace(/\s+/g, " ").trim().toLocaleLowerCase();
}

/**
 * Deterministic evidence gate: completion must cite a verbatim excerpt from a
 * successful read-only observation produced during the currently running step.
 * This anchors claims to tool output; it is not a semantic truth oracle.
 */
export function assessStepEvidence(
  value: unknown,
  observations: VerificationObservation[],
): { ok: true; evidence: string; sourceTool: string } | { ok: false; error: string } {
  const shape = validateStepAssessment(value);
  if (!shape.ok) return shape;
  const candidates = observations.filter((observation) =>
    READ_ONLY_VERIFICATION_TOOLS.has(observation.toolName) && observation.output.trim().length > 0,
  );
  if (!candidates.length) {
    return { ok: false, error: "No successful read-only verification result exists for this step. Inspect or read the result before completing it." };
  }
  const openingIndex = shape.evidence.search(/["“]/);
  const openingQuote = openingIndex >= 0 ? shape.evidence[openingIndex] : undefined;
  const closingQuote = openingQuote === "“" ? "”" : openingQuote === '"' ? '"' : undefined;
  const closingIndex = closingQuote ? shape.evidence.indexOf(closingQuote, openingIndex + 1) : -1;
  const quotedText = closingIndex > openingIndex
    ? shape.evidence.slice(openingIndex + 1, closingIndex).trim()
    : "";
  if (quotedText.length < 12 || quotedText.length > 300) {
    return { ok: false, error: "Include a verbatim excerpt of at least 12 characters in quotation marks from a read-only tool result." };
  }
  const excerpt = normalizeEvidenceText(quotedText);
  const source = candidates.find((observation) => normalizeEvidenceText(observation.output).includes(excerpt));
  if (!source) {
    return { ok: false, error: "The quoted evidence does not match any read-only tool result observed during this step. Inspect the current state and cite an exact excerpt." };
  }
  return { ok: true, evidence: shape.evidence, sourceTool: source.toolName };
}
