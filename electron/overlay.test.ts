import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";

const html = readFileSync(path.resolve("electron/overlay.html"), "utf8");
const code = readFileSync(path.resolve("electron/overlay.js"), "utf8");
class SpeechStub {
  static current: SpeechStub | undefined;
  onresult?: (event: object) => void;
  onend?: () => void;
  abort = vi.fn();
  start() { SpeechStub.current = this; }
}

async function setup(enabled = true) {
  SpeechStub.current = undefined;
  const doc = new DOMParser().parseFromString(html, "text/html");
  let update: (state: object) => void = () => { throw new Error("No listener"); };
  const api = {
    state: async () => ({ enabled }),
    send: vi.fn(async () => undefined),
    setup: vi.fn(), review: vi.fn(), stop: vi.fn(),
    onState: (callback: typeof update) => { update = callback; },
  };
  const overlayWindow = new EventTarget();
  Object.assign(overlayWindow, { axiomOverlay: api, SpeechRecognition: SpeechStub });
  new Function("window", "document", "performance", code)(overlayWindow, doc, performance);
  await Promise.resolve();
  return {
    api, update, overlayWindow,
    draft: doc.querySelector<HTMLTextAreaElement>("#draft")!,
    button: (id: string) => doc.querySelector<HTMLButtonElement>("#" + id)!,
    status: doc.querySelector("#status")!,
    reply: doc.querySelector("#reply")!,
  };
}
afterEach(() => vi.restoreAllMocks());

it("won’t send commands while PC control is off or while another task owns the app", async () => {
  const view = await setup(false);
  view.draft.value = "Write a note";
  view.draft.dispatchEvent(new Event("input"));
  expect(view.button("send").disabled).toBe(true);
  expect(view.button("mic").hidden).toBe(true);
  view.button("setup").click();
  expect(view.api.setup).toHaveBeenCalledOnce();
  view.update({ enabled: true, blocked: true });
  expect(view.button("send").disabled).toBe(true);
});

it("presents steering and approval status, then forwards only on explicit click", async () => {
  const view = await setup();
  view.update({ enabled: true, running: true, pending: true, reply: "<b>Text only</b>" });
  expect(view.button("send").textContent).toBe("Steer");
  expect(view.status.textContent).toMatch(/approval/);
  expect(view.reply.textContent).toBe("<b>Text only</b>");
  expect(view.reply.querySelector("b")).toBeNull();
  view.button("review").click();
  expect(view.api.review).toHaveBeenCalledOnce();
  view.draft.value = "Use the other app";
  view.draft.dispatchEvent(new Event("input"));
  view.button("send").click();
  expect(view.api.send).toHaveBeenCalledExactlyOnceWith("Use the other app");
});

it("dictates to draft only and revokes late callbacks on focus loss", async () => {
  const view = await setup();
  expect(SpeechStub.current).toBeUndefined();
  view.button("mic").click();
  const speech = SpeechStub.current as SpeechStub | undefined;
  if (!speech?.onresult) throw new Error("Speech did not start");
  const result = speech.onresult;
  result({ results: [{ isFinal: true, 0: { transcript: "Inspect Notepad" } }] });
  expect(view.draft.value).toBe("Inspect Notepad");
  expect(view.api.send).not.toHaveBeenCalled();
  view.overlayWindow.dispatchEvent(new Event("blur"));
  expect(speech.abort).toHaveBeenCalledOnce();
  result({ results: [{ isFinal: true, 0: { transcript: "Ignored" } }] });
  expect(view.draft.value).toBe("Inspect Notepad");
  expect(view.api.send).not.toHaveBeenCalled();
  view.button("stop").click();
  expect(view.api.stop).toHaveBeenCalledOnce();
});
