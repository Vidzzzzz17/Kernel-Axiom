import { afterEach, describe, expect, it, vi } from "vitest";
import { checkConnection, confirmedTools } from "./connectionCheck";
import { streamChat, type StreamResult } from "./modelClient";
import type { Settings } from "./types";

vi.mock("./modelClient", () => ({ streamChat: vi.fn() }));
const settings: Settings = {
  id: "settings",
  onboarded: false,
  provider: "opensource",
  model: "openai-fast",
  baseUrl: "/api/opensource",
};
const reply = (name = "connection_check", args = "{}"): StreamResult => ({
  text: "",
  toolCalls: [{ type: "function", id: "probe", function: { name, arguments: args } }],
});
afterEach(() => {
  vi.resetAllMocks();
});
describe("First run connection checks", () => {
  it("only accepts a single empty check call", () => {
    expect(confirmedTools(reply())).toBe(true);
    expect(confirmedTools(reply("computer_click"))).toBe(false);
    for (const value of ["null", "[]", "1", "{", '{"x":1}'])
      expect(confirmedTools(reply("connection_check", value))).toBe(false);
    expect(
      confirmedTools({ text: "", toolCalls: [...reply().toolCalls, ...reply().toolCalls] }),
    ).toBe(false);
  });
  it("sends just a fixed probe and no computer actions", async () => {
    vi.mocked(streamChat).mockResolvedValueOnce(reply());
    await checkConnection(settings, true, new AbortController().signal);
    const request = vi.mocked(streamChat).mock.calls[0]![0];
    expect(request.messages).toEqual([
      {
        role: "user",
        content: "Call connection_check once with an empty object. Do nothing else.",
      },
    ]);
    expect(request.tools?.map((t) => t.function.name)).toEqual(["connection_check"]);
  });
  it("keeps chat-only responses separate from PC readiness", async () => {
    vi.mocked(streamChat).mockResolvedValue({ text: "4", toolCalls: [] });
    await checkConnection(settings, false, new AbortController().signal);
    expect(vi.mocked(streamChat).mock.calls[0]![0].tools).toBeUndefined();
    await expect(checkConnection(settings, true, new AbortController().signal)).rejects.toThrow(
      "tool support",
    );
  });
  it("never checks demo credentials or accepts stale success", async () => {
    const ctrl = new AbortController();
    await expect(
      checkConnection({ ...settings, provider: "demo" }, true, ctrl.signal),
    ).rejects.toThrow();
    expect(streamChat).not.toHaveBeenCalled();
    vi.mocked(streamChat).mockResolvedValueOnce(reply());
    ctrl.abort();
    await expect(checkConnection(settings, true, ctrl.signal)).rejects.toThrow();
  });
});
