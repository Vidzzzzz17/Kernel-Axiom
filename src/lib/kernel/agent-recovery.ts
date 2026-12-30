import type { AgentActionRecord, AgentTraceRecord, Step } from "./types";

export interface InterruptedAgentRun {
  runId: string;
  reason: "interrupted" | "stopped" | "failed";
  startedAt: number;
  lastActivityAt: number;
  steps: Step[];
  uncertainActions: Array<{ toolName: string; status: "pending" | "uncertain" }>;
}

export function findInterruptedAgentRuns(
  traces: AgentTraceRecord[],
  actions: AgentActionRecord[],
): InterruptedAgentRun[] {
  const runIds = [...new Set(traces.filter((row) => row.kind === "run").map((row) => row.runId))];
  const interrupted: InterruptedAgentRun[] = [];

  for (const runId of runIds) {
    const runEvents = traces
      .filter((row) => row.runId === runId && row.kind === "run" && row.status)
      .sort((a, b) => a.createdAt - b.createdAt);
    const latestRun = runEvents[runEvents.length - 1];
    if (!latestRun || (latestRun.status !== "started" && latestRun.status !== "cancelled" && latestRun.status !== "failed")) continue;
    const latestStart = [...runEvents].reverse().find((row) => row.status === "started" && row.createdAt <= latestRun.createdAt);
    if (!latestStart) continue;

    const currentEvents = traces
      .filter((row) => row.runId === runId && row.createdAt >= latestStart.createdAt && (latestRun.status === "started" || row.createdAt <= latestRun.createdAt))
      .sort((a, b) => a.createdAt - b.createdAt);
    const latestSteps = new Map<string, Step>();
    for (const row of currentEvents) {
      if (row.kind === "step" && row.step) latestSteps.set(row.step.id, row.step);
    }
    const unresolved = actions
      .filter((row) => row.runId === runId && (row.status === "pending" || row.status === "uncertain"))
      .map((row) => ({ toolName: row.toolName, status: row.status as "pending" | "uncertain" }));
    interrupted.push({
      runId,
      reason: latestRun.status === "cancelled" ? "stopped" : latestRun.status === "failed" ? "failed" : "interrupted",
      startedAt: latestStart.createdAt,
      lastActivityAt: Math.max(latestRun.createdAt, ...currentEvents.map((row) => row.createdAt)),
      steps: [...latestSteps.values()],
      uncertainActions: unresolved,
    });
  }
  return interrupted.sort((a, b) => b.startedAt - a.startedAt);
}
