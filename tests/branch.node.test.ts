import test from "node:test";
import assert from "node:assert/strict";
import { selectBranch } from "../src/lib/kernel/conversation-branch.ts";
import type { ChatMessage } from "../src/lib/kernel/types.ts";
const messages: ChatMessage[] = [
  { id: "u1", taskId: "t", role: "user", content: "First", createdAt: 1 },
  { id: "a1", taskId: "t", role: "assistant", content: "Answer", createdAt: 2 },
  { id: "u2", taskId: "t", role: "user", content: "Second", createdAt: 3 },
  { id: "a2", taskId: "t", role: "assistant", content: "Interrupted", createdAt: 4 },
];
test("regeneration branches from original prompt and excludes failed/later replies", () => {
  const before = JSON.stringify(messages);
  assert.deepEqual(selectBranch(messages, "a2"), {
    history: messages.slice(0, 2),
    prompt: "Second",
  });
  assert.deepEqual(selectBranch(messages, "a1"), { history: [], prompt: "First" });
  assert.equal(JSON.stringify(messages), before);
});
test("editing keeps prior context and rejects missing messages", () => {
  assert.deepEqual(selectBranch(messages, "u2"), {
    history: messages.slice(0, 2),
    prompt: "Second",
  });
  assert.throws(() => selectBranch(messages, "gone"), /no longer/);
});
