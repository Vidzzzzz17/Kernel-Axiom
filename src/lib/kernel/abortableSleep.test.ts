import { afterEach, describe, expect, it, vi } from "vitest";
import { sleepWithAbort } from "./abortableSleep";

afterEach(() => vi.useRealTimers());

describe("sleepWithAbort", () => {
  it("resolves after the requested delay and removes its abort listener", async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const remove = vi.spyOn(controller.signal, "removeEventListener");
    const pending = sleepWithAbort(25, controller.signal);
    await vi.advanceTimersByTimeAsync(25);
    await expect(pending).resolves.toBeUndefined();
    expect(remove).toHaveBeenCalledWith("abort", expect.any(Function));
  });

  it("rejects promptly when aborted and clears its timer", async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const pending = sleepWithAbort(1000, controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("rejects when the signal was already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(sleepWithAbort(10, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  });
});
