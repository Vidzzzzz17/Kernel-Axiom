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

const ISOLATION_REQUIRED = "Code and shell execution are disabled until the Windows AppContainer runner is implemented and validated. File operations remain available.";

/**
 * Code execution must fail closed. A workspace path check is not a process
 * sandbox: Node/Python inherit the desktop user's privileges unless launched
 * with an OS-enforced restricted token and resource limits.
 */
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
  run: async (_code: string, _lang: string): Promise<RunResult> => {
    throw new Error(ISOLATION_REQUIRED);
  },
  cmd: async (_command: string): Promise<RunResult> => {
    throw new Error(ISOLATION_REQUIRED);
  },
});
