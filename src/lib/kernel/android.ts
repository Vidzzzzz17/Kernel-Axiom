// Native messages only exist in the bundled Android build. Other clients use their own transports.
export const android = import.meta.env["VITE_KERNEL_ANDROID"] === "true";

export type NativePort = {
  onmessage: ((event: MessageEvent<string>) => void) | null;
  postMessage: (message: string) => void;
};
type Reply = { id: string; type: string; text: string; status: number };
type Receive = (reply: Reply) => void;
const listeners = new Map<string, Receive>();
let serial = 0;
function port() {
  const bridge = (window as Window & { axiomNative?: NativePort }).axiomNative;
  if (!android || !bridge)
    throw new Error("Android bridge unavailable. Update Android System WebView.");
  return bindPort(bridge);
}

export function bindPort(bridge: NativePort) {
  bridge.onmessage = ({ data }) => {
    const reply: Reply = JSON.parse(data);
    listeners.get(reply.id)?.(reply);
  };
  return bridge;
}

export function listenForShares(
  receive: (text: string) => void,
  resume: () => void,
  brief?: () => void,
) {
  const bridge = port();
  const id = String(++serial);
  listeners.set(id, (reply) =>
    reply.type === "brief" ? brief?.() : reply.type === "resume" ? resume() : receive(reply.text),
  );
  bridge.postMessage(JSON.stringify({ id, type: "ready" }));
  return () => {
    listeners.delete(id);
  };
}

type SpeechAction = "dictate" | "speak" | "quiet";
type WidgetAction = "peek" | "pinWidget" | "alerts" | "brief";

export function nativeAction(
  type: SpeechAction | WidgetAction | "share" | "save" | "localAsk",
  text = "",
): Promise<string> {
  return new Promise((resolve, reject) => {
    const bridge = port();
    const id = String(++serial);
    listeners.set(id, (reply) => {
      listeners.delete(id);
      if (reply.type === "error") reject(new Error(reply.text));
      else resolve(reply.text);
    });
    if (text.length > 4000000) {
      listeners.delete(id);
      reject(new Error("This item is too large to transfer."));
      return;
    }
    try {
      bridge.postMessage(JSON.stringify({ id, type, text }));
    } catch (e) {
      listeners.delete(id);
      reject(e);
    }
  });
}

// Return a standard response so validation, SSE parsing, tool calls and cancellation stay shared.
export function androidChat(body: string, signal?: AbortSignal) {
  return streamNative(port(), String(++serial), body, signal);
}

export function streamNative(
  bridge: NativePort,
  id: string,
  body: string,
  signal?: AbortSignal,
): Promise<Response> {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    if (body.length > 2097152) throw new Error("This conversation is too large. Start a new chat.");
    const encoder = new TextEncoder();
    let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
    const clear = () => {
      listeners.delete(id);
      signal?.removeEventListener("abort", abort);
    };
    const cancel = () => {
      if (!listeners.has(id)) return;
      clear();
      bridge.postMessage(JSON.stringify({ type: "cancel", id }));
    };
    const fail = (reason: unknown) => {
      clear();
      if (controller) controller.error(reason);
      else reject(reason);
    };
    const abort = () => {
      cancel();
      fail(signal?.reason);
    };
    signal?.addEventListener("abort", abort, { once: true });
    listeners.set(id, (reply) => {
      if (reply.type === "headers") {
        if (reply.status !== 200) {
          clear();
          resolve(
            new Response("The free model could not complete the request.", {
              status: reply.status,
            }),
          );
          return;
        }
        const stream = new ReadableStream<Uint8Array>({
          start(c) {
            controller = c;
          },
          cancel,
        });
        resolve(new Response(stream, { headers: { "Content-Type": "text/event-stream" } }));
      } else if (reply.type === "chunk") controller?.enqueue(encoder.encode(reply.text));
      else if (reply.type === "done" && controller) {
        clear();
        controller.close();
      } else fail(new Error(reply.text || "The free model disconnected."));
    });
    try {
      bridge.postMessage(JSON.stringify({ id, type: "chat", text: body }));
    } catch (e) {
      fail(e);
    }
  });
}
