/** Bounded SSE decoding shared by the browser client and server gateway. */
export async function* readSSE(body: ReadableStream<Uint8Array>, signal?: AbortSignal) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let data: string[] = [];
  let frameSize = 0;
  const abort = () => {
    void reader.cancel().catch(() => undefined);
  };
  signal?.addEventListener("abort", abort, { once: true });
  try {
    for (;;) {
      signal?.throwIfAborted();
      const { done, value } = await reader.read();
      signal?.throwIfAborted();
      buffer += decoder.decode(value, { stream: !done });
      if (buffer.length > 262144) throw new Error("Model stream frame exceeds limit.");
      if (done && buffer && !buffer.endsWith("\n")) buffer += "\n";
      let end: number;
      while ((end = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, end).replace(/\r$/, "");
        buffer = buffer.slice(end + 1);
        if (!line) {
          if (data.length) yield data.join("\n");
          data = [];
          frameSize = 0;
        } else if (line.startsWith("data:")) {
          const part = line.slice(5).replace(/^ /, "");
          frameSize += part.length;
          if (frameSize > 262144) throw new Error("Model stream frame exceeds limit.");
          data.push(part);
        }
      }
      if (done) {
        if (data.length) yield data.join("\n");
        break;
      }
    }
  } finally {
    signal?.removeEventListener("abort", abort);
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

