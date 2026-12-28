import { describe, expect, it } from "vitest";
import { findInterruptedAgentRuns } from "./agent-recovery";
import type { AgentActionRecord, AgentTraceRecord } from "./types";

const run = (status: NonNullable<AgentTraceRecord["status"]>, createdAt: number): AgentTraceRecord => ({
  id: String(createdAt), runId: "run-1", taskId: "task-1", createdAt, kind: "run", status,
});

describe("interrupted agent run recovery", () => {
  it("surfaces a run whose latest lifecycle event is started", () => {
    const traces: AgentTraceRecord[] = [
      run("started", 10),
      { id: "step", runId: "run-1", taskId: "task-1", createdAt: 20, kind: "step", step: { id: "s1", title: "Inspect", status: "running" } },
    ];
    const result = findInterruptedAgentRuns(traces, []);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ runId: "run-1", startedAt: 10, steps: [{ id: "s1", status: "running" }] });
  });

  it("uses the newest recorded state for each step regardless of database result order", () => {
    const traces: AgentTraceRecord[] = [
      { id: "done", runId: "run-1", taskId: "task-1", createdAt: 30, kind: "step", step: { id: "s1", title: "Inspect", status: "done" } },
      run("started", 10),
      { id: "running", runId: "run-1", taskId: "task-1", createdAt: 20, kind: "step", step: { id: "s1", title: "Inspect", status: "running" } },
    ];
    expect(findInterruptedAgentRuns(traces, [])[0]?.steps[0]?.status).toBe("done");
  });

  it("does not surface completed runs but allows explicit recovery of stopped runs", () => {
    expect(findInterruptedAgentRuns([run("started", 10), run("completed", 20)], [])).toHaveLength(0);
    const stopped = findInterruptedAgentRuns([
      run("cancelled", 30),
      { id: "progress", runId: "run-1", taskId: "task-1", createdAt: 20, kind: "step", step: { id: "s1", title: "Write", status: "running" } },
      run("started", 10),
    ], [])[0];
    expect(stopped).toMatchObject({ reason: "stopped", startedAt: 10, steps: [{ id: "s1", status: "running" }] });
    const failed = findInterruptedAgentRuns([run("started", 10), run("failed", 30)], [])[0];
    expect(failed).toMatchObject({ reason: "failed", startedAt: 10 });
  });

  it("returns unresolved action states without suggesting automatic replay", () => {
    const actions: AgentActionRecord[] = [
      { id: "a", runId: "run-1", toolName: "write_file", status: "pending", createdAt: 15 },
      { id: "b", runId: "run-1", toolName: "computer_click", status: "uncertain", createdAt: 16 },
      { id: "c", runId: "run-1", toolName: "read_file", status: "completed", createdAt: 17 },
    ];
    const result = findInterruptedAgentRuns([run("started", 10)], actions);
    expect(result[0]?.uncertainActions).toEqual([
      { toolName: "write_file", status: "pending" },
      { toolName: "computer_click", status: "uncertain" },
    ]);
  });

  it("uses the latest lifecycle event when a run identity is resumed", () => {
    const result = findInterruptedAgentRuns([run("started", 10), run("completed", 20), run("started", 30)], []);
    expect(result).toHaveLength(1);
    expect(result[0]?.startedAt).toBe(30);
  });
});
