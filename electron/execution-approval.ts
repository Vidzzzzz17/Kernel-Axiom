export const MAX_APPROVAL_INPUT_CHARS = 3_000;

/** Ensure the user sees the complete payload in the native execution approval dialog. */
export function assertApprovalInput(value: unknown): string {
  if (typeof value !== "string") throw new Error("Execution input must be text.");
  if (value.length > MAX_APPROVAL_INPUT_CHARS) {
    throw new Error(`Execution input exceeds the ${MAX_APPROVAL_INPUT_CHARS}-character approval limit.`);
  }
  return value;
}
