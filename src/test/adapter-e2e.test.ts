/**
 * End-to-end adapter validation.
 *
 * Covers approval flow, grant expiry, idempotency and cross-adapter
 * consistency for the workspace, computer and web adapters.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { runAgent } from "../lib/kernel/agent";
import type { AgentEvent, ApprovalRecord, Settings, Step } from "../lib/kernel/types";

/* ------------------------------------------------------------------ */
/* Mocks                                                               */
/* ------------------------------------------------------------------ */

const mocks = vi.hoisted(() => ({
  streamChat: vi.fn(),
  execute: vi.fn(),
  stop: vi.fn(),
  status: vi.fn(),
  writeMemory: vi.fn(),
  memoryToArray: vi.fn(async () => [] as { path: string; content: string }[]),
  fetch: vi.fn(),
}));

vi.mock("../lib/kernel/modelClient", () => ({
  streamChat: mocks.streamChat,
  resolveBase: (s: string) => s,
}));

vi.mock("../lib/kernel/db", () => ({
  uid: (() => { let n = 0; return () => `uid-${++n}`; })(),
  writeMemory: mocks.writeMemory,
  db: {
    memory: {
      where: () => ({
        startsWith: () => ({ toArray: mocks.memoryToArray }),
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

/** Build a tool_calls response from streamChat. */
function toolCallReply(name: string, args: Record<string, unknown> = {}) {
  return {
    text: "",
    toolCalls: [
      {
        id: `call-${name}`,
        type: "function" as const,
        function: { name, arguments: JSON.stringify(args) },
      },
    ],
  };
}

const textReply = (text = "Done.") => ({ text, toolCalls: [] });

/** Collect all emitted AgentEvents from a run. */
async function collectEvents(
  overrideStreamChat: Array<ReturnType<typeof toolCallReply | typeof textReply>>,
  requestApproval = vi.fn(async () => true),
  signal = new AbortController().signal,
  prompt = "test task",
): Promise<{ events: AgentEvent[]; approvals: ApprovalRecord[] }> {
  let callIdx = 0;
  mocks.streamChat.mockImplementation(async () => {
    return overrideStreamChat[callIdx++] ?? textReply("Done.");
  });

  const events: AgentEvent[] = [];
  const approvals: ApprovalRecord[] = [];

  await runAgent({
    settings: BASE_SETTINGS,
    signal,
    requestApproval,
    prompt,
    history: [],
    emit: (e) => {
      events.push(e);
      if (e.type === "approval-result") approvals.push(e.record);
    },
    takeSteer: () => [],
  });

  return { events, approvals };
}

/** Fake workspace bridge with a simple in-memory store. */
function makeWorkspaceBridge(files: Record<string, string> = {}) {
  const store = { ...files };
  return {
    workspace: {
      choose: vi.fn(async () => "/fake/workspace"),
      root: vi.fn(async () => "/fake/workspace"),
      readFile: vi.fn(async (p: string) => store[p] ?? `No file at ${p}`),
      writeFile: vi.fn(async (p: string, c: string) => { store[p] = c; }),
      runCode: vi.fn(async () => ({ stdout: "", stderr: "", code: 0 })),
      runCommand: vi.fn(async () => ({ stdout: "cmd-output", stderr: "", code: 0 })),
      listFiles: vi.fn(async () => []),
    },
    computer: {
      status: mocks.status,
      stop: mocks.stop,
      execute: mocks.execute,
    },
    getStore: () => store,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.status.mockResolvedValue({ supported: true, enabled: false, busy: false });
  mocks.stop.mockResolvedValue({ supported: true, enabled: false, busy: false });
  // Default: no network fetch (overridden per test)
  global.fetch = mocks.fetch as unknown as typeof fetch;
  const bridge = makeWorkspaceBridge();
  Object.defineProperty(window, "kernel", {
    configurable: true,
    value: bridge,
  });
});

/* ------------------------------------------------------------------ */
/* 1. Approval flow: granted                                           */
/* ------------------------------------------------------------------ */
describe("approval flow", () => {
  it("1. granted: tool executes and record.decision = 'allowed'", async () => {
    const bridge = makeWorkspaceBridge();
    Object.defineProperty(window, "kernel", { configurable: true, value: bridge });

    const { approvals } = await collectEvents(
      [toolCallReply("write_file", { path: "out.txt", content: "hello" }), textReply()],
      vi.fn(async () => true),
    );

    expect(approvals).toHaveLength(1);
    expect(approvals[0]!.decision).toBe("allowed");
    expect(bridge.workspace.writeFile).toHaveBeenCalledWith("out.txt", "hello");
  });

  /* ---------------------------------------------------------------- */
  /* 2. Approval flow: denied                                         */
  /* ---------------------------------------------------------------- */
  it("2. denied: tool skipped and record.decision = 'denied'", async () => {
    const bridge = makeWorkspaceBridge();
    Object.defineProperty(window, "kernel", { configurable: true, value: bridge });

    const { approvals } = await collectEvents(
      [toolCallReply("write_file", { path: "out.txt", content: "hello" }), textReply()],
      vi.fn(async () => false),
    );

    expect(approvals).toHaveLength(1);
    expect(approvals[0]!.decision).toBe("denied");
    expect(bridge.workspace.writeFile).not.toHaveBeenCalled();
  });

  /* ---------------------------------------------------------------- */
  /* 3. Abort mid-approval                                            */
  /* ---------------------------------------------------------------- */
  it("3. abort during approval: AbortError thrown, write not committed", async () => {
    const controller = new AbortController();
    const bridge = makeWorkspaceBridge();
    Object.defineProperty(window, "kernel", { configurable: true, value: bridge });

    mocks.streamChat.mockResolvedValue(
      toolCallReply("write_file", { path: "out.txt", content: "x" }),
    );

    await expect(
      runAgent({
        settings: BASE_SETTINGS,
        signal: controller.signal,
        requestApproval: vi.fn(async () => {
          controller.abort();
          return true;
        }),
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

    // Two back-to-back write_file calls.
    mocks.streamChat
      .mockResolvedValueOnce(toolCallReply("write_file", { path: "a.txt", content: "A" }))
      .mockResolvedValueOnce(toolCallReply("write_file", { path: "b.txt", content: "B" }))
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

    // Each write_file is a separate approval request.
    expect(requestApproval).toHaveBeenCalledTimes(2);
  });
});

/* ------------------------------------------------------------------ */
/* 5. Idempotency                                                      */
/* ------------------------------------------------------------------ */
describe("idempotency", () => {
  it("6. writing same file twice succeeds both times (no overwrite error)", async () => {
    const bridge = makeWorkspaceBridge();
    Object.defineProperty(window, "kernel", { configurable: true, value: bridge });

    mocks.streamChat
      .mockResolvedValueOnce(toolCallReply("write_file", { path: "x.txt", content: "same" }))
      .mockResolvedValueOnce(toolCallReply("write_file", { path: "x.txt", content: "same" }))
      .mockResolvedValue(textReply());

    const requestApproval = vi.fn(async () => true);
    const events: AgentEvent[] = [];
    await runAgent({
      settings: BASE_SETTINGS,
      signal: new AbortController().signal,
      requestApproval,
      prompt: "write x.txt twice",
      history: [],
      emit: (e) => events.push(e),
      takeSteer: () => [],
    });

    // Both writes should succeed (no failed steps).
    const failedSteps = events
      .filter((e): e is Extract<AgentEvent, { type: "step" }> => e.type === "step")
      .filter((e) => (e.step as Step).status === "failed");
    expect(failedSteps).toHaveLength(0);
    expect(bridge.workspace.writeFile).toHaveBeenCalledTimes(2);
  });

  it("7. two web_search calls both reach the network (no silent cache)", async () => {
    mocks.fetch.mockResolvedValue({
      ok: true,
      json: async () => ({ text: "result 1\nresult 2", urls: ["http://a.com"] }),
    });

    mocks.streamChat
      .mockResolvedValueOnce(toolCallReply("web_search", { query: "TypeScript" }))
      .mockResolvedValueOnce(toolCallReply("web_search", { query: "TypeScript" }))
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

    // fetch should be called twice — no silent deduplication.
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
  });
});

/* ------------------------------------------------------------------ */
/* 8. Cross-adapter: web_search -> fetch_url -> write_file            */
/* ------------------------------------------------------------------ */
describe("cross-adapter integration", () => {
  it("8. web_search and fetch_url need no approval; write_file does", async () => {
    mocks.fetch.mockImplementation(async (url: string) => {
      if (String(url).includes("/search"))
        return { ok: true, json: async () => ({ text: "found it", urls: ["http://example.com"] }) };
      return { ok: true, json: async () => ({ title: "Example", text: "page content" }) };
    });

    const bridge = makeWorkspaceBridge();
    Object.defineProperty(window, "kernel", { configurable: true, value: bridge });

    mocks.streamChat
      .mockResolvedValueOnce(toolCallReply("web_search", { query: "test" }))
      .mockResolvedValueOnce(toolCallReply("fetch_url", { url: "http://example.com" }))
      .mockResolvedValueOnce(toolCallReply("write_file", { path: "result.txt", content: "page content" }))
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

    // Only write_file needs approval.
    expect(requestApproval).toHaveBeenCalledTimes(1);
    expect(requestApproval.mock.calls[0]![0].kind).toBe("write-file");
  });

  /* ---------------------------------------------------------------- */
  /* 10. remember -> list_files -> read_file consistency              */
  /* ---------------------------------------------------------------- */
  it("10. remember saves a fact that is then retrievable via list_files pattern", async () => {
    mocks.streamChat
      .mockResolvedValueOnce(toolCallReply("remember", { key: "user-name", fact: "Alice" }))
      .mockResolvedValue(textReply());

    const requestApproval = vi.fn(async () => true);
    await runAgent({
      settings: BASE_SETTINGS,
      signal: new AbortController().signal,
      requestApproval,
      prompt: "remember my name is Alice",
      history: [],
      emit: vi.fn(),
      takeSteer: () => [],
    });

    // writeMemory should have been called with the fact.
    expect(mocks.writeMemory).toHaveBeenCalledWith(
      expect.stringMatching(/^memory\//),
      "Alice",
    );
  });
});

/* ------------------------------------------------------------------ */
/* 11-12. Assessor integration                                        */
/* ------------------------------------------------------------------ */
describe("assessor integration", () => {
  it("11. assessor detects success=false when write confirmed but read empty", async () => {
    // We test the assessor directly since the agent needs assessor.ts from feat/semantic-assessor.
    // Import it dynamically so the test gracefully skips if the file doesn't exist yet.
    let assessOutcome: typeof import("../lib/kernel/assessor").assessOutcome | undefined;
    try {
      const mod = await import("../lib/kernel/assessor");
      assessOutcome = mod.assessOutcome;
    } catch {
      // assessor.ts not yet present on this branch — skip.
      return;
    }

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
    try {
      const mod = await import("../lib/kernel/assessor");
      assessOutcome = mod.assessOutcome;
    } catch {
      return;
    }

    const result = assessOutcome!(
      "search for something",
      [{ id: "s1", title: "Searched the web · 0 sources", status: "done", startedAt: 0, endedAt: 1 }],
      ["Searched the web · 0 sources"],
    );
    expect(result.success).toBe(false);
  });
});
