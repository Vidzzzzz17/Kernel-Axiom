import { describe, expect, it } from "vitest";
import { assertApprovalInput, MAX_APPROVAL_INPUT_CHARS } from "./execution-approval";

describe("execution approval input", () => {
  it("returns the exact input that will be shown to the user", () => {
    const input = "node -e \"console.log(1)\"";
    expect(assertApprovalInput(input)).toBe(input);
  });

  it("allows input exactly at the visible approval limit", () => {
    const input = "x".repeat(MAX_APPROVAL_INPUT_CHARS);
    expect(assertApprovalInput(input)).toBe(input);
  });

  it("rejects input that would otherwise be truncated in the approval dialog", () => {
    expect(() => assertApprovalInput("x".repeat(MAX_APPROVAL_INPUT_CHARS + 1))).toThrow(/approval limit/);
  });

  it("rejects non-string input", () => {
    expect(() => assertApprovalInput(null)).toThrow(/must be text/);
  });
});
