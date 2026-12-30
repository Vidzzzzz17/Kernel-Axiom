import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import { stageWorkspace } from "./windows-isolation";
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
    fs.rmSync(path.join(root, "link"), { recursive: true, force: true });
  });
  it("refuses everything until a folder is chosen", () => {
    expect(() => resolveInWorkspace(null, "a")).toThrow(/Choose a workspace/);
  });
  it("runs JavaScript and shell commands inside the folder", async () => {
    const r = await ws.run("console.log(process.cwd())", "javascript");
    expect(r.code, r.stderr).toBe(0);
    if (process.platform === "win32") expect(r.stdout.trim()).toContain("kernel-appcontainer-");
    else expect(fs.realpathSync.native(r.stdout.trim())).toBe(fs.realpathSync.native(root));
    const c = await ws.cmd("echo hi");
    expect(c.code, c.stderr).toBe(0);
    expect(c.stdout.trim()).toBe("hi");
  }, 30_000); // Two real AppContainer launches can exceed Vitest's 5s default on CI.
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
  it("stages workspace files and only syncs changes back after execution", async () => {
    await fs.promises.writeFile(path.join(root, "stage-source.txt"), "before");
    const stage = await stageWorkspace(root);
    try {
      expect(await fs.promises.readFile(path.join(stage.root, "stage-source.txt"), "utf8")).toBe("before");
      await fs.promises.writeFile(path.join(stage.root, "stage-source.txt"), "after");
      expect(await fs.promises.readFile(path.join(root, "stage-source.txt"), "utf8")).toBe("before");
      expect(await stage.syncBack()).toEqual({ written: 1, conflicts: 0 });
      expect(await fs.promises.readFile(path.join(root, "stage-source.txt"), "utf8")).toBe("after");
    } finally { await stage.dispose(); }
  });
  it("does not overwrite workspace files changed concurrently during isolated execution", async () => {
    await fs.promises.writeFile(path.join(root, "concurrent.txt"), "baseline");
    const stage = await stageWorkspace(root);
    try {
      await fs.promises.writeFile(path.join(stage.root, "concurrent.txt"), "isolated");
      await fs.promises.writeFile(path.join(root, "concurrent.txt"), "user-change");
      expect(await stage.syncBack()).toEqual({ written: 0, conflicts: 1 });
      expect(await fs.promises.readFile(path.join(root, "concurrent.txt"), "utf8")).toBe("user-change");
    } finally { await stage.dispose(); }
  });
  it("refuses to stage symbolic links", async () => {
    const linkRoot = fs.mkdtempSync(path.join(os.tmpdir(), "kernel-link-"));
    try {
      fs.symlinkSync(outside, path.join(linkRoot, "external"), "junction");
      await expect(stageWorkspace(linkRoot)).rejects.toThrow(/symbolic links/);
    } finally { fs.rmSync(linkRoot, { recursive: true, force: true }); }
  });
  if (process.platform === "win32") {
    it("preserves cmd.exe quoting and redirection in the isolated workspace", async () => {
      const result = await ws.cmd('echo hello>"shell output.txt"');
      expect(result.code, result.stderr).toBe(0);
      expect((await ws.read("shell output.txt")).trim()).toBe("hello");
    });
    it("discards isolated writes when the command fails", async () => {
      const result = await runProcess(process.execPath, ["-e", "require('node:fs').writeFileSync('failed-output.txt','partial'); process.exit(3)"], root, 15_000);
      expect(result.code).toBe(3);
      expect(result.stderr).toContain("discarded");
      expect(fs.existsSync(path.join(root, "failed-output.txt"))).toBe(false);
    });
    it("discards isolated writes on timeout", async () => {
      const result = await runProcess(process.execPath, ["-e", "require('node:fs').writeFileSync('timed-output.txt','partial'); console.log('staged'); setInterval(()=>{},1000)"], root, 2_000);
      expect(result.code).toBe(-1);
      expect(result.stderr).toContain("discarded");
      expect(fs.existsSync(path.join(root, "timed-output.txt"))).toBe(false);
    });
    it("runs Windows commands inside AppContainer and syncs permitted workspace writes", async () => {
      const code = "require('node:fs').writeFileSync('appcontainer-output.txt','isolated')";
      const result = await runProcess(process.execPath, ["-e", code], root, 15_000);
      expect(result.code).toBe(0);
      expect(await fs.promises.readFile(path.join(root, "appcontainer-output.txt"), "utf8")).toBe("isolated");
    });
    it("denies AppContainer reads outside the staged workspace", async () => {
      const secret = path.join(outside, "appcontainer-private.txt");
      await fs.promises.writeFile(secret, "must-not-be-readable");
      const code = "try { require('node:fs').readFileSync(" + JSON.stringify(secret) + ", 'utf8'); console.log('UNRESTRICTED'); } catch { console.log('BLOCKED'); }";
      const result = await runProcess(process.execPath, ["-e", code], root, 15_000);
      expect(result.code).toBe(0);
      expect(result.stdout).toContain("BLOCKED");
      expect(result.stdout).not.toContain("UNRESTRICTED");
    });
    it("denies loopback network access without AppContainer network capabilities", async () => {
      const server = net.createServer();
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("Unable to bind loopback test server.");
      try {
        const code = "const s=require('node:net').createConnection({host:'127.0.0.1',port:" + address.port + "});s.once('connect',()=>{console.log('CONNECTED');process.exit(0)});s.once('error',()=>{console.log('BLOCKED');process.exit(0)});setTimeout(()=>process.exit(2),3000);";
        const result = await runProcess(process.execPath, ["-e", code], root, 10_000);
        expect(result.code).toBe(0);
        expect(result.stdout).toContain("BLOCKED");
        expect(result.stdout).not.toContain("CONNECTED");
      } finally { await new Promise<void>((resolve) => server.close(() => resolve())); }
    });
  }

});
