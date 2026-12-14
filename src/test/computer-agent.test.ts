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
  it("waits 45 seconds before the next free-model step and can be stopped", async () => {
    vi.useFakeTimers();
    const request = input();
    request.settings = { ...settings, provider: "opensource" };
    try {
      const result = runAgent(request);
      await vi.advanceTimersByTimeAsync(44999);
      expect(mocks.streamChat).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      await result;
      expect(mocks.streamChat).toHaveBeenCalledTimes(2);
    } finally { vi.useRealTimers(); }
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

describe("read-only coding modes", () => {
  const names = { list: "list_files", read: "read_file" };
  const tool = (name: string, args: object) => ({ id: name, type: "function", function: { name, arguments: JSON.stringify(args) } });
  function setWorkspace() {
    const workspace = {
      root: vi.fn(async () => "C:/workspace"), choose: vi.fn(),
      listFiles: vi.fn(async () => [{ name: ".env", dir: false }, { name: "src", dir: true }]),
      readFile: vi.fn(async () => "export const n = 7;"), writeFile: vi.fn(), runCommand: vi.fn(),
    };
    Object.defineProperty(window, "kernel", { configurable: true, value: { workspace, computer: { status: mocks.status, execute: mocks.execute } } });
    return workspace;
  }
  it.each(["ask", "plan"] as const)("exposes only approved reads in %s, rejecting forged tool calls", async codingMode => {
    const workspace = setWorkspace();
    mocks.streamChat.mockReset().mockResolvedValueOnce({ text: "", toolCalls: [
      tool("write_file", { path: "a.ts", content: "changed" }),
      tool("run_command", { command: "npm test" }),
      call, tool(names.list, { dir: "." }), tool(names.read, { path: "src/a.ts" }),
    ] }).mockResolvedValue({ text: "Finished", toolCalls: [] });
    const request = { ...input(), codingMode };
    await runAgent(request);
    expect(mocks.streamChat.mock.calls[0]![0].tools.map((t: { function: { name: string } }) => t.function.name)).toEqual([names.list, names.read]);
    expect(workspace.writeFile).not.toHaveBeenCalled();
    expect(workspace.runCommand).not.toHaveBeenCalled();
    expect(mocks.execute).not.toHaveBeenCalled();
    expect(request.requestApproval).toHaveBeenCalledTimes(2);
    expect(workspace.readFile).toHaveBeenCalledWith("src/a.ts");
    const results = mocks.streamChat.mock.calls[1]![0].messages.filter((m: { role: string }) => m.role === "tool");
    expect(results.map((m: { content: string }) => m.content)).toEqual([
      ...Array(3).fill("Tool unavailable in this read-only mode."), "src/", "export const n = 7;",
    ]);
  });
  it("does not read denied, sensitive, or repeated paths", async () => {
    const workspace = setWorkspace();
    const request = { ...input(undefined, vi.fn(async () => false)), codingMode: "ask" as const };
    mocks.streamChat.mockReset().mockResolvedValueOnce({ text: "", toolCalls: [
      tool(names.read, { path: "src/a.ts" }), tool(names.read, { path: "src/a.ts" }),
      tool(names.read, { path: "src/../.env" }), tool(names.read, { path: ".env.local" }),
      tool(names.read, { path: "NUL:alternate" }),
    ] }).mockResolvedValue({ text: "Finished", toolCalls: [] });
    await runAgent(request);
    expect(request.requestApproval).toHaveBeenCalledOnce();
    expect(workspace.readFile).not.toHaveBeenCalled();
    expect(workspace.choose).not.toHaveBeenCalled();
  });
  it("does not read when the selected workspace changes while waiting for approval", async () => {
    const workspace = setWorkspace();
    workspace.root.mockResolvedValueOnce("C:/workspace").mockResolvedValueOnce("C:/different");
    mocks.streamChat.mockReset().mockResolvedValueOnce({ text: "", toolCalls: [
      tool(names.read, { path: "src/a.ts" }),
    ] }).mockResolvedValue({ text: "Finished", toolCalls: [] });
    await runAgent({ ...input(), codingMode: "plan" });
    expect(workspace.readFile).not.toHaveBeenCalled();
  });
});
