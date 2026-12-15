import { expect, it, vi } from "vitest";
import { safeReadback, waitForMicrophone } from "./windows-voice";

it("does not synthesize the spoken command back into the open microphone", () => {
  expect(safeReadback('Say **Axiom, skip this reply**.')).toBe("The answer is on screen.");
  expect(safeReadback('“AXIOM … SKIP THIS REPLY”')).toBe("The answer is on screen.");
  expect(safeReadback("Open the settings panel.")).toBe("Open the settings panel.");
});

it("holds the next question until the previous recognizer closes", async () => {
  let stopped!: (e: Error) => void;
  const worker = new Promise((_, reject) => { stopped = reject; });
  const ready = vi.fn();
  const handoff = waitForMicrophone(worker, new AbortController().signal).then(ready);
  await Promise.resolve();
  expect(ready).not.toHaveBeenCalled();
  stopped(new Error("Voice stopped."));
  await handoff;
  expect(ready).toHaveBeenCalledOnce();
});

it("cancels the handoff on Stop without waiting for a stuck recognizer", async () => {
  const task = new AbortController();
  const handoff = expect(waitForMicrophone(new Promise(() => {}), task.signal)).rejects.toThrow("Stopped");
  task.abort(new Error("Stopped"));
  await handoff;
});

it("fails closed rather than opening a second microphone after 900 ms", async () => {
  vi.useFakeTimers();
  try {
    const handoff = expect(waitForMicrophone(new Promise(() => {}), new AbortController().signal)).rejects.toThrow("still releasing");
    await vi.advanceTimersByTimeAsync(900);
    await handoff;
  } finally { vi.useRealTimers(); }
});
