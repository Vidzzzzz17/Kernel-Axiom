import { expect, it } from "vitest";
import { bindPort, streamNative, type NativePort } from "./android";
import { readSSE } from "./sse";

function fixture() {
  const sent: string[] = [];
  const port: NativePort = bindPort({
    onmessage: null,
    postMessage: (m) => sent.push(JSON.parse(m).type),
  });
  function reply(id: string, type: string, text = "", status = 200) {
    port.onmessage?.(
      new MessageEvent("message", { data: JSON.stringify({ id, type, text, status }) }),
    );
  }
  return { port, sent, reply };
}
it("preserves fragmented SSE and ignores stale stream IDs", async () => {
  const { port, reply } = fixture();
  const response = streamNative(port, "1", "{}");
  reply("1", "headers");
  reply("2", "chunk", "data: unrelated\n\n");
  reply("1", "chunk", "data: hel");
  reply("1", "chunk", "lo 🌍\r\n\r\ndata: [DONE]\n\n");
  reply("1", "done");
  const events = [];
  for await (const data of readSSE((await response).body!)) events.push(data);
  expect(events).toEqual(["hello 🌍", "[DONE]"]);
});
it("propagates provider status and stops an in-flight native request", async () => {
  const { port, reply, sent } = fixture();
  const busy = streamNative(port, "3", "{}");
  reply("3", "headers", "", 429);
  expect((await busy).status).toBe(429);
  const ctrl = new AbortController();
  const pending = streamNative(port, "4", "{}", ctrl.signal);
  ctrl.abort();
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  expect(sent).toEqual(["chat", "chat", "cancel"]);
});
it("cancels after headers and rejects interrupted streams", async () => {
  const { port, reply, sent } = fixture();
  const first = streamNative(port, "5", "{}");
  reply("5", "headers");
  await (await first).body!.cancel();
  expect(sent).toEqual(["chat", "cancel"]);
  const next = streamNative(port, "6", "{}");
  reply("6", "headers");
  reply("6", "error", "Disconnected");
  await expect((await next).text()).rejects.toThrow("Disconnected");
});
