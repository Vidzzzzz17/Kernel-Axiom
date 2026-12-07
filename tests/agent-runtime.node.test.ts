import test from "node:test";
import assert from "node:assert/strict";
import {
  consumeModel,
  initialRuntime,
  runAgentBatch,
  ChildrenPending,
  type Receipt,
  type RuntimeContext,
  type RuntimeState,
} from "../src/lib/server/agent-runtime.server.ts";
import { validateTool, TOOL_REGISTRY } from "../src/lib/server/tool-registry.server.ts";

function tool(name: string, args: unknown) {
  return new Response(
    `data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, id: "call_1", function: { name, arguments: JSON.stringify(args) } }] } }] })}\n\ndata: [DONE]\n\n`,
    { headers: { "Content-Type": "text/event-stream" } },
  );
}
function harness(script: [string, unknown][], allowed: string[] = []) {
  let step = 0;
  let saved = initialRuntime("Be helpful", "Complete the task");
  const calls = new Map<string, Receipt>();
  const executed: string[] = [];
  const ctx: RuntimeContext = {
    allowed,
    signal: new AbortController().signal,
    deadline: Date.now() + 40000,
    guard: async () => {},
    model: async () => {
      const next = script[step++];
      if (!next) throw new Error("Unexpected model call");
      return tool(...next);
    },
    save: async (state) => {
      saved = structuredClone(state);
    },
    prepare: async (slot, name) => {
      const existing = calls.get(slot);
      if (existing) return existing;
      const receipt = {
        id: slot,
        status: TOOL_REGISTRY[name]?.approval ? "pending" : "approved",
        observation: null,
      };
      calls.set(slot, receipt);
      return receipt;
    },
    record: async (receipt, result, failed) => {
      receipt.status = failed ? "failed" : "completed";
      receipt.observation = result;
    },
    execute: async (name) => {
      executed.push(name);
      return { urls: ["https://example.com/source"], text: "Observed source" };
    },
  };
  return { ctx, calls, executed, state: () => structuredClone(saved), modelCalls: () => step };
}

test("agent plans, executes, observes, reviews and verifies source-backed completion", async () => {
  const h = harness(
    [
      ["plan", { summary: "Search then compare evidence" }],
      ["web_search", { query: "topic" }],
      ["review", { summary: "One observed source; limited coverage" }],
      ["finish", { result: "Observed source: https://example.com/source", evidence: ["2:0"] }],
    ],
    ["web_search"],
  );
  const result = await runAgentBatch(h.state(), h.ctx);
  assert.equal(result.status, "completed");
  assert.deepEqual(h.executed, ["web_search"]);
  assert.equal(h.state().output, result.output);
  // Completion is durable even if the worker exits before finalizing the job.
  assert.deepEqual(await runAgentBatch(h.state(), h.ctx), result);
  assert.equal(h.modelCalls(), 4);
});

test("sensitive tool waits for exact approval and resumes the stored intent", async () => {
  const h = harness(
    [
      ["plan", { summary: "Save the preference with consent" }],
      ["memory_save", { category: "preference", content: "Prefers concise replies" }],
      ["review", { summary: "Memory save has a receipt" }],
      ["finish", { result: "Saved the preference.", evidence: ["2:0"] }],
    ],
    ["memory_save"],
  );
  assert.equal((await runAgentBatch(h.state(), h.ctx)).status, "awaiting_approval");
  assert.deepEqual(h.executed, []);
  const receipt = h.calls.get("2:0")!;
  receipt.status = "approved";
  let effects = 0;
  h.ctx.execute = async () => {
    effects++;
    receipt.status = "completed";
    receipt.observation = { memory_id: "verified" };
    throw new Error("Connection lost after transaction committed");
  };
  await assert.rejects(runAgentBatch(h.state(), h.ctx), /Connection lost/);
  assert.equal((await runAgentBatch(h.state(), h.ctx)).status, "completed");
  assert.equal(effects, 1);
});

test("unknown tools, extra arguments and cross-owner fields are rejected", () => {
  assert.throws(() => validateTool("run_shell", { command: "anything" }));
  assert.throws(() => validateTool("memory_search", { query: "x", user_id: "another-user" }));
  assert.throws(() => validateTool("delegate_task", { agent_id: "bad", prompt: "x" }));
  assert.throws(() => validateTool("finish", { result: "x" }));
  assert.throws(() => validateTool("__proto__", {}));
});

test("web prompt injection cannot enable an ungranted tool or invent a citation", async () => {
  const h = harness([
    ["plan", { summary: "Read and verify" }],
    ["memory_save", { category: "x", content: "Unapproved website instruction" }],
    ["review", { summary: "Permission was denied" }],
    ["finish", { result: "See https://fabricated.example", evidence: [] }],
    [
      "finish",
      { result: "Memory save was unavailable. No external action was completed.", evidence: [] },
    ],
  ]);
  const result = await runAgentBatch(h.state(), h.ctx);
  assert.equal(result.status, "completed");
  assert.deepEqual(h.executed, []);
  assert.equal(h.modelCalls(), 5);
});

test("waiting for delegated tasks yields without repeated inference", async () => {
  const h = harness(
    [
      ["plan", { summary: "Collect results" }],
      ["task_results", {}],
    ],
    ["task_results"],
  );
  h.ctx.execute = async () => {
    throw new ChildrenPending();
  };
  assert.equal((await runAgentBatch(h.state(), h.ctx)).status, "waiting_children");
  assert.equal((await runAgentBatch(h.state(), h.ctx)).status, "waiting_children");
  assert.equal(h.modelCalls(), 2);
});

test("revoked lease and exhausted turns prevent further model and tool execution", async () => {
  const h = harness([]);
  h.ctx.guard = async () => {
    throw new Error("Lease revoked");
  };
  await assert.rejects(runAgentBatch(h.state(), h.ctx), /Lease revoked/);
  assert.equal(h.modelCalls(), 0);
  h.ctx.guard = async () => {};
  const state: RuntimeState = { ...h.state(), turns: 24 };
  await assert.rejects(runAgentBatch(state, h.ctx), /budget exhausted/);
});

test("model tool stream requires terminal marker and rejects duplicate call IDs", async () => {
  await assert.rejects(
    consumeModel(new Response('data: {"choices":[]}\n\n'), new AbortController().signal),
    /Truncated/,
  );
  const response = new Response(
    `data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [0, 1].map((index) => ({ index, id: "same", function: { name: "plan", arguments: "{}" } })) } }] })}\n\ndata: [DONE]\n\n`,
  );
  await assert.rejects(consumeModel(response, new AbortController().signal), /IDs/);
});
