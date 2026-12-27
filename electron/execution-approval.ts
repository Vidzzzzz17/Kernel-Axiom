export const MAX_APPROVAL_INPUT_CHARS = 3_000;

/** Ensure the user sees the complete payload in the native execution approval dialog. */
export function assertApprovalInput(value: unknown): string {
  if (typeof value !== "string") throw new Error("Execution input must be text.");
  if (value.length > MAX_APPROVAL_INPUT_CHARS) {
    throw new Error(`Execution input exceeds the ${MAX_APPROVAL_INPUT_CHARS}-character approval limit.`);
  }
  return value;
}
import type { ExecutionCapability, ExecutionGrantStore } from "./execution-grants";

type AuthorizeExecutionOptions = {
  grants: ExecutionGrantStore;
  taskToken: string;
  capability: ExecutionCapability;
  approve: () => Promise<boolean>;
  isTaskActive: () => boolean;
};

/**
 * Keep the grant alive only during the approval dialog. Revalidate the task after
 * the dialog closes so a stop/reload while the user is deciding cannot authorize work.
 */
export async function authorizeExecution(options: AuthorizeExecutionOptions): Promise<boolean> {
  const grant = options.grants.issue(options.taskToken, options.capability);
  try {
    if (!(await options.approve())) return false;
    if (!options.isTaskActive()) throw new Error("Execution authorization expired or was revoked.");
    if (!options.grants.consume(grant, options.taskToken, options.capability)) {
      throw new Error("Execution authorization expired or was revoked.");
    }
    return true;
  } finally {
    options.grants.revoke(grant);
  }
}
