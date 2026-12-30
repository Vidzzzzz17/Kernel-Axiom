import type { AgentActionLedger } from "./agent-idempotency";
import { runActionOnce } from "./agent-idempotency";
import type { AgentCapabilityEnvironment } from "./agent-capabilities";
import { getAgentToolPolicyDenial } from "./agent-policy";

export interface AgentExecutionPolicyState {
  planAccepted: boolean;
  hasRunningPlanStep: boolean;
  computerAssessmentPending: boolean;
}

export interface AgentExecutionAdapterOptions<Args extends Record<string, unknown>> {
  runId: string;
  signal: AbortSignal;
  environment: AgentCapabilityEnvironment;
  ledger: AgentActionLedger;
  getPolicyState: () => AgentExecutionPolicyState;
  executeTool: (name: string, args: Args) => Promise<string>;
}

/**
 * Boundary between the model/tool-call loop and concrete runtime adapters.
 *
 * This layer owns the mandatory pre-dispatch policy gate and durable
 * idempotency wrapper. Concrete tool implementations remain injected so their
 * existing approval prompts, OS checks, and domain-specific validation stay
 * authoritative and cannot be bypassed by model-authored arguments.
 */
export function createAgentExecutionAdapter<Args extends Record<string, unknown>>(
  options: AgentExecutionAdapterOptions<Args>,
) {
  return {
    async execute(name: string, args: Args): Promise<string> {
      options.signal.throwIfAborted();
      const state = options.getPolicyState();
      const denial = getAgentToolPolicyDenial(name, options.environment, state);
      if (denial) return denial;

      return runActionOnce(
        options.ledger,
        options.runId,
        name,
        args,
        async () => {
          options.signal.throwIfAborted();
          return options.executeTool(name, args);
        },
      );
    },
  };
}
