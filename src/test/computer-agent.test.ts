import { beforeEach, describe, expect, it, vi } from "vitest";
import { runAgent } from "../lib/kernel/agent";
import type { Settings } from "../lib/kernel/types";

const mocks = vi.hoisted(() => ({ streamChat: vi.fn(), execute: vi.fn(), stop: vi.fn(), status: vi.fn() }));
vi.mock("../lib/kernel/modelClient", () => ({ streamChat: mocks.streamChat, resolveBase: (s: string) => s }));
vi.mock("../lib/kernel/db", () => ({
  uid: () => "test-id", writeMemory: vi.fn(),
  db: { memory: { where: () => ({ startsWith: () => ({ toArray: async () => [] }) }) } },
}));
vi.mock("../lib/kernel/bridge", () => ({ isDesktop: () => true }));
const settings: Settings = { id: "settings", onboarded: true, provider: "openai", baseUrl: "https://example.invalid/v1", model: "test" };
const planCall = { id: "plan-1", type: "function", function: { name: "plan", arguments: JSON.stringify({ tasks: [{ id: "inspect", title: "Inspect Notepad" }] }) } };
const call = { id: "call-1", type: "function", function: { name: "computer_inspect", arguments: JSON.stringify({ windowId: "123" }) } };
const visualInspectCall = { id: "visual-inspect-1", type: "function", function: { name: "computer_visual_inspect", arguments: JSON.stringify({ windowId: "123" }) } };
const visualClickCall = { id: "visual-click-1", type: "function", function: { name: "computer_visual_click", arguments: JSON.stringify({ snapshotId: "123e4567-e89b-12d3-a456-426614174000", x: 180, y: 90, targetDescription: "Settings icon", confidence: "high" }) } };
const lowConfidenceVisualClickCall = { id: "visual-click-low", type: "function", function: { name: "computer_visual_click", arguments: JSON.stringify({ snapshotId: "123e4567-e89b-12d3-a456-426614174000", x: 180, y: 90, targetDescription: "Settings icon", confidence: "low" }) } };
const completeCall = { id: "complete-1", type: "function", function: { name: "complete_task", arguments: JSON.stringify({ summary: "Inspected the target window.", verification: "The returned target title is Notepad." }) } };
const failCall = { id: "fail-1", type: "function", function: { name: "fail_task", arguments: JSON.stringify({ reason: "The requested inspection could not be completed." }) } };
function input(signal = new AbortController().signal, requestApproval = vi.fn(async () => true)) {
  return { settings, signal, requestApproval, prompt: "Inspect Notepad", history: [], emit: vi.fn(), takeSteer: () => [] };
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.status.mockResolvedValue({ supported: true, enabled: true, busy: false });
  mocks.stop.mockResolvedValue({ supported: true, enabled: false, busy: false });
  mocks.execute.mockResolvedValue({ target: { title: "Notepad" }, controls: [] });
  mocks.streamChat.mockReset().mockResolvedValueOnce({ text: "", toolCalls: [planCall] }).mockResolvedValueOnce({ text: "", toolCalls: [call] }).mockResolvedValueOnce({ text: "", toolCalls: [completeCall] }).mockResolvedValue({ text: "Finished", toolCalls: [] });
  Object.defineProperty(window, "kernel", { configurable: true, value: { workspace: {}, computer: { status: mocks.status, stop: mocks.stop, execute: mocks.execute } } });
});
describe("computer tool approval boundaries", () => {
  it("waits 45 seconds before the next free-model step and can be stopped", async () => {
    vi.useFakeTimers();
    const request = input();
    request.settings = { ...settings, provider: "opensource" };
    try {
      const result = runAgent(request);
      await vi.advanceTimersByTimeAsync(44999);
      expect(mocks.streamChat).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(mocks.streamChat).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(45000);
      expect(mocks.streamChat).toHaveBeenCalledTimes(3);
      await vi.advanceTimersByTimeAsync(45000);
      await result;
      expect(mocks.streamChat).toHaveBeenCalledTimes(4);
    } finally { vi.useRealTimers(); }
  });
  it("does not inspect when permission is denied", async () => {
    const request = input(undefined, vi.fn(async () => false));
    mocks.streamChat.mockReset().mockResolvedValueOnce({ text: "", toolCalls: [planCall] }).mockResolvedValueOnce({ text: "", toolCalls: [call] }).mockResolvedValueOnce({ text: "", toolCalls: [failCall] }).mockResolvedValue({ text: "Finished", toolCalls: [] });
    await runAgent(request);
    expect(request.requestApproval).toHaveBeenCalledOnce();
    expect(mocks.execute).not.toHaveBeenCalled();
  });
  it("checks abort again after approval and revokes native access", async () => {
    const controller = new AbortController();
    const request = input(controller.signal, vi.fn(async () => { controller.abort(); return true; }));
    await expect(runAgent(request)).rejects.toMatchObject({ name: "AbortError" });
    expect(mocks.execute).not.toHaveBeenCalled();
    expect(mocks.stop).toHaveBeenCalledOnce();
  });
  it("executes an approved inspection and returns results to the model", async () => {
    await runAgent(input());
    expect(mocks.execute).toHaveBeenCalledWith({ action: "inspect", windowId: "123" });
    expect(mocks.streamChat.mock.calls[2]![0].messages).toEqual(expect.arrayContaining([expect.objectContaining({ role: "tool", content: expect.stringContaining("Notepad") })]));
  });
  it("sends approved screenshots to the model and requires a fresh inspection after visual clicks", async () => {
    mocks.execute
      .mockResolvedValueOnce({ target: { title: "Notepad" }, snapshotId: "123e4567-e89b-12d3-a456-426614174000", screenshotDataUrl: "data:image/jpeg;base64,ZmFrZQ==" })
      .mockResolvedValueOnce({ clicked: true })
      .mockResolvedValueOnce({ target: { title: "Notepad" }, snapshotId: "123e4567-e89b-12d3-a456-426614174001", controls: [{ name: "Settings" }] });
    mocks.streamChat.mockReset()
      .mockResolvedValueOnce({ text: "", toolCalls: [planCall] })
      .mockResolvedValueOnce({ text: "", toolCalls: [visualInspectCall] })
      .mockResolvedValueOnce({ text: "", toolCalls: [visualClickCall] })
      .mockResolvedValueOnce({ text: "", toolCalls: [call] })
      .mockResolvedValueOnce({ text: "", toolCalls: [completeCall] })
      .mockResolvedValue({ text: "Finished", toolCalls: [] });
    await runAgent(input());
    expect(mocks.execute).toHaveBeenNthCalledWith(1, { action: "inspect", windowId: "123", visual: true });
    expect(mocks.execute).toHaveBeenNthCalledWith(2, expect.objectContaining({ action: "visual_click", targetDescription: "Settings icon", confidence: "high" }));
    expect(mocks.execute).toHaveBeenNthCalledWith(3, { action: "inspect", windowId: "123" });
    const visualMessage = mocks.streamChat.mock.calls[2]![0].messages.find((message: any) => message.role === "user" && Array.isArray(message.content));
    expect(visualMessage?.content).toEqual(expect.arrayContaining([expect.objectContaining({ type: "image_url", image_url: expect.objectContaining({ url: "data:image/jpeg;base64,ZmFrZQ==" }) })]));
    const toolResult = mocks.streamChat.mock.calls[2]![0].messages.find((message: any) => message.role === "tool" && typeof message.content === "string" && message.content.includes("snapshotId"));
    expect(toolResult?.content).not.toContain("screenshotDataUrl");
  });
  it("rejects low-confidence visual clicks before asking for approval", async () => {
    const request = input();
    mocks.execute.mockResolvedValueOnce({ target: { title: "Notepad" }, snapshotId: "123e4567-e89b-12d3-a456-426614174000", screenshotDataUrl: "data:image/jpeg;base64,ZmFrZQ==" });
    mocks.streamChat.mockReset()
      .mockResolvedValueOnce({ text: "", toolCalls: [planCall] })
      .mockResolvedValueOnce({ text: "", toolCalls: [visualInspectCall] })
      .mockResolvedValueOnce({ text: "", toolCalls: [lowConfidenceVisualClickCall] })
      .mockResolvedValueOnce({ text: "", toolCalls: [completeCall] })
      .mockResolvedValue({ text: "Finished", toolCalls: [] });
    await runAgent(request);
    expect(request.requestApproval).toHaveBeenCalledOnce();
    expect(mocks.execute).toHaveBeenCalledTimes(1);
  });
  it("falls back to accessibility when the selected model rejects screenshot input", async () => {
    mocks.execute.mockResolvedValueOnce({ target: { title: "Notepad" }, snapshotId: "123e4567-e89b-12d3-a456-426614174000", screenshotDataUrl: "data:image/jpeg;base64,ZmFrZQ==" });
    mocks.streamChat.mockReset()
      .mockResolvedValueOnce({ text: "", toolCalls: [planCall] })
      .mockResolvedValueOnce({ text: "", toolCalls: [visualInspectCall] })
      .mockRejectedValueOnce(new Error("Unsupported image_url content"))
      .mockResolvedValueOnce({ text: "", toolCalls: [visualClickCall] })
      .mockResolvedValueOnce({ text: "", toolCalls: [completeCall] })
      .mockResolvedValue({ text: "Finished", toolCalls: [] });
    await runAgent(input());
    const retryMessages = mocks.streamChat.mock.calls[3]![0].messages;
    expect(retryMessages).toEqual(expect.arrayContaining([expect.objectContaining({ role: "user", content: expect.stringContaining("rejected image input") })]));
    expect(JSON.stringify(retryMessages)).not.toContain("data:image/jpeg;base64,ZmFrZQ==");
    expect(retryMessages).toEqual(expect.arrayContaining([expect.objectContaining({ role: "system", content: expect.stringContaining("Do not call computer_visual_click") })]));
    expect(mocks.execute).toHaveBeenCalledTimes(1);
  });
  it("does not offer or execute computer tools when control is disabled", async () => {
    mocks.status.mockResolvedValue({ supported: true, enabled: false, busy: false });
    mocks.streamChat.mockReset().mockResolvedValueOnce({ text: "", toolCalls: [planCall] }).mockResolvedValueOnce({ text: "", toolCalls: [call] }).mockResolvedValueOnce({ text: "", toolCalls: [failCall] }).mockResolvedValue({ text: "Finished", toolCalls: [] });
    await runAgent(input());
    expect(mocks.streamChat.mock.calls[0]![0].tools.some((t: { function: { name: string } }) => t.function.name.startsWith("computer_"))).toBe(false);
    expect(mocks.execute).not.toHaveBeenCalled();
  });
});

describe("task latency",()=>{
  it("counts time spent on approval toward legacy provider cooldown",async()=>{
    vi.useFakeTimers();
    const request=input(undefined,vi.fn(async()=>{await new Promise(resolve=>setTimeout(resolve,60_000));return true;}));
    request.settings={...settings,provider:"opensource"};
    try{
      const pending=runAgent(request);
      await vi.advanceTimersByTimeAsync(45_000);
      expect(mocks.streamChat).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(mocks.streamChat).toHaveBeenCalledTimes(3);
      await vi.advanceTimersByTimeAsync(45_000);
      await pending;
      expect(mocks.streamChat).toHaveBeenCalledTimes(4);
    }finally{vi.useRealTimers();}
  });
  it("does not retransmit an already-delivered screenshot",async()=>{
    mocks.execute.mockResolvedValueOnce({target:{title:"Notepad"},snapshotId:"123e4567-e89b-12d3-a456-426614174000",screenshotDataUrl:"data:image/jpeg;base64,ZmFrZQ=="});
    mocks.streamChat.mockReset().mockResolvedValueOnce({text:"",toolCalls:[planCall]}).mockResolvedValueOnce({text:"",toolCalls:[visualInspectCall]}).mockResolvedValueOnce({text:"",toolCalls:[completeCall]}).mockResolvedValue({text:"Finished",toolCalls:[]});
    await runAgent(input());
    expect(JSON.stringify(mocks.streamChat.mock.calls[2]?.[0].messages)).toContain("data:image/jpeg;base64,ZmFrZQ==");
    expect(JSON.stringify(mocks.streamChat.mock.calls[3]?.[0].messages)).not.toContain("data:image/jpeg;base64,ZmFrZQ==");
  });
});
