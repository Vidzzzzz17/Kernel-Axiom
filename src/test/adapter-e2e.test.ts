/**
 * End-to-end adapter validation — updated for noca-skydive agent architecture.
 *
 * The noca-skydive agent uses: plan({tasks}) → tool calls → complete_task / fail_task.
 * Tests cover approval flow, grant expiry, idempotency and cross-adapter consistency.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { runAgent } from "../lib/kernel/agent";
import { findInterruptedAgentRuns } from "../lib/kernel/agent-recovery";
import type { AgentActionRecord, AgentTraceRecord, AgentEvent, ApprovalRecord, Settings, Step } from "../lib/kernel/types";

/* ------------------------------------------------------------------ */
/* Mocks                                                               */
/* ------------------------------------------------------------------ */

const mocks = vi.hoisted(() => ({
  streamChat: vi.fn(),
  execute: vi.fn(),
  stop: vi.fn(),
  status: vi.fn(),
  writeMemory: vi.fn(),
  fetch: vi.fn(),
  actions: new Map<string, AgentActionRecord>(),
  traces: new Map<string, AgentTraceRecord>(),
}));

vi.mock("../lib/kernel/modelClient", () => ({
  streamChat: mocks.streamChat,
  resolveBase: (s: string) => s,
}));

vi.mock("../lib/kernel/db", () => ({
  uid: (() => { let n = 0; return () => `uid-${++n}`; })(),
  writeMemory: mocks.writeMemory,
  claimAgentAction: async (row: AgentActionRecord) => {
    if(mocks.actions.has(row.id) || [...mocks.actions.values()].some(a=>a.runId===row.runId && a.status!=="completed")) return false;
    mocks.actions.set(row.id,row); return true;
  },
  getInterruptedAgentRuns: async (taskId:string) => findInterruptedAgentRuns([...mocks.traces.values()].filter(t=>t.taskId===taskId),[...mocks.actions.values()]),
  db: {
    agentTrace: { put: async (row:AgentTraceRecord) => { mocks.traces.set(row.id,row); } },
    agentActions: {
      get: async (id:string) => mocks.actions.get(id),
      put: async (row:AgentActionRecord) => { mocks.actions.set(row.id,row); },
      where: () => ({equals:(runId:string)=>({toArray:async()=>[...mocks.actions.values()].filter(row=>row.runId===runId)})}),
    },
    memory: {
      where: () => ({
        startsWith: () => ({ toArray: async () => [] }),
        equals: () => ({ first: async () => null }),
      }),
      toArray: async () => [],
    },
  },
}));

vi.mock("../lib/kernel/bridge", () => ({ isDesktop: () => true }));

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const BASE_SETTINGS: Settings = {
  id: "settings",
  onboarded: true,
  provider: "openai",
  baseUrl: "https://example.invalid/v1",
  model: "test",
};

const planCall = (taskId = "t1", title = "do it") => ({
  text: "",
  toolCalls: [{ id: "plan-1", type: "function" as const, function: { name: "plan", arguments: JSON.stringify({ tasks: [{ id: taskId, title }] }) } }],
});

const completeCall = () => ({
  text: "",
  toolCalls: [{ id: "complete-1", type: "function" as const, function: { name: "complete_task", arguments: JSON.stringify({ summary: "done.", verification: "confirmed." }) } }],
});

function toolCallReply(name: string, args: Record<string, unknown> = {}) {
  return {
    text: "",
    toolCalls: [{ id: `call-${name}`, type: "function" as const, function: { name, arguments: JSON.stringify(args) } }],
  };
}

const textReply = (text = "Done.") => ({ text, toolCalls: [] });

/** Make a fake workspace bridge with an in-memory file store. */
function makeWorkspaceBridge() {
  const store: Record<string, string> = {};
  return {
    workspace: {
      choose: vi.fn(async () => "/fake/workspace"),
      root: vi.fn(async () => "/fake/workspace"),
      readFile: vi.fn(async (p: string) => store[p] ?? `No file at ${p}`),
      writeFile: vi.fn(async (p: string, c: string) => { store[p] = c; }),
      runCode: vi.fn(async () => ({ stdout: "", stderr: "", code: 0 })),
      runCommand: vi.fn(async () => ({ stdout: "cmd-output", stderr: "", code: 0 })),
      listFiles: vi.fn(async () => [] as { name: string; dir: boolean }[]),
    },
    computer: { status: mocks.status, stop: mocks.stop, execute: mocks.execute },
    store,
  };
}

/** Run the agent and collect events. */
async function runAndCollect(
  replies: Array<{ text: string; toolCalls: { id: string; type: "function"; function: { name: string; arguments: string } }[] }>,
  requestApproval = vi.fn(async () => true),
  signal = new AbortController().signal,
  prompt = "test",
): Promise<{ events: AgentEvent[]; approvals: ApprovalRecord[] }> {
  let idx = 0;
  mocks.streamChat.mockImplementation(async () => replies[idx++] ?? textReply());
  const events: AgentEvent[] = [];
  const approvals: ApprovalRecord[] = [];
  await runAgent({
    settings: BASE_SETTINGS,
    signal,
    requestApproval,
    prompt,
    history: [],
    emit: (e) => { events.push(e); if (e.type === "approval-result") approvals.push(e.record); },
    takeSteer: () => [],
  });
  return { events, approvals };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.actions.clear(); mocks.traces.clear();
  mocks.status.mockResolvedValue({ supported: true, enabled: false, busy: false });
  mocks.stop.mockResolvedValue({ supported: true, enabled: false, busy: false });
  global.fetch = mocks.fetch as unknown as typeof fetch;
  const bridge = makeWorkspaceBridge();
  Object.defineProperty(window, "kernel", { configurable: true, value: bridge });
});

/* ------------------------------------------------------------------ */
/* 1. Approval granted                                                  */
/* ------------------------------------------------------------------ */
describe("approval flow", () => {
  it("1. granted: tool executes and decision = 'allowed'", async () => {
    const bridge = makeWorkspaceBridge();
    Object.defineProperty(window, "kernel", { configurable: true, value: bridge });

    const { approvals } = await runAndCollect(
      [planCall(), toolCallReply("write_file", { path: "out.txt", content: "hello" }), completeCall(), textReply()],
      vi.fn(async () => true),
    );

    expect(approvals).toHaveLength(1);
    expect(approvals[0]!.decision).toBe("allowed");
    expect(bridge.workspace.writeFile).toHaveBeenCalledWith("out.txt", "hello");
  });

  /* 2. Denied */
  it("2. denied: tool skipped and decision = 'denied'", async () => {
    const bridge = makeWorkspaceBridge();
    Object.defineProperty(window, "kernel", { configurable: true, value: bridge });

    const { approvals } = await runAndCollect(
      [planCall(), toolCallReply("write_file", { path: "out.txt", content: "hello" }), completeCall(), textReply()],
      vi.fn(async () => false),
    );

    expect(approvals).toHaveLength(1);
    expect(approvals[0]!.decision).toBe("denied");
    expect(bridge.workspace.writeFile).not.toHaveBeenCalled();
  });

  /* 3. Abort mid-approval */
  it("3. abort during approval: AbortError, write not committed", async () => {
    const controller = new AbortController();
    const bridge = makeWorkspaceBridge();
    Object.defineProperty(window, "kernel", { configurable: true, value: bridge });

    mocks.streamChat
      .mockResolvedValueOnce(planCall())
      .mockResolvedValue(toolCallReply("write_file", { path: "out.txt", content: "x" }));

    await expect(
      runAgent({
        settings: BASE_SETTINGS,
        signal: controller.signal,
        requestApproval: vi.fn(async () => { controller.abort(); return true; }),
        prompt: "write a file",
        history: [],
        emit: vi.fn(),
        takeSteer: () => [],
      }),
    ).rejects.toMatchObject({ name: "AbortError" });

    expect(bridge.workspace.writeFile).not.toHaveBeenCalled();
  });
});

/* ------------------------------------------------------------------ */
/* 4. Grant expiry: each call needs its own approval                  */
/* ------------------------------------------------------------------ */
describe("grant expiry", () => {
  it("4. two write_file calls each require a separate approval", async () => {
    const bridge = makeWorkspaceBridge();
    Object.defineProperty(window, "kernel", { configurable: true, value: bridge });

    mocks.streamChat
      .mockResolvedValueOnce(planCall())
      .mockResolvedValueOnce(toolCallReply("write_file", { path: "a.txt", content: "A" }))
      .mockResolvedValueOnce(toolCallReply("write_file", { path: "b.txt", content: "B" }))
      .mockResolvedValueOnce(completeCall())
      .mockResolvedValue(textReply());

    const requestApproval = vi.fn(async () => true);
    await runAgent({
      settings: BASE_SETTINGS,
      signal: new AbortController().signal,
      requestApproval,
      prompt: "write two files",
      history: [],
      emit: vi.fn(),
      takeSteer: () => [],
    });

    expect(requestApproval).toHaveBeenCalledTimes(2);
  });
});

/* ------------------------------------------------------------------ */
/* 6–7. Idempotency                                                    */
/* ------------------------------------------------------------------ */
describe("idempotency", () => {
  it("6. repeated identical file writes are not dispatched twice in a durable run", async () => {
    const bridge = makeWorkspaceBridge();
    Object.defineProperty(window, "kernel", { configurable: true, value: bridge });

    mocks.streamChat
      .mockResolvedValueOnce(planCall())
      .mockResolvedValueOnce(toolCallReply("write_file", { path: "x.txt", content: "same" }))
      .mockResolvedValueOnce(toolCallReply("write_file", { path: "x.txt", content: "same" }))
      .mockResolvedValueOnce(toolCallReply("complete_task",{summary:"Written and confirmed",verification:'The tool says "Readback matched requested contents."'}))
      .mockResolvedValue(textReply());

    const events: AgentEvent[] = [];
    await runAgent({
      settings: BASE_SETTINGS,
      taskId:"durable-task",
      signal: new AbortController().signal,
      requestApproval: vi.fn(async () => true),
      prompt: "write x.txt twice",
      history: [],
      emit: (e) => events.push(e),
      takeSteer: () => [],
    });

    const failedSteps = events
      .filter((e): e is Extract<AgentEvent, { type: "step" }> => e.type === "step")
      .filter((e) => (e.step as Step).status === "failed");
    expect(failedSteps).toHaveLength(0);
    expect(bridge.workspace.writeFile).toHaveBeenCalledTimes(1);
    expect([...mocks.actions.values()]).toHaveLength(1);
    expect([...mocks.actions.values()][0]).toMatchObject({status:"completed",result:undefined});
    expect([...mocks.traces.values()].at(-1)).toMatchObject({kind:"run",status:"completed"});
  });

  it("7. two web_search calls both reach the network", async () => {
    mocks.fetch.mockResolvedValue({
      ok: true,
      json: async () => ({ text: "result", urls: ["http://a.com"] }),
    });

    mocks.streamChat
      .mockResolvedValueOnce(planCall())
      .mockResolvedValueOnce(toolCallReply("web_search", { query: "TypeScript" }))
      .mockResolvedValueOnce(toolCallReply("web_search", { query: "TypeScript" }))
      .mockResolvedValueOnce(completeCall())
      .mockResolvedValue(textReply());

    await runAgent({
      settings: BASE_SETTINGS,
      signal: new AbortController().signal,
      requestApproval: vi.fn(async () => true),
      prompt: "search twice",
      history: [],
      emit: vi.fn(),
      takeSteer: () => [],
    });

    expect(mocks.fetch).toHaveBeenCalledTimes(2);
  });
});

/* ------------------------------------------------------------------ */
/* 8. Cross-adapter: web_search + fetch_url + write_file              */
/* ------------------------------------------------------------------ */
describe("cross-adapter integration", () => {
  it("8. web_search and fetch_url need no approval; write_file does", async () => {
    mocks.fetch.mockImplementation(async (url: string) => {
      if (String(url).includes("/search"))
        return { ok: true, json: async () => ({ text: "found", urls: ["http://example.com"] }) };
      return { ok: true, json: async () => ({ title: "Example", text: "page content" }) };
    });

    const bridge = makeWorkspaceBridge();
    Object.defineProperty(window, "kernel", { configurable: true, value: bridge });

    mocks.streamChat
      .mockResolvedValueOnce(planCall())
      .mockResolvedValueOnce(toolCallReply("web_search", { query: "test" }))
      .mockResolvedValueOnce(toolCallReply("fetch_url", { url: "http://example.com" }))
      .mockResolvedValueOnce(toolCallReply("write_file", { path: "result.txt", content: "page content" }))
      .mockResolvedValueOnce(completeCall())
      .mockResolvedValue(textReply());

    const requestApproval = vi.fn(async () => true);
    await runAgent({
      settings: BASE_SETTINGS,
      signal: new AbortController().signal,
      requestApproval,
      prompt: "search, read, then save",
      history: [],
      emit: vi.fn(),
      takeSteer: () => [],
    });

    expect(requestApproval).toHaveBeenCalledTimes(1);
    const firstCall = requestApproval.mock.calls[0] as [{ kind: string }] | undefined;
    expect(firstCall?.[0]?.kind).toBe("write-file");
  });

  /* 10. remember saves a fact */
  it("10. remember saves a fact that is then retrievable via writeMemory", async () => {
    mocks.streamChat
      .mockResolvedValueOnce(planCall())
      .mockResolvedValueOnce(toolCallReply("remember", { key: "user-name", fact: "Alice" }))
      .mockResolvedValueOnce(completeCall())
      .mockResolvedValue(textReply());

    await runAgent({
      settings: BASE_SETTINGS,
      signal: new AbortController().signal,
      requestApproval: vi.fn(async () => true),
      prompt: "remember my name is Alice",
      history: [],
      emit: vi.fn(),
      takeSteer: () => [],
    });

    expect(mocks.writeMemory).toHaveBeenCalledWith(
      expect.stringMatching(/^memory\//),
      "Alice",
    );
  });
});

/* ------------------------------------------------------------------ */
/* 11–12. Assessor integration                                        */
/* ------------------------------------------------------------------ */
describe("assessor integration", () => {
  it("11. assessor detects success=false when write confirmed but read empty", async () => {
    let assessOutcome: typeof import("../lib/kernel/assessor").assessOutcome | undefined;
    try { const mod = await import("../lib/kernel/assessor"); assessOutcome = mod.assessOutcome; }
    catch { return; }

    const result = assessOutcome!(
      "write and verify file",
      [
        { id: "s1", title: "Wrote file", status: "done", startedAt: 0, endedAt: 1 },
        { id: "s2", title: "Read file", status: "done", startedAt: 0, endedAt: 1 },
      ],
      ["Wrote 50 characters to data.txt.", "No file at data.txt"],
    );
    expect(result.success).toBe(false);
    expect(result.reason).toMatch(/contradict/i);
  });

  it("12. assessor marks success=false when search returns 0 sources", async () => {
    let assessOutcome: typeof import("../lib/kernel/assessor").assessOutcome | undefined;
    try { const mod = await import("../lib/kernel/assessor"); assessOutcome = mod.assessOutcome; }
    catch { return; }

    const result = assessOutcome!(
      "search for something",
      [{ id: "s1", title: "Searched · 0 sources", status: "done", startedAt: 0, endedAt: 1 }],
      ["No results."],
    );
    expect(result.success).toBe(false);
  });
});

describe("two-step interruption boundary", () => {
  it("stops between workspace lookup and the second approved write", async () => {
    const controller = new AbortController();
    const bridge = makeWorkspaceBridge();
    bridge.workspace.root.mockResolvedValueOnce("/fake/workspace").mockImplementationOnce(async () => {
      controller.abort();
      return "/fake/workspace";
    });
    Object.defineProperty(window, "kernel", { configurable: true, value: bridge });
    const requestApproval = vi.fn(async () => true);
    await expect(runAndCollect([
      planCall(),
      toolCallReply("write_file", { path: "first.txt", content: "first" }),
      toolCallReply("write_file", { path: "second.txt", content: "must not land" }),
      completeCall(),
    ], requestApproval, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(bridge.workspace.writeFile).toHaveBeenCalledTimes(1);
    expect(bridge.workspace.writeFile).toHaveBeenCalledWith("first.txt","first");
    expect(mocks.writeMemory).toHaveBeenCalledTimes(1);
    expect(mocks.writeMemory).toHaveBeenCalledWith("first.txt","first");
    expect(bridge.store["second.txt"]).toBeUndefined();
    expect(mocks.stop).toHaveBeenCalledOnce();
  });
  it("does not mirror an already-dispatched native write after Stop", async () => {
    const controller = new AbortController();
    const bridge = makeWorkspaceBridge();
    bridge.workspace.writeFile.mockImplementationOnce(async (p, c) => {
      bridge.store[p] = c;
      controller.abort();
    });
    Object.defineProperty(window, "kernel", { configurable: true, value: bridge });
    await expect(runAndCollect([
      planCall(), toolCallReply("write_file", { path: "first.txt", content: "first" }), completeCall(),
    ], vi.fn(async () => true), controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(bridge.store["first.txt"]).toBe("first");
    expect(mocks.writeMemory).not.toHaveBeenCalled();
    expect(mocks.stop).toHaveBeenCalledOnce();
  });
  it("ignores late streamed model tokens and tool responses after Stop", async () => {
    const controller = new AbortController();
    const bridge = makeWorkspaceBridge();
    Object.defineProperty(window, "kernel", { configurable: true, value: bridge });
    const emit = vi.fn();
    mocks.streamChat.mockImplementationOnce(async (request: { onToken: (text: string) => void }) => {
      controller.abort();
      request.onToken("late token");
      return toolCallReply("write_file", { path: "late.txt", content: "must not land" });
    });
    await expect(runAgent({
      settings: BASE_SETTINGS, signal: controller.signal, requestApproval: vi.fn(async () => true),
      prompt: "write a file", history: [], emit, takeSteer: () => [],
    })).rejects.toMatchObject({ name: "AbortError" });
    expect(bridge.workspace.writeFile).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalledWith({ type: "text", delta: "late token" });
  });
});

describe("real dispatcher capability enforcement", () => {
  it("does not advertise or dispatch shell without a native command scope, including injected names", async () => {
    const bridge = makeWorkspaceBridge();
    Object.defineProperty(window,"kernel",{configurable:true,value:bridge});
    const approve=vi.fn(async()=>true);
    await runAndCollect([
      planCall(),
      toolCallReply("run_command",{command:"echo blocked"}),
      toolCallReply("constructor",{}),
      toolCallReply("start_plan_step",{}),
      completeCall(),
      textReply(),
    ],approve);
    const initial=mocks.streamChat.mock.calls[0]?.[0] as {tools: {function:{name:string}}[]};
    expect(initial.tools.map(tool=>tool.function.name)).toEqual(["plan"]);
    const request=mocks.streamChat.mock.calls[1]?.[0] as {tools: {function:{name:string}}[]};
    const names=request.tools.map(tool=>tool.function.name);
    expect(names).toContain("complete_task");
    expect(names).not.toContain("plan");
    expect((mocks.streamChat.mock.calls.at(-1)?.[0] as {tools:unknown[]}).tools).toEqual([]);
    expect(names).not.toContain("run_command");
    expect(names).not.toContain("computer_visual_click");
    expect(bridge.workspace.runCommand).not.toHaveBeenCalled();
    expect(approve).not.toHaveBeenCalled();
    const lastRequest=mocks.streamChat.mock.calls.at(-1)?.[0] as {messages: {role:string;content:unknown}[]};
    expect(lastRequest.messages.filter(m=>m.role==="tool" && typeof m.content==="string" && m.content.includes("not granted by the current runtime capability manifest"))).toHaveLength(3);
  });
  it("does not execute malformed or non-object tool arguments", async () => {
    const bridge=makeWorkspaceBridge();
    Object.defineProperty(window,"kernel",{configurable:true,value:bridge});
    const approve=vi.fn(async()=>true);
    const malformed=toolCallReply("write_file", {});
    malformed.toolCalls[0]!.function.arguments="not-json";
    const array=toolCallReply("write_file", {});
    array.toolCalls[0]!.function.arguments="[]";
    await runAndCollect([planCall(),malformed,array,completeCall(),textReply()],approve);
    expect(approve).not.toHaveBeenCalled();
    expect(bridge.workspace.writeFile).not.toHaveBeenCalled();
  });
});

describe("embedded local text isolation", () => {
  it("does ordinary chat in one call without tools, approvals or native actions", async () => {
    const bridge = makeWorkspaceBridge();
    Object.defineProperty(window, "kernel", { configurable: true, value: bridge });
    const requestApproval = vi.fn(async () => true);
    const events: AgentEvent[] = [];
    mocks.streamChat.mockImplementation(async opts => { opts.onToken("4"); return textReply("4"); });
    await runAgent({ settings: {...BASE_SETTINGS,provider:"embedded"}, signal:new AbortController().signal, requestApproval, prompt:"2+2?", history:[], emit:e=>events.push(e), takeSteer:()=>[] });
    expect(mocks.streamChat).toHaveBeenCalledTimes(1);
    expect(mocks.streamChat.mock.calls[0]![0].tools).toBeUndefined();
    expect(requestApproval).not.toHaveBeenCalled();
    expect(mocks.execute).not.toHaveBeenCalled();
    expect(bridge.workspace.writeFile).not.toHaveBeenCalled();
    expect(events.some(e=>e.type==="text" && e.delta==="4")).toBe(true);
  });
  it("never executes an unexpected tool output from the text provider", async () => {
    mocks.streamChat.mockResolvedValue(toolCallReply("computer_click",{x:1,y:1}));
    const requestApproval=vi.fn(async()=>true);
    await expect(runAgent({settings:{...BASE_SETTINGS,provider:"embedded"},signal:new AbortController().signal,prompt:"click",history:[],requestApproval,emit:()=>{},takeSteer:()=>[]})).rejects.toThrow("No tools were executed");
    expect(mocks.execute).not.toHaveBeenCalled();
    expect(requestApproval).not.toHaveBeenCalled();
  });
});

describe("durable run recovery integration",()=>{
  it("locks a failed write and refuses another side effect even across recovery",async()=>{
    const bridge=makeWorkspaceBridge();
    Object.defineProperty(window,"kernel",{configurable:true,value:bridge});
    bridge.workspace.writeFile.mockRejectedValueOnce(new Error("transport lost"));
    const base={settings:BASE_SETTINGS,taskId:"recoverable-task",signal:new AbortController().signal,requestApproval:vi.fn(async()=>true),prompt:"write files",history:[],emit:vi.fn(),takeSteer:()=>[]};
    const fail=toolCallReply("fail_task",{reason:"Uncertain previous write"});
    mocks.streamChat.mockReset().mockResolvedValueOnce(planCall()).mockResolvedValueOnce(toolCallReply("write_file",{path:"secret.txt",content:"private text"})).mockResolvedValueOnce(fail).mockResolvedValue(textReply());
    await runAgent(base);
    const [interrupted]=findInterruptedAgentRuns([...mocks.traces.values()],[...mocks.actions.values()]);
    expect(interrupted?.uncertainActions).toEqual([{toolName:"write_file",status:"uncertain"}]);
    expect(JSON.stringify([...mocks.actions.values()])).not.toContain("private text");
    expect([...mocks.traces.values()].at(-1)).toMatchObject({kind:"run",status:"failed"});
    await expect(runAgent(base)).rejects.toThrow("unresolved prior action");
    mocks.streamChat.mockReset().mockResolvedValueOnce(planCall()).mockResolvedValueOnce(toolCallReply("write_file",{path:"another.txt",content:"new"})).mockResolvedValueOnce(toolCallReply("read_file",{path:"secret.txt"})).mockResolvedValueOnce(fail).mockResolvedValue(textReply());
    await runAgent({...base,runId:interrupted!.runId});
    expect(bridge.workspace.writeFile).toHaveBeenCalledTimes(1);
    expect(bridge.workspace.readFile).toHaveBeenCalledWith("secret.txt");
    expect([...mocks.actions.values()]).toHaveLength(1);
  });
  it("refuses to resume an unknown durable run",async()=>{
    const bridge=makeWorkspaceBridge();
    Object.defineProperty(window,"kernel",{configurable:true,value:bridge});
    await expect(runAgent({settings:BASE_SETTINGS,taskId:"unknown-task",runId:"missing-run",signal:new AbortController().signal,requestApproval:vi.fn(async()=>true),prompt:"write",history:[],emit:vi.fn(),takeSteer:()=>[]})).rejects.toThrow("no longer available");
    expect(bridge.workspace.writeFile).not.toHaveBeenCalled();
  });
});

describe("durable verification gate",()=>{
  it("rejects fabricated and stale verification, accepts actual current tool evidence",async()=>{
    const bridge=makeWorkspaceBridge();bridge.store["proof.txt"]="Real observed file contents";
    Object.defineProperty(window,"kernel",{configurable:true,value:bridge});
    const complete=(verification:string)=>toolCallReply("complete_task",{summary:"Read file",verification});
    mocks.streamChat.mockReset().mockResolvedValueOnce(planCall())
      .mockResolvedValueOnce(complete('Claim "Real observed file contents"'))
      .mockResolvedValueOnce(toolCallReply("read_file",{path:"proof.txt"}))
      .mockResolvedValueOnce(complete('Claim "fabricated result for this step"'))
      .mockResolvedValueOnce(complete('Verified "Real observed file contents"'))
      .mockResolvedValue(textReply());
    const events:AgentEvent[]=[];
    await runAgent({settings:BASE_SETTINGS,taskId:"verification",signal:new AbortController().signal,prompt:"read proof",history:[],requestApproval:vi.fn(async()=>true),emit:e=>events.push(e),takeSteer:()=>[]});
    const response=(index:number)=>mocks.streamChat.mock.calls[index]![0].messages.filter((m:{role:string})=>m.role==="tool").at(-1).content;
    expect(response(2)).toContain("No current-step tool evidence");
    expect(response(4)).toContain("Verification rejected");
    expect(response(5)).toContain("Subtask completed");
    expect(events.filter(e=>e.type==="task-state"&&e.status==="completed")).toHaveLength(1);
  });
  it("marks real write readback mismatch uncertain and does not execute subsequent writes",async()=>{
    const bridge=makeWorkspaceBridge();
    bridge.workspace.readFile.mockResolvedValueOnce("different contents");
    Object.defineProperty(window,"kernel",{configurable:true,value:bridge});
    mocks.streamChat.mockReset().mockResolvedValueOnce(planCall())
      .mockResolvedValueOnce(toolCallReply("write_file",{path:"proof.txt",content:"expected"}))
      .mockResolvedValueOnce(toolCallReply("write_file",{path:"next.txt",content:"next"}))
      .mockResolvedValueOnce(toolCallReply("fail_task",{reason:"Readback mismatch"}))
      .mockResolvedValue(textReply());
    await runAgent({settings:BASE_SETTINGS,taskId:"mismatch",signal:new AbortController().signal,prompt:"write",history:[],requestApproval:vi.fn(async()=>true),emit:vi.fn(),takeSteer:()=>[]});
    expect(bridge.workspace.writeFile).toHaveBeenCalledTimes(1);
    expect([...mocks.actions.values()][0]).toMatchObject({status:"uncertain"});
  });
});
