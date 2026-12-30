import { describe, expect, it, vi } from "vitest";
import { actionLedgerId, runActionOnce, type AgentActionLedger } from "./agent-idempotency";
import type { AgentActionRecord } from "./types";

function ledger() {
  const rows = new Map<string, AgentActionRecord>();
  const store: AgentActionLedger = {
    get: async (id) => rows.get(id),
    claim: async (row) => {
      const unresolved = [...rows.values()].some((item) => item.runId === row.runId && (item.status === "pending" || item.status === "uncertain"));
      if (unresolved || rows.has(row.id)) return false;
      rows.set(row.id, row);
      return true;
    },
    put: async (row) => { rows.set(row.id, row); },
    listForRun: async (runId) => [...rows.values()].filter((row) => row.runId === runId),
  };
  return { store, rows };
}

describe("agent side-effect idempotency", () => {
  it("caches completed side effects and does not execute duplicates", async () => {
    const { store } = ledger();
    const execute = vi.fn(async () => "written");
    expect(await runActionOnce(store, "run", "write_file", { path: "a", content: "x" }, execute)).toBe("written");
    expect(await runActionOnce(store, "run", "write_file", { content: "x", path: "a" }, execute)).toBe("written");
    expect(execute).toHaveBeenCalledOnce();
  });

  it("does not replay an action left pending by a crash", async () => {
    const { store, rows } = ledger();
    const execute = vi.fn(async () => "opened");
    const id = actionLedgerId("run", "open_url", { url: "https://example.com" });
    rows.set(id, {
      id, runId: "run", toolName: "open_url", status: "pending", createdAt: 1,
    });
    const result = await runActionOnce(store, "run", "open_url", { url: "https://example.com" }, execute);
    expect(result).toContain("not repeated");
    expect(execute).not.toHaveBeenCalled();
  });

  it("blocks other side effects while a prior action in the run is unresolved", async () => {
    const { store, rows } = ledger();
    const priorId = actionLedgerId("run", "write_file", { path: "a", content: "x" });
    rows.set(priorId, { id: priorId, runId: "run", toolName: "write_file", status: "uncertain", createdAt: 1 });
    const execute = vi.fn(async () => "copied");
    const result = await runActionOnce(store, "run", "copy_to_clipboard", { text: "different action" }, execute);
    expect(result).toContain("No further side effects");
    expect(execute).not.toHaveBeenCalled();
  });

  it("keeps read-only inspection available while side effects are locked", async () => {
    const { store, rows } = ledger();
    const id = actionLedgerId("run", "write_file", { path: "a", content: "x" });
    rows.set(id, { id, runId: "run", toolName: "write_file", status: "pending", createdAt: 1 });
    const inspect = vi.fn(async () => "current file state");
    expect(await runActionOnce(store, "run", "read_file", { path: "a" }, inspect)).toBe("current file state");
    expect(inspect).toHaveBeenCalledOnce();
  });

  it("atomically prevents concurrent duplicate side effects", async () => {
    const { store } = ledger();
    const execute = vi.fn(async () => "done");
    const results = await Promise.all([
      runActionOnce(store, "run", "write_file", { path: "same", content: "x" }, execute),
      runActionOnce(store, "run", "write_file", { content: "x", path: "same" }, execute),
    ]);
    expect(execute).toHaveBeenCalledOnce();
    expect(results).toEqual(["done", "done"]);
    expect(execute).toHaveBeenCalledOnce();
  });

  it("does not expose raw action arguments in ledger keys", () => {
    const id = actionLedgerId("run", "write_file", { path: "secret.txt", content: "private text" });
    expect(id).not.toContain("private text");
    expect(id).not.toContain("secret.txt");
  });

  it("does not ledger read-only tools", async () => {
    const { store, rows } = ledger();
    const execute = vi.fn(async () => "contents");
    expect(await runActionOnce(store, "run", "read_file", { path: "a" }, execute)).toBe("contents");
    expect(rows.size).toBe(0);
  });

  it("marks an action uncertain if execution throws", async () => {
    const { store, rows } = ledger();
    await expect(runActionOnce(store, "run", "write_file", { path: "a" }, async () => { throw new Error("interrupted"); })).rejects.toThrow("interrupted");
    expect([...rows.values()][0]?.status).toBe("uncertain");
  });

  it("serializes different concurrent side effects so an unresolved action blocks the next one", async () => {
    const { store } = ledger();
    let markStarted!: () => void;
    let failFirst!: (error: Error) => void;
    const started = new Promise<void>((resolve) => { markStarted = resolve; });
    const firstExecution = vi.fn(() => new Promise<string>((_resolve, reject) => {
      failFirst = reject;
      markStarted();
    }));
    const secondExecution = vi.fn(async () => "copied");
    const first = runActionOnce(store, "shared-run", "write_file", { path: "a", content: "x" }, firstExecution);
    await started;
    const second = runActionOnce(store, "shared-run", "copy_to_clipboard", { text: "y" }, secondExecution);
    failFirst(new Error("interrupted"));
    await expect(first).rejects.toThrow("interrupted");
    expect(await second).toContain("No further side effects");
    expect(firstExecution).toHaveBeenCalledOnce();
    expect(secondExecution).not.toHaveBeenCalled();
  });
});

it("guards command and visual input and doesn't store raw results when redaction is enabled",async()=>{
  const {store,rows}=ledger();
  const execute=vi.fn(async()=>"private command output");
  for(const name of ["run_command","computer_visual_click"]){
    expect(await runActionOnce(store,"run",name,{value:"a"},execute,{redactResult:true})).toBe("private command output");
    expect(await runActionOnce(store,"run",name,{value:"a"},execute,{redactResult:true})).toContain("not repeated");
  }
  expect(execute).toHaveBeenCalledTimes(2);
  expect(JSON.stringify([...rows.values()])).not.toContain("private command output");
});
