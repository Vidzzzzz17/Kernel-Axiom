import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const norm = (p: string) => (process.platform === "win32" ? p.toLowerCase() : p);
const inside = (root: string, full: string) => {
  const r = norm(root), f = norm(full);
  return f === r || f.startsWith(r.endsWith(path.sep) ? r : r + path.sep);
};

/** Resolve a path and refuse anything outside the workspace, including via symlinks/junctions. */
export function resolveInWorkspace(root: string | null, rel: string) {
  if (!root) throw new Error("Choose a workspace folder first.");
  if (typeof rel !== "string") throw new Error("Invalid path.");
  const realRoot = fs.realpathSync.native(root);
  const full = path.resolve(realRoot, rel || ".");
  if (!inside(realRoot, full)) throw new Error("Path is outside the workspace.");
  // Walk up to the nearest existing ancestor and check its real location.
  let probe = full;
  while (!fs.existsSync(probe)) probe = path.dirname(probe);
  if (!inside(realRoot, fs.realpathSync.native(probe))) throw new Error("Path is outside the workspace.");
  return full;
}

export type RunResult = { stdout: string; stderr: string; code: number };

const OUTPUT_LIMITS = { stdout: 20_000, stderr: 8_000 };
const activeProcesses = new Set<ChildProcess>();
const taskProcesses = new Map<string, Set<ChildProcess>>();
const EXECUTION_ENV_KEYS = process.platform === "win32"
  ? ["PATH", "SystemRoot", "WINDIR", "TEMP", "TMP", "USERPROFILE", "HOMEDRIVE", "HOMEPATH", "APPDATA", "LOCALAPPDATA", "PROGRAMDATA", "PROGRAMFILES", "PROGRAMFILES(X86)", "SYSTEMDRIVE", "COMSPEC", "PATHEXT"]
  : ["PATH", "HOME", "TMPDIR", "LANG", "LC_ALL", "TERM"];

/** Pass only the OS variables needed to launch ordinary tools; never inherit app/provider secrets. */
function executionEnvironment(extra: Record<string, string>) {
  const env: Record<string, string> = {};
  for (const key of EXECUTION_ENV_KEYS) {
    const value = process.env[key];
    if (value !== undefined) env[key] = value;
  }
  return { ...env, ...extra };
}

function appendBounded(current: string, chunk: Buffer, limit: number) {
  const next = current + chunk.toString("utf8");
  return next.length > limit ? next.slice(-limit) : next;
}

function terminateProcessTree(pid: number, child: ReturnType<typeof spawn>) {
  if (process.platform === "win32") {
    const killer = spawn("taskkill", ["/pid", String(pid), "/t", "/f"], { windowsHide: true, stdio: "ignore" });
    killer.on("error", () => child.kill("SIGKILL"));
  } else {
    try { process.kill(-pid, "SIGKILL"); }
    catch { child.kill("SIGKILL"); }
  }
}

/**
 * Run an approved local process with bounded output, a hard timeout, and a reduced
 * environment. This is defense-in-depth, not an OS sandbox: child processes retain
 * the current user's filesystem permissions and can access resources outside cwd.
 */
export function runProcess(cmd: string, args: string[] | null, cwd: string, timeout: number, extraEnv: Record<string, string> = {}, taskToken?: string): Promise<RunResult> {
  return new Promise((resolve) => {
    const safeTimeout = Math.max(1, Math.min(300_000, Math.floor(timeout)));
    const options = {
      cwd,
      windowsHide: true,
      detached: process.platform !== "win32",
      env: executionEnvironment(extraEnv),
    };
    const p = args ? spawn(cmd, args, options) : spawn(cmd, { ...options, shell: true });
    activeProcesses.add(p);
    if (taskToken) {
      const owned = taskProcesses.get(taskToken) ?? new Set<ChildProcess>();
      owned.add(p);
      taskProcesses.set(taskToken, owned);
    }
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let settled = false;
    const timer = setTimeout(() => {
      timedOut = true;
      if (p.pid) terminateProcessTree(p.pid, p);
      else p.kill("SIGKILL");
    }, safeTimeout);
    timer.unref();

    const finish = (result: RunResult) => {
      if (settled) return;
      settled = true;
      activeProcesses.delete(p);
      if (taskToken) {
        const owned = taskProcesses.get(taskToken);
        owned?.delete(p);
        if (owned?.size === 0) taskProcesses.delete(taskToken);
      }
      clearTimeout(timer);
      resolve(result);
    };

    p.stdout?.on("data", (chunk: Buffer) => { stdout = appendBounded(stdout, chunk, OUTPUT_LIMITS.stdout); });
    p.stderr?.on("data", (chunk: Buffer) => { stderr = appendBounded(stderr, chunk, OUTPUT_LIMITS.stderr); });
    p.on("close", (code) => finish({
      stdout,
      stderr: timedOut ? (stderr + `\nProcess timed out after ${safeTimeout} ms.`).slice(-OUTPUT_LIMITS.stderr) : stderr,
      code: timedOut ? -1 : code ?? -1,
    }));
    p.on("error", (error) => finish({ stdout, stderr: String(error), code: -1 }));
  });
}

/** Stop all child processes belonging to one main-process task scope. */
export function stopWorkspaceTask(taskToken: string) {
  for (const child of taskProcesses.get(taskToken) ?? []) {
    if (child.pid) terminateProcessTree(child.pid, child);
    else child.kill("SIGKILL");
  }
}

/** Revoke every outstanding local process when the desktop app exits. */
export function stopAllWorkspaceProcesses() {
  for (const child of activeProcesses) {
    if (child.pid) terminateProcessTree(child.pid, child);
    else child.kill("SIGKILL");
  }
}

export const workspaceApi = (getRoot: () => string | null) => ({
  read: (rel: string) => fs.promises.readFile(resolveInWorkspace(getRoot(), rel), "utf8"),
  write: async (rel: string, content: string) => {
    const full = resolveInWorkspace(getRoot(), rel);
    if (full === resolveInWorkspace(getRoot(), ".")) throw new Error("Give a file name.");
    await fs.promises.mkdir(path.dirname(full), { recursive: true });
    await fs.promises.writeFile(full, String(content ?? ""), "utf8");
  },
  list: async (rel: string) => {
    const entries = await fs.promises.readdir(resolveInWorkspace(getRoot(), rel || "."), { withFileTypes: true });
    return entries.slice(0, 500).map((d) => ({ name: d.name, dir: d.isDirectory() }));
  },
  run: (code: string, lang: string, taskToken?: string) => {
    const py = /py/i.test(lang);
    const cmd = py ? (process.platform === "win32" ? "python" : "python3") : process.execPath;
    // JS runs on the app's own runtime, so Node does not need to be installed separately.
    return runProcess(cmd, [py ? "-c" : "-e", String(code)], resolveInWorkspace(getRoot(), "."), 60_000, py ? {} : { ELECTRON_RUN_AS_NODE: "1" }, taskToken);
  },
  cmd: (command: string, taskToken?: string) => runProcess(command, null, resolveInWorkspace(getRoot(), "."), 120_000, {}, taskToken),
});
