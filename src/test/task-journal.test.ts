import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { appendTaskEvent, readTaskEvents } from "../../electron/task-journal";

const directories: string[] = [];
async function tempDirectory() {
  const directory = await mkdtemp(path.join(os.tmpdir(), "kernel-task-journal-"));
  directories.push(directory);
  return directory;
}
afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe("local task journal", () => {
  it("persists only validated task metadata and reads events by task", async () => {
    const directory = await tempDirectory();
    await appendTaskEvent(directory, { taskId: "task_1", kind: "task-started", at: 100 });
    await appendTaskEvent(directory, { taskId: "task_1", kind: "status", label: "Planning", state: "thinking", prompt: "private user content" });
    await appendTaskEvent(directory, { taskId: "task_2", kind: "task-finished" });

    const events = await readTaskEvents(directory, "task_1");
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({ taskId: "task_1", kind: "task-started", at: 100 });
    expect(events[1]).toMatchObject({ taskId: "task_1", kind: "status", label: "Planning", state: "thinking" });
    expect(JSON.stringify(events)).not.toContain("private user content");
  });

  it("rejects invalid identifiers and unsupported event types", async () => {
    const directory = await tempDirectory();
    await expect(appendTaskEvent(directory, { taskId: "../secrets", kind: "task-started" })).rejects.toThrow();
    await expect(appendTaskEvent(directory, { taskId: "task_1", kind: "raw-prompt", prompt: "private" })).rejects.toThrow();
    await expect(readTaskEvents(directory, "../secrets")).rejects.toThrow();
  });

  it("returns an empty list when no journal exists", async () => {
    const directory = await tempDirectory();
    await expect(readTaskEvents(directory, "task_1")).resolves.toEqual([]);
  });
});
