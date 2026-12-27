import { describe, expect, it } from "vitest";
import { ExecutionGrantStore } from "./execution-grants";

describe("ExecutionGrantStore", () => {
  it("issues a grant bound to one task and capability", () => {
    const store = new ExecutionGrantStore();
    const grant = store.issue("task_1", "process.execute-code");
    expect(store.consume(grant, "task_1", "process.execute-code")).toBe(true);
  });

  it("rejects a different task or capability and burns the grant", () => {
    const store = new ExecutionGrantStore();
    const grant = store.issue("task_1", "process.execute-code");
    expect(store.consume(grant, "task_2", "process.execute-code")).toBe(false);
    expect(store.consume(grant, "task_1", "process.execute-code")).toBe(false);
  });

  it("allows a grant to be consumed only once", () => {
    const store = new ExecutionGrantStore();
    const grant = store.issue("task_1", "process.execute-command");
    expect(store.consume(grant, "task_1", "process.execute-command")).toBe(true);
    expect(store.consume(grant, "task_1", "process.execute-command")).toBe(false);
  });

  it("supports explicit single-grant revocation", () => {
    const store = new ExecutionGrantStore();
    const grant = store.issue("task_1", "process.execute-code");
    store.revoke(grant);
    expect(store.consume(grant, "task_1", "process.execute-code")).toBe(false);
  });

  it("expires grants and revokes all outstanding grants", async () => {
    const store = new ExecutionGrantStore();
    const expired = store.issue("task_1", "process.execute-code", 1);
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(store.consume(expired, "task_1", "process.execute-code")).toBe(false);
    const active = store.issue("task_2", "process.execute-command");
    store.revokeAll();
    expect(store.size).toBe(0);
    expect(store.consume(active, "task_2", "process.execute-command")).toBe(false);
  });

  it("rejects missing, non-string, and oversized task identifiers", () => {
    const store = new ExecutionGrantStore();
    expect(() => store.issue(undefined as unknown as string, "process.execute-code")).toThrow("Invalid task identifier.");
    expect(() => store.issue("x".repeat(41), "process.execute-code")).toThrow("Invalid task identifier.");
  });

  it("rejects invalid task identifiers", () => {
    const store = new ExecutionGrantStore();
    expect(() => store.issue("../outside", "process.execute-code")).toThrow("Invalid task identifier.");
  });
});
