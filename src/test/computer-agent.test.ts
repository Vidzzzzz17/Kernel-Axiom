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
const call = { id: "call-1", type: "function", function: { name: "computer_inspect", arguments: JSON.stringify({ windowId: "123" }) } };
function input(signal = new AbortController().signal, requestApproval = vi.fn(async () => true)) {
  return { settings, signal, requestApproval, prompt: "Inspect Notepad", history: [], emit: vi.fn(), takeSteer: () => [] };
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.status.mockResolvedValue({ supported: true, enabled: true, busy: false });
  mocks.stop.mockResolvedValue({ supported: true, enabled: false, busy: false });
  mocks.execute.mockResolvedValue({ target: { title: "Notepad" }, controls: [] });
  mocks.streamChat.mockReset().mockResolvedValueOnce({ text: "", toolCalls: [call] }).mockResolvedValue({ text: "Finished", toolCalls: [] });
  Object.defineProperty(window, "kernel", { configurable: true, value: { workspace: {}, computer: { status: mocks.status, stop: mocks.stop, execute: mocks.execute } } });
});
describe("computer tool approval boundaries", () => {
  it("does not add a blind wait between real model calls", async () => {
    const result=runAgent(input());
    await result;
    expect(mocks.streamChat).toHaveBeenCalledTimes(2);
  });
  it("plain chat sends the prompt without tools and emits the answer", async () => {
    const request=input();
    mocks.streamChat.mockReset().mockImplementation(async (options)=>{
      expect(options.tools).toBeUndefined();
      expect(options.messages.at(-1)).toEqual({role:"user",content:"Inspect Notepad"});
      options.onToken("A text-only answer");
      return {text:"A text-only answer",toolCalls:[]};
    });
    await runAgent({...request,chatOnly:true});
    expect(request.emit).toHaveBeenCalledWith({type:"text",delta:"A text-only answer"});
    expect(request.emit).toHaveBeenCalledWith({type:"status",orb:"done",label:"Done"});
    expect(request.requestApproval).not.toHaveBeenCalled();
    expect(mocks.execute).not.toHaveBeenCalled();
  });
  it("does not inspect when permission is denied", async () => {
    const request = input(undefined, vi.fn(async () => false));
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
    expect(mocks.streamChat.mock.calls[1]![0].messages).toEqual(expect.arrayContaining([expect.objectContaining({ role: "tool", content: expect.stringContaining("Notepad") })]));
  });
  it("does not offer or execute computer tools when control is disabled", async () => {
    mocks.status.mockResolvedValue({ supported: true, enabled: false, busy: false });
    await runAgent(input());
    expect(mocks.streamChat.mock.calls[0]![0].tools.some((t: { function: { name: string } }) => t.function.name.startsWith("computer_"))).toBe(false);
    expect(mocks.execute).not.toHaveBeenCalled();
  });
});

describe("PC Command tool scope", () => {
  it("offers only plan and Windows control and refuses an out-of-scope call", async () => {
    const unauthorized = { id: "wrong", type: "function", function: { name: "run_command", arguments: '{"command":"echo wrong"}' } };
    mocks.streamChat.mockReset().mockResolvedValueOnce({ text: "", toolCalls: [unauthorized] }).mockResolvedValue({ text: "", toolCalls: [] });
    const request = input();
    await runAgent({ ...request, pcOnly: true });
    expect(mocks.streamChat.mock.calls[0]![0].tools.map((t: { function: { name: string } }) => t.function.name)).toEqual([
      "plan", "computer_inspect", "computer_click", "computer_type", "computer_key", "computer_scroll",
    ]);
    expect(mocks.streamChat.mock.calls[1]![0].messages).toEqual(expect.arrayContaining([
      expect.objectContaining({ role: "tool", content: "Tool unavailable in PC Command mode." }),
    ]));
    expect(request.requestApproval).not.toHaveBeenCalled();
    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it("refuses to contact a model when PC control is off", async () => {
    mocks.status.mockResolvedValue({ supported: true, enabled: false, busy: false });
    await expect(runAgent({ ...input(), pcOnly: true })).rejects.toThrow("Enable Windows PC control");
    expect(mocks.streamChat).not.toHaveBeenCalled();
  });
});
