import { describe, expect, it } from "vitest";
import { ExecutionGrantStore } from "./execution-grants";
import { authorizeExecution } from "./execution-approval";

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
