import { describe, expect, it, vi } from "vitest";
import { createAgentExecutionAdapter } from "./agent-execution-adapter";
import type { AgentActionRecord } from "./types";

function ledger() {
  const records = new Map<string, AgentActionRecord>();
  return {
    records,
    get: vi.fn(async (id: string) => records.get(id)),
    claim: vi.fn(async (record: AgentActionRecord) => {
      if ([...records.values()].some((item) => item.runId === record.runId && (item.status === "pending" || item.status === "uncertain"))) return false;
      records.set(record.id, record);
      return true;
    }),
    put: vi.fn(async (record: AgentActionRecord) => { records.set(record.id, record); }),
    listForRun: vi.fn(async (runId: string) => [...records.values()].filter((item) => item.runId === runId)),
  };
}

const environment = { desktop: true, computerSessionEnabled: true };
const activePlan = {
  planAccepted: true,
  hasRunningPlanStep: true,
  computerAssessmentPending: false,
};

describe("agent execution adapter", () => {
  it("rejects unknown tools before invoking an implementation or claiming a side effect", async () => {
    const actions = ledger();
    const executeTool = vi.fn(async () => "should not run");
    const adapter = createAgentExecutionAdapter({
      runId: "run-unknown",
      signal: new AbortController().signal,
      environment,
      ledger: actions,
      getPolicyState: () => activePlan,
      executeTool,
    });

    const result = await adapter.execute("run_shell", {});

    expect(result).toContain("not granted");
    expect(executeTool).not.toHaveBeenCalled();
    expect(actions.claim).not.toHaveBeenCalled();
  });

  it("enforces plan policy before dispatch and before creating an idempotency claim", async () => {
    const actions = ledger();
    const executeTool = vi.fn(async () => "read");
    const adapter = createAgentExecutionAdapter({
      runId: "run-no-plan",
      signal: new AbortController().signal,
      environment,
      ledger: actions,
      getPolicyState: () => ({ planAccepted: false, hasRunningPlanStep: false, computerAssessmentPending: false }),
      executeTool,
    });

    const result = await adapter.execute("read_file", { path: "README.md" });

    expect(result).toContain("call plan");
    expect(executeTool).not.toHaveBeenCalled();
    expect(actions.claim).not.toHaveBeenCalled();
  });

  it("blocks tools while computer verification is pending but allows a fresh inspection", async () => {
    const actions = ledger();
    const executeTool = vi.fn(async (name: string) => name);
    const adapter = createAgentExecutionAdapter({
      runId: "run-computer",
      signal: new AbortController().signal,
      environment,
      ledger: actions,
      getPolicyState: () => ({ ...activePlan, computerAssessmentPending: true }),
      executeTool,
    });

    const blocked = await adapter.execute("read_file", { path: "README.md" });
    const inspected = await adapter.execute("computer_inspect", { windowId: "" });

    expect(blocked).toContain("awaiting verification");
    expect(inspected).toBe("computer_inspect");
    expect(executeTool).toHaveBeenCalledTimes(1);
  });

  it("preserves the durable idempotency boundary for side-effecting handlers", async () => {
    const actions = ledger();
    const executeTool = vi.fn(async () => "saved");
    const adapter = createAgentExecutionAdapter({
      runId: "run-write",
      signal: new AbortController().signal,
      environment,
      ledger: actions,
      getPolicyState: () => activePlan,
      executeTool,
    });

    expect(await adapter.execute("write_file", { path: "notes/a.md", content: "hello" })).toBe("saved");
    expect(await adapter.execute("write_file", { path: "notes/a.md", content: "hello" })).toBe("saved");

    expect(executeTool).toHaveBeenCalledTimes(1);
    expect(actions.claim).toHaveBeenCalledTimes(1);
    expect([...actions.records.values()][0]?.status).toBe("completed");
  });

  it("checks abort before dispatch", async () => {
    const actions = ledger();
    const controller = new AbortController();
    controller.abort();
    const executeTool = vi.fn(async () => "should not run");
    const adapter = createAgentExecutionAdapter({
      runId: "run-abort",
      signal: controller.signal,
      environment,
      ledger: actions,
      getPolicyState: () => activePlan,
      executeTool,
    });

    await expect(adapter.execute("read_file", { path: "README.md" })).rejects.toMatchObject({ name: "AbortError" });
    expect(executeTool).not.toHaveBeenCalled();
  });
});
