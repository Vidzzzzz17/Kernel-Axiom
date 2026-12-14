import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PcCommand } from "@/components/kernel/PcCommand";

class FakeSpeech {
  static current: FakeSpeech | undefined;
  onresult: ((event: unknown) => void) | null = null;
  onend: (() => void) | null = null;
  abort = vi.fn();
  start() { FakeSpeech.current = this; }
}

beforeEach(() => {
  FakeSpeech.current = undefined;
  vi.stubGlobal("SpeechRecognition", FakeSpeech);
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value() { this.open = true; } });
  Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value() { this.open = false; } });
});
afterEach(() => vi.unstubAllGlobals());
function setup(enabled = true) {
  const props = { enabled, running: false, blocked: false, onSend: vi.fn(), onClose: vi.fn(), onSetup: vi.fn(), onStop: vi.fn() };
  return { ...render(<PcCommand {...props} />), ...props };
}
it("dictates to a draft only, and submits only on a separate click", () => {
  const { onSend } = setup();
  expect(FakeSpeech.current).toBeUndefined();
  fireEvent.click(screen.getByRole("button", { name: "Dictate" }));
  act(() => {
    FakeSpeech.current?.onresult?.({ results: [{ isFinal: true, 0: { transcript: "Inspect Notepad" } }] });
    FakeSpeech.current?.onend?.();
  });
  expect(screen.getByRole("textbox", { name: "PC command draft" })).toHaveValue("Inspect Notepad");
  expect(onSend).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(onSend).toHaveBeenCalledExactlyOnceWith("Inspect Notepad");
});
it("revokes microphone callbacks when the panel closes and never auto-sends", () => {
  const { unmount, onSend } = setup();
  fireEvent.click(screen.getByRole("button", { name: "Dictate" }));
  const session = FakeSpeech.current as FakeSpeech | undefined;
  if (!session) throw new Error("No recognition session");
  const late = session.onresult;
  unmount();
  expect(session.abort).toHaveBeenCalledOnce();
  act(() => late?.({ results: [{ isFinal: true, 0: { transcript: "late content" } }] }));
  expect(onSend).not.toHaveBeenCalled();
});
it("disables dictation and sending with PC control off", () => {
  setup(false);
  expect(screen.getByRole("button", { name: "Dictate" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
});
