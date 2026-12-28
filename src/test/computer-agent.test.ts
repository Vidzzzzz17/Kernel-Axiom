import { beforeEach, describe, expect, it, vi } from "vitest";
import { runAgent } from "../lib/kernel/agent";
import type { Settings } from "../lib/kernel/types";

const mocks = vi.hoisted(() => ({ streamChat: vi.fn(), execute: vi.fn(), stop: vi.fn(), status: vi.fn() }));
vi.mock("../lib/kernel/modelClient", () => ({ streamChat: mocks.streamChat, resolveBase: (s: string) => s }));
vi.mock("../lib/kernel/db", () => ({
  uid: () => "test-id", writeMemory: vi.fn(), claimAgentAction: vi.fn(async () => true),
  db: {
    memory: { toArray: async () => [], where: () => ({ startsWith: () => ({ toArray: async () => [] }), equals: () => ({ first: async () => undefined }) }) },
    agentTrace: {
      where: () => ({ equals: () => ({ sortBy: async () => [] }) }),
      put: vi.fn(async () => undefined),
      count: vi.fn(async () => 0),
      orderBy: () => ({ limit: () => ({ primaryKeys: async () => [] }) }),
      bulkDelete: vi.fn(async () => undefined),
    },
  },
}));
vi.mock("../lib/kernel/bridge", () => ({ isDesktop: () => true }));
const settings: Settings = { id: "settings", onboarded: true, provider: "openai", baseUrl: "https://example.invalid/v1", model: "test" };
const planCall = { id: "plan-1", type: "function", function: { name: "plan", arguments: JSON.stringify({ steps: ["Inspect the target app"] }) } };
const startCall = { id: "start-1", type: "function", function: { name: "start_plan_step", arguments: JSON.stringify({ index: 1 }) } };
const call = { id: "call-1", type: "function", function: { name: "computer_inspect", arguments: JSON.stringify({ windowId: "123" }) } };
const completeCall = { id: "complete-1", type: "function", function: { name: "complete_plan_step", arguments: JSON.stringify({ index: 1, evidence: "The inspection returned the Notepad window and its visible controls." }) } };
function input(signal = new AbortController().signal, requestApproval = vi.fn(async () => true)) {
  return { settings, signal, requestApproval, prompt: "Inspect Notepad", history: [], emit: vi.fn(), takeSteer: () => [] };
}
function respond(...calls: unknown[][]) {
  mocks.streamChat.mockReset();
  for (const toolCalls of calls) mocks.streamChat.mockResolvedValueOnce({ text: "", toolCalls });
  mocks.streamChat.mockResolvedValue({ text: "Finished", toolCalls: [] });
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.status.mockResolvedValue({ supported: true, enabled: true, busy: false });
  mocks.stop.mockResolvedValue({ supported: true, enabled: false, busy: false });
  mocks.execute.mockResolvedValue({ target: { title: "Notepad" }, controls: [], snapshotId: "123e4567-e89b-12d3-a456-426614174000" });
  respond([planCall], [startCall], [call], [completeCall]);
  Object.defineProperty(window, "kernel", { configurable: true, value: { workspace: {}, computer: { status: mocks.status, stop: mocks.stop, execute: mocks.execute } } });
});
describe("computer tool approval boundaries", () => {
  it("waits 45 seconds before each subsequent free-model turn and can be stopped", async () => {
    vi.useFakeTimers();
    const request = input();
    request.settings = { ...settings, provider: "opensource" };
    respond([planCall], [startCall]);
    try {
      const result = runAgent(request);
      await vi.advanceTimersByTimeAsync(44999);
      expect(mocks.streamChat).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(mocks.streamChat).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(45000);
      await result;
      expect(mocks.streamChat).toHaveBeenCalledTimes(3);
    } finally { vi.useRealTimers(); }
  });
  it("does not inspect when permission is denied", async () => {
    const request = input(undefined, vi.fn(async () => false));
    respond([planCall], [startCall], [call]);
    await runAgent(request);
    expect(request.requestApproval).toHaveBeenCalledOnce();
    expect(mocks.execute).not.toHaveBeenCalled();
  });
  it("checks abort again after approval and revokes native access", async () => {
    const controller = new AbortController();
    const request = input(controller.signal, vi.fn(async () => { controller.abort(); return true; }));
    respond([planCall], [startCall], [call]);
    await expect(runAgent(request)).rejects.toMatchObject({ name: "AbortError" });
    expect(mocks.execute).not.toHaveBeenCalled();
    expect(mocks.stop).toHaveBeenCalledOnce();
  });
  it("executes an approved inspection and returns results to the model", async () => {
    respond([planCall], [startCall], [call], [completeCall]);
    await runAgent(input());
    expect(mocks.execute).toHaveBeenCalledWith({ action: "inspect", windowId: "123" });
    expect(mocks.streamChat.mock.calls[3]![0].messages).toEqual(expect.arrayContaining([expect.objectContaining({ role: "tool", content: expect.stringContaining("Notepad") })]));
  });
  it("does not offer or execute computer tools when control is disabled", async () => {
    mocks.status.mockResolvedValue({ supported: true, enabled: false, busy: false });
    respond([planCall], [startCall]);
    await runAgent(input());
    expect(mocks.streamChat.mock.calls[0]![0].tools.some((t: { function: { name: string } }) => t.function.name.startsWith("computer_"))).toBe(false);
    expect(mocks.execute).not.toHaveBeenCalled();
  });
});
