import { describe, expect, it, vi } from "vitest";
import { createAgentTaskGrantStore } from "./agent-grants";
import { createAgentComputerAdapter } from "./agent-computer-adapter";
import type { ApprovalRequest } from "./types";

function setup() {
  const computer = {
    status: vi.fn(async () => ({ supported: true, enabled: true, busy: false })),
    enable: vi.fn(),
    stop: vi.fn(),
    execute: vi.fn(async (action: unknown) => {
      const a = action as { action: string };
      return a.action === "inspect"
        ? { target: { title: "Notepad", controls: [] }, snapshotId: "123e4567-e89b-12d3-a456-426614174000" }
        : { action: a.action, ok: true };
    }),
    onStopped: vi.fn(),
    onSteer: vi.fn(() => () => undefined),
  };
  const approve = vi.fn<(request: Omit<ApprovalRequest, "id">) => Promise<boolean>>(async () => true);
  const controller = new AbortController();
  const adapter = createAgentComputerAdapter({
    computer,
    signal: controller.signal,
    grants: createAgentTaskGrantStore("test", { createId: () => "grant" }),
    approve,
    provider: "test-provider",
    model: "test-model",
  });
  return { computer, approve, controller, adapter };
}

describe("agent computer adapter", () => {
  it("requires an approved fresh inspection before an action", async () => {
    const { adapter, computer } = setup();

    await expect(adapter.execute("computer_click", {
      snapshotId: "123e4567-e89b-12d3-a456-426614174000", x: 10, y: 20, button: "left", count: 1,
    })).rejects.toThrow("Inspect the target app again");
    expect(computer.execute).not.toHaveBeenCalled();
  });

  it("approves inspection and requires its returned snapshot for the next action", async () => {
    const { adapter, computer, approve } = setup();

    const inspected = await adapter.execute("computer_inspect", { windowId: "123" });
    expect(computer.execute).toHaveBeenNthCalledWith(1, { action: "inspect", windowId: "123" });
    expect(approve).toHaveBeenCalledTimes(1);
    expect(approve.mock.calls[0]?.[0]?.title).toBe("Inspect Windows apps");

    await adapter.execute("computer_click", {
      snapshotId: String(inspected["snapshotId"]), x: 10, y: 20, button: "left", count: 1,
    });
    expect(computer.execute).toHaveBeenNthCalledWith(2, {
      snapshotId: String(inspected["snapshotId"]), x: 10, y: 20, button: "left", count: 1, action: "click",
    });
  });

  it("consumes its local snapshot after one action and requires reinspection", async () => {
    const { adapter } = setup();
    const inspected = await adapter.execute("computer_inspect", {});
    const action = {
      snapshotId: String(inspected["snapshotId"]), x: 10, y: 20, button: "left", count: 1,
    };
    await adapter.execute("computer_click", action);
    await expect(adapter.execute("computer_click", action)).rejects.toThrow("Inspect the target app again");
  });

  it("does not execute when approval is denied", async () => {
    const { adapter, computer, approve } = setup();
    approve.mockResolvedValueOnce(false);

    await expect(adapter.execute("computer_inspect", {})).rejects.toThrow("user denied");
    expect(computer.execute).not.toHaveBeenCalled();
  });

  it("invalidates a prior snapshot when a follow-up action is denied", async () => {
    const { adapter, computer, approve } = setup();
    const inspected = await adapter.execute("computer_inspect", {});
    approve.mockResolvedValueOnce(false);

    await expect(adapter.execute("computer_click", {
      snapshotId: String(inspected["snapshotId"]), x: 10, y: 20, button: "left", count: 1,
    })).rejects.toThrow("user denied");
    await expect(adapter.execute("computer_click", {
      snapshotId: String(inspected["snapshotId"]), x: 10, y: 20, button: "left", count: 1,
    })).rejects.toThrow("Inspect the target app again");
    expect(computer.execute).toHaveBeenCalledTimes(1);
  });

  it("rechecks session state after approval before native execution", async () => {
    const { adapter, computer, approve } = setup();
    approve.mockImplementationOnce(async () => {
      computer.status.mockResolvedValueOnce({ supported: true, enabled: false, busy: false });
      return true;
    });

    await expect(adapter.execute("computer_inspect", {})).rejects.toThrow("disabled or the session was revoked");
    expect(computer.execute).not.toHaveBeenCalled();
  });

  it("rejects actions after the session is revoked", async () => {
    const { adapter, computer } = setup();
    computer.status.mockResolvedValue({ supported: true, enabled: false, busy: false });

    await expect(adapter.execute("computer_inspect", {})).rejects.toThrow("disabled or the session was revoked");
    await expect(adapter.execute("computer_inspect", {})).rejects.toThrow("session was revoked");
    expect(computer.execute).not.toHaveBeenCalled();
  });

  it("propagates cancellation before approval or native execution", async () => {
    const { adapter, controller, computer, approve } = setup();
    controller.abort();

    await expect(adapter.execute("computer_inspect", {})).rejects.toMatchObject({ name: "AbortError" });
    expect(approve).not.toHaveBeenCalled();
    expect(computer.execute).not.toHaveBeenCalled();
  });

  it("clears the local snapshot when native execution fails", async () => {
    const { adapter, computer } = setup();
    const inspected = await adapter.execute("computer_inspect", {});
    computer.execute.mockRejectedValueOnce(new Error("Native snapshot expired"));

    await expect(adapter.execute("computer_click", {
      snapshotId: String(inspected["snapshotId"]), x: 10, y: 20, button: "left", count: 1,
    })).rejects.toThrow("Native snapshot expired");
    await expect(adapter.execute("computer_click", {
      snapshotId: String(inspected["snapshotId"]), x: 10, y: 20, button: "left", count: 1,
    })).rejects.toThrow("Inspect the target app again");
  });
});
