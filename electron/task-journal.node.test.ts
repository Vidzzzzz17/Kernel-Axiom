import assert from "node:assert/strict";
import { after, test } from "node:test";
import { mkdtemp, rm, stat } from "node:fs/promises";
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

test("persists a bounded dependency-aware task plan", async () => {
  const directory = await tempDirectory();
  await appendTaskEvent(directory, {
    taskId: "planned",
    kind: "plan-created",
    tasks: [
      { id: "research", title: "Research", dependsOn: [] },
      { id: "write", title: "Write summary", dependsOn: ["research"] },
    ],
    orderedIds: ["research", "write"],
  });
  const events = await readTaskEvents(directory, "planned");
  assert.equal(events.length, 1);
  assert.equal(events[0]?.kind, "plan-created");
  if (events[0]?.kind === "plan-created") {
    assert.deepEqual(events[0].orderedIds, ["research", "write"]);
    assert.equal(events[0].tasks[1]?.dependsOn[0], "research");
  }
  await assert.rejects(appendTaskEvent(directory, {
    taskId: "bad-plan",
    kind: "plan-created",
    tasks: [{ id: "bad", title: "Bad", dependsOn: [] }],
    orderedIds: ["other"],
  }));
});
test("persists subtask scheduler transitions without storing task content", async () => {
  const directory = await tempDirectory();
  await appendTaskEvent(directory, { taskId: "scheduled", kind: "subtask-state", subtaskId: "research", title: "Research sources", status: "running" });
  await appendTaskEvent(directory, { taskId: "scheduled", kind: "subtask-state", subtaskId: "research", title: "Research sources", status: "completed" });
  await appendTaskEvent(directory, { taskId: "scheduled", kind: "subtask-state", subtaskId: "write", title: "Write summary", status: "blocked", error: "Blocked by failed prerequisite research." });
  const events = await readTaskEvents(directory, "scheduled");
  assert.deepEqual(events.map((event) => event.kind === "subtask-state" ? [event.subtaskId, event.status] : []), [["research", "running"], ["research", "completed"], ["write", "blocked"]]);
  await assert.rejects(appendTaskEvent(directory, { taskId: "scheduled", kind: "subtask-state", subtaskId: "../bad", title: "Invalid", status: "running" }));
});

test("rejects invalid identifiers and unsupported event types", async () => {
  const directory = await tempDirectory();
  await assert.rejects(appendTaskEvent(directory, { taskId: "../secrets", kind: "task-started" }));
  await assert.rejects(appendTaskEvent(directory, { taskId: "task_1", kind: "raw-prompt", prompt: "private" }));
  await assert.rejects(readTaskEvents(directory, "../secrets"));
});

test("serializes concurrent appends without losing events", async () => {
  const directory = await tempDirectory();
  await Promise.all(Array.from({ length: 200 }, (_, index) =>
    appendTaskEvent(directory, { taskId: "parallel", kind: "step", stepId: String(index), title: "Concurrent write", status: "done" }),
  ));
  const events = await readTaskEvents(directory, "parallel", 200);
  assert.equal(events.length, 200);
  assert.equal(new Set(events.map((event) => event.kind === "step" ? event.stepId : "")).size, 200);
});

test("rotates the journal at its size limit and keeps recent complete events", async () => {
  const directory = await tempDirectory();
  const title = "x".repeat(240);
  for (let index = 0; index < 16_000; index++) {
    await appendTaskEvent(directory, {
      taskId: "rotating",
      kind: "step",
      stepId: String(index),
      title,
      status: "completed",
      at: index,
    });
  }

  const journal = await stat(path.join(directory, "events.jsonl"));
  assert.ok(journal.size <= 5 * 1024 * 1024);
  const events = await readTaskEvents(directory, "rotating", 1_000);
  assert.ok(events.length > 0);
  const lastEvent = events[events.length - 1];
  assert.equal(lastEvent?.kind === "step" ? lastEvent.stepId : undefined, "15999");
  assert.equal(events.some((event) => event.kind === "step" && event.stepId === "0"), false);
});

test("returns an empty list when no journal exists", async () => {
  const directory = await tempDirectory();
  assert.deepEqual(await readTaskEvents(directory, "task_1"), []);
});
