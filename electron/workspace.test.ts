import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { resolveInWorkspace, runProcess, stopAllWorkspaceProcesses, stopWorkspaceTask, workspaceApi } from "./workspace";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "kernel-ws-"));
const outside = fs.mkdtempSync(path.join(os.tmpdir(), "kernel-out-"));
const ws = workspaceApi(() => root);
afterAll(() => { fs.rmSync(root, { recursive: true, force: true }); fs.rmSync(outside, { recursive: true, force: true }); });

describe("desktop safe folder", () => {
  it("writes, lists and reads files inside the folder", async () => {
    await ws.write("notes/a.txt", "hello");
    expect(await ws.read("notes/a.txt")).toBe("hello");
    expect(await ws.list("notes")).toEqual([{ name: "a.txt", dir: false }]);
  });
  it("refuses paths that climb out of the folder", async () => {
    await expect(ws.write("../escape.txt", "x")).rejects.toThrow(/outside/);
    expect(() => resolveInWorkspace(root, path.join(outside, "x"))).toThrow(/outside/);
  });
  it("refuses links that point outside the folder", async () => {
    fs.symlinkSync(outside, path.join(root, "link"), "junction");
    await expect(ws.write("link/x.txt", "x")).rejects.toThrow(/outside/);
    expect(fs.existsSync(path.join(outside, "x.txt"))).toBe(false);
  });
  it("refuses everything until a folder is chosen", () => {
    expect(() => resolveInWorkspace(null, "a")).toThrow(/Choose a workspace/);
  });
  it("runs JavaScript and shell commands inside the folder", async () => {
    const r = await ws.run("console.log(process.cwd())", "javascript");
    expect(fs.realpathSync.native(r.stdout.trim())).toBe(fs.realpathSync.native(root));
    const c = await ws.cmd("echo hi");
    expect(c.stdout.trim()).toBe("hi");
  });
  it("does not pass unrelated application secrets into child processes", async () => {
    const key = "KERNEL_TEST_PRIVATE_VALUE";
    const previous = process.env[key];
    process.env[key] = "must-not-leak";
    try {
      const result = await runProcess(process.execPath, ["-e", `process.stdout.write(process.env.${key} || "not-exposed")`], root, 5_000);
      expect(result.stdout).toBe("not-exposed");
    } finally {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    }
  });
  it("bounds captured stdout and stderr", async () => {
    const result = await runProcess(process.execPath, ["-e", 'process.stdout.write("o".repeat(50000)); process.stderr.write("e".repeat(30000))'], root, 5_000);
    expect(result.stdout).toHaveLength(20_000);
    expect(result.stderr).toHaveLength(8_000);
    expect(result.code).toBe(0);
  });
  it("terminates outstanding workspace processes when shutdown is requested", async () => {
    const pending = runProcess(process.execPath, ["-e", "setInterval(() => {}, 1000)"], root, 10_000);
    await new Promise((resolve) => setTimeout(resolve, 100));
    stopAllWorkspaceProcesses();
    const result = await pending;
    expect(result.code).not.toBe(0);
  });
  it("terminates processes when their task scope is revoked", async () => {
    const pending = runProcess(process.execPath, ["-e", "setInterval(() => {}, 1000)"], root, 10_000, {}, "task-scope-1");
    await new Promise((resolve) => setTimeout(resolve, 100));
    stopWorkspaceTask("task-scope-1");
    const result = await pending;
    expect(result.code).not.toBe(0);
  });
  it("terminates a process that exceeds its timeout", async () => {
    const result = await runProcess(process.execPath, ["-e", "setInterval(() => {}, 1000)"], root, 150);
    expect(result.code).toBe(-1);
    expect(result.stderr).toContain("timed out");
  });
});
