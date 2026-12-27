import { describe, expect, it } from "vitest";
import { ExecutionGrantStore } from "./execution-grants";
import { assertApprovalInput, authorizeExecution, MAX_APPROVAL_INPUT_CHARS } from "./execution-approval";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

describe("authorizeExecution", () => {
  it("consumes a single-use grant only after approval and active-task revalidation", async () => {
    const grants = new ExecutionGrantStore();
    const approved = await authorizeExecution({
      grants, taskToken: "task_1", capability: "process.execute-code",
      approve: async () => true, isTaskActive: () => true,
    });
    expect(approved).toBe(true);
    expect(grants.size).toBe(0);
  });

  it("does not authorize when the user cancels", async () => {
    const grants = new ExecutionGrantStore();
    const approved = await authorizeExecution({
      grants, taskToken: "task_1", capability: "process.execute-command",
      approve: async () => false, isTaskActive: () => true,
    });
    expect(approved).toBe(false);
    expect(grants.size).toBe(0);
  });

  it("rejects approval completed after the task was revoked while the dialog was open", async () => {
    const grants = new ExecutionGrantStore();
    const decision = deferred<boolean>();
    let active = true;
    const pending = authorizeExecution({
      grants, taskToken: "task_1", capability: "process.execute-command",
      approve: () => decision.promise, isTaskActive: () => active,
    });
    expect(grants.size).toBe(1);
    active = false;
    decision.resolve(true);
    await expect(pending).rejects.toThrow("Execution authorization expired or was revoked.");
    expect(grants.size).toBe(0);
  });

  it("cleans up a grant when the approval provider throws", async () => {
    const grants = new ExecutionGrantStore();
    await expect(authorizeExecution({
      grants, taskToken: "task_1", capability: "process.execute-code",
      approve: async () => { throw new Error("dialog failed"); }, isTaskActive: () => true,
    })).rejects.toThrow("dialog failed");
    expect(grants.size).toBe(0);
  });
});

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
