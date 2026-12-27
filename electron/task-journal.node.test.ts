import assert from "node:assert/strict";
import { after, test } from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { appendTaskEvent, readTaskEvents } from "./task-journal.ts";

const directories: string[] = [];
async function tempDirectory() {
  const directory = await mkdtemp(path.join(os.tmpdir(), "kernel-task-journal-"));
  directories.push(directory);
  return directory;
}
after(async () => {
  await Promise.all(directories.map((directory) => rm(directory, { recursive: true, force: true })));
});

test("persists validated task metadata and reads events by task", async () => {
  const directory = await tempDirectory();
  await appendTaskEvent(directory, { taskId: "task_1", kind: "task-started", at: 100 });
  await appendTaskEvent(directory, { taskId: "task_1", kind: "status", label: "Planning", state: "thinking", prompt: "private user content" });
  await appendTaskEvent(directory, { taskId: "task_2", kind: "task-finished" });

  const events = await readTaskEvents(directory, "task_1");
  assert.equal(events.length, 2);
  assert.deepEqual(events[0], { taskId: "task_1", kind: "task-started", at: 100 });
  assert.deepEqual(events[1], { taskId: "task_1", kind: "status", label: "Planning", state: "thinking", at: events[1].at });
  assert.equal(JSON.stringify(events).includes("private user content"), false);
});

test("rejects invalid identifiers and unsupported event types", async () => {
  const directory = await tempDirectory();
  await assert.rejects(appendTaskEvent(directory, { taskId: "../secrets", kind: "task-started" }));
  await assert.rejects(appendTaskEvent(directory, { taskId: "task_1", kind: "raw-prompt", prompt: "private" }));
  await assert.rejects(readTaskEvents(directory, "../secrets"));
});

test("returns an empty list when no journal exists", async () => {
  const directory = await tempDirectory();
  assert.deepEqual(await readTaskEvents(directory, "task_1"), []);
});
