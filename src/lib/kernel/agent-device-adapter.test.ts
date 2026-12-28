import { describe, expect, it, vi } from "vitest";
import { createAgentTaskGrantStore } from "./agent-grants";
import { createAgentDeviceAdapter } from "./agent-device-adapter";

function setup() {
  const controller = new AbortController();
  const approve = vi.fn(async () => true);
  const open = vi.fn();
  const clipboard = { writeText: vi.fn(async () => undefined) };
  const share = vi.fn(async () => undefined);
  const notify = vi.fn(async () => true);
  const adapter = createAgentDeviceAdapter({ signal: controller.signal, approve, open, clipboard, share, notify, grants: createAgentTaskGrantStore("test", { createId: () => "grant" }) });
  return { adapter, controller, approve, open, clipboard, share, notify };
}

describe("agent device adapter", () => {
  it("rejects unsupported URL schemes before approval", async () => {
    const { adapter, approve, open } = setup();
    await expect(adapter.openUrl("javascript:alert(1)", "test")).resolves.toContain("Only http(s)");
    expect(approve).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });

  it("requires approval before opening a supported URL", async () => {
    const { adapter, approve, open } = setup();
    approve.mockResolvedValueOnce(false);
    await expect(adapter.openUrl("https://example.com", "visit")).resolves.toBe("The user declined.");
    expect(open).not.toHaveBeenCalled();
    approve.mockResolvedValueOnce(true);
    await expect(adapter.openUrl("https://example.com", "visit")).resolves.toBe("Opened.");
    expect(open).toHaveBeenCalledWith("https://example.com");
  });

  it("copies text without exposing it to an approval prompt", async () => {
    const { adapter, clipboard, approve } = setup();
    await expect(adapter.copy("hello")).resolves.toBe("Copied.");
    expect(clipboard.writeText).toHaveBeenCalledWith("hello");
    expect(approve).not.toHaveBeenCalled();
  });

  it("requires approval before sharing and handles unavailable share sheet", async () => {
    const { adapter, approve, clipboard } = setup();
    approve.mockResolvedValueOnce(false);
    await expect(adapter.share("title", "private text")).resolves.toBe("The user declined.");
    expect(clipboard.writeText).not.toHaveBeenCalled();

    const fallback = createAgentDeviceAdapter({
      signal: new AbortController().signal,
      grants: createAgentTaskGrantStore("fallback", { createId: () => "fallback-grant" }),
      approve: async () => true,
      open: vi.fn(),
      clipboard,
    });
    await expect(fallback.share("title", "text")).resolves.toContain("copied");
    expect(clipboard.writeText).toHaveBeenCalledWith("text");
  });

  it("handles missing clipboard and share APIs", async () => {
    const adapter = createAgentDeviceAdapter({
      signal: new AbortController().signal,
      grants: createAgentTaskGrantStore("no-device-api", { createId: () => "grant" }),
      approve: async () => true,
      open: vi.fn(),
    });
    await expect(adapter.copy("text")).resolves.toBe("Clipboard is not available here.");
    await expect(adapter.share("title", "text")).resolves.toBe("Share sheet and clipboard are unavailable on this device.");
  });

  it("propagates cancellation before opening or sharing", async () => {
    const { adapter, controller, open, share } = setup();
    controller.abort();
    await expect(adapter.openUrl("https://example.com", "")).rejects.toMatchObject({ name: "AbortError" });
    await expect(adapter.share("title", "text")).rejects.toMatchObject({ name: "AbortError" });
    expect(open).not.toHaveBeenCalled();
    expect(share).not.toHaveBeenCalled();
  });

  it("reports notification permission outcome", async () => {
    const { adapter, notify } = setup();
    await expect(adapter.notify("title", "body")).resolves.toBe("Notified.");
    notify.mockResolvedValueOnce(false);
    await expect(adapter.notify("title", "body")).resolves.toBe("Notifications are blocked.");
  });
});
