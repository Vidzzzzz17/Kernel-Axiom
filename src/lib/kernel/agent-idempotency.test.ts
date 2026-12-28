import { describe, expect, it, vi } from "vitest";
import { actionLedgerId, runActionOnce, type AgentActionLedger } from "./agent-idempotency";
import type { AgentActionRecord } from "./types";

function ledger() {
  const rows = new Map<string, AgentActionRecord>();
  const store: AgentActionLedger = {
    get: async (id) => rows.get(id),
    put: async (row) => { rows.set(row.id, row); },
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
});
