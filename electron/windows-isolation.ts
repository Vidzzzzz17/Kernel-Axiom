import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { createHash } from "node:crypto";

const MAX_STAGE_BYTES = 1024 * 1024 * 1024;
const MAX_STAGE_ENTRIES = 100_000;

async function hashFile(file: string) {
  const hash = createHash("sha256");
  const handle = await fs.open(file, "r");
  try {
    const stream = handle.createReadStream();
    for await (const chunk of stream) hash.update(chunk as Buffer);
  } finally {
    await handle.close().catch(() => undefined);
  }
  return hash.digest("hex");
}

async function assertRegularTreeEntry(file: string) {
  const info = await fs.lstat(file);
  if (info.isSymbolicLink() || (info.mode & 0o170000) === 0o120000) throw new Error("Workspace staging refuses symbolic links and reparse points.");
  if (!info.isDirectory() && !info.isFile()) throw new Error("Workspace staging refuses special filesystem entries.");
  return info;
}

export type WorkspaceStage = {
  root: string;
  environment: Record<string, string>;
  syncBack(): Promise<{ written: number; conflicts: number }>;
  dispose(): Promise<void>;
};

/** Copy a workspace into a disposable tree; only regular files are admitted. */
export async function stageWorkspace(sourceRoot: string): Promise<WorkspaceStage> {
  const root = await fs.realpath(sourceRoot);
  const stageParent = await fs.mkdtemp(path.join(os.tmpdir(), "kernel-appcontainer-"));
  const stageRoot = path.join(stageParent, "workspace");
  await fs.mkdir(stageRoot, { recursive: true });
  const baseline = new Map<string, string>();
  let totalBytes = 0;
  let entries = 0;

  const copyTree = async (source: string, destination: string, relative: string): Promise<void> => {
    const info = await assertRegularTreeEntry(source);
    if (relative && ++entries > MAX_STAGE_ENTRIES) throw new Error("Workspace is too large to stage safely.");
    if (info.isDirectory()) {
      await fs.mkdir(destination, { recursive: true });
      const children = await fs.readdir(source);
      for (const name of children) {
        const rel = relative ? path.join(relative, name) : name;
        await copyTree(path.join(source, name), path.join(destination, name), rel);
      }
      return;
    }
    totalBytes += info.size;
    if (totalBytes > MAX_STAGE_BYTES) throw new Error("Workspace exceeds the 1 GiB isolated-execution staging limit.");
    await fs.mkdir(path.dirname(destination), { recursive: true });
    await fs.copyFile(source, destination);
    baseline.set(relative, await hashFile(source));
  };

  try {
    const children = await fs.readdir(root);
    if (children.some((name) => name.toLowerCase() === ".kernel-isolation")) throw new Error("The workspace contains a reserved .kernel-isolation directory.");
    for (const name of children) await copyTree(path.join(root, name), path.join(stageRoot, name), name);
  } catch (error) {
    await fs.rm(stageParent, { recursive: true, force: true });
    throw error;
  }

  const isolationRoot = path.join(stageRoot, ".kernel-isolation");
  const tempRoot = path.join(isolationRoot, "Temp");
  const userRoot = path.join(isolationRoot, "User");
  const roaming = path.join(userRoot, "AppData", "Roaming");
  const local = path.join(userRoot, "AppData", "Local");
  await fs.mkdir(tempRoot, { recursive: true });
  await fs.mkdir(roaming, { recursive: true });
  await fs.mkdir(local, { recursive: true });
  const drive = path.parse(stageRoot).root;
  const environment = { TEMP: tempRoot, TMP: tempRoot, USERPROFILE: userRoot, APPDATA: roaming, LOCALAPPDATA: local, HOMEDRIVE: drive, HOMEPATH: userRoot.slice(drive.length) };

  const syncBack = async () => {
    let written = 0, conflicts = 0, outputBytes = 0, outputEntries = 0;
    const walk = async (directory: string, relative = ""): Promise<void> => {
      for (const name of await fs.readdir(directory)) {
        if (!relative && name.toLowerCase() === ".kernel-isolation") continue;
        const rel = relative ? path.join(relative, name) : name;
        const staged = path.join(directory, name);
        const info = await assertRegularTreeEntry(staged);
        if (info.isDirectory()) { await walk(staged, rel); continue; }
        outputEntries++;
        outputBytes += info.size;
        if (outputEntries > MAX_STAGE_ENTRIES || outputBytes > MAX_STAGE_BYTES) throw new Error("Isolated output exceeds workspace sync limits.");

        const original = path.join(root, rel);
        const stagedHash = await hashFile(staged);
        if (baseline.get(rel) === stagedHash) continue;

        let originalInfo;
        try { originalInfo = await fs.lstat(original); }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
        if (originalInfo && (originalInfo.isSymbolicLink() || !originalInfo.isFile())) { conflicts++; continue; }
        if (baseline.has(rel)) {
          if (!originalInfo || await hashFile(original) !== baseline.get(rel)) { conflicts++; continue; }
        } else if (originalInfo) { conflicts++; continue; }

        let ancestor = path.dirname(original);
        while (ancestor !== root && ancestor.startsWith(root + path.sep)) {
          try {
            const ancestorInfo = await fs.lstat(ancestor);
            if (ancestorInfo.isSymbolicLink() || !ancestorInfo.isDirectory()) throw new Error("Workspace sync-back encountered an unsafe destination path.");
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
          }
          ancestor = path.dirname(ancestor);
        }
        await fs.mkdir(path.dirname(original), { recursive: true });
        const temporary = original + "." + path.basename(stageParent) + ".axiom-tmp";
        await fs.copyFile(staged, temporary);
        await fs.rename(temporary, original);
        written++;
      }
    };
    await walk(stageRoot);
    return { written, conflicts };
  };

  return {
    root: stageRoot,
    environment,
    syncBack,
    dispose: () => fs.rm(stageParent, { recursive: true, force: true }),
  };
}
