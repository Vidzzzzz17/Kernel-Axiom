import { expect, it, vi } from "vitest";
import { findLocalVision, guideFromFrame, screenQuestion, ScreenConversation } from "./screen-guide";
const jpeg = "/9j/" + "A".repeat(32);
const response = (data: object) => new Response(JSON.stringify(data));

it("validates input and limits inline image data", () => {
  expect(screenQuestion("  What is this? ", jpeg)).toEqual({ question: "What is this?", jpeg });
  expect(() => screenQuestion("where?", "https://example.com/image.jpg")).toThrow();
  expect(() => screenQuestion(" ", jpeg)).toThrow();
  expect(() => screenQuestion("where?", "/9j/" + "A".repeat(800_000))).toThrow();
});

it("sends the image only to fixed loopback Ollama, with no tools or redirect", async () => {
  const request = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(response({ capabilities: ["vision"] }))
    .mockResolvedValueOnce(new Response('{"message":{"content":"A "}}\n{"message":{"content":"button"}}\n{"done":true}\n'));
  const emit = vi.fn();
  const signal = new AbortController().signal;
  await expect(guideFromFrame("where?", jpeg, signal, emit, request)).resolves.toBe("A button");
  expect(request.mock.calls.map(([url]) => url)).toEqual([
    "http://127.0.0.1:11434/api/show", "http://127.0.0.1:11434/api/chat",
  ]);
  expect(request.mock.calls.every(([, options]) => options?.redirect === "error" && options.signal instanceof AbortSignal)).toBe(true);
  expect(request.mock.calls[1]?.[1]?.signal).toBe(signal);
  const sent = JSON.parse(String(request.mock.calls[1]?.[1]?.body));
  expect(sent).not.toHaveProperty("tools");
  expect(sent.messages.at(-1)).toEqual({ role: "user", content: "where?", images: [jpeg] });
  expect(emit.mock.calls.flat()).toEqual(["A ", "button"]);
});

it.each([{ capabilities: [] }, { capabilities: ["vision"], remote_host: "example.org" }])("does not send frames to nonlocal or nonvision models", async data => {
  const request = vi.fn<typeof fetch>().mockImplementation(async () => response(data));
  await expect(guideFromFrame("where?", jpeg, new AbortController().signal, vi.fn(), request)).rejects.toThrow("local vision");
  expect(request).toHaveBeenCalledTimes(6);
  expect(request.mock.calls.every(([url, opts]) => String(url).endsWith("/api/show") && !String(opts?.body).includes(jpeg))).toBe(true);
});

it("never sends the image after an in-flight stop", async () => {
  const task = new AbortController();
  const request = vi.fn<typeof fetch>().mockImplementationOnce(async () => {
    task.abort();
    return response({ capabilities: ["vision"] });
  });
  await expect(guideFromFrame("where?", jpeg, task.signal, vi.fn(), request)).rejects.toThrow();
  expect(request).toHaveBeenCalledOnce();
});

it("retains only two bounded text exchanges for one sharing session", () => {
  const thread = new ScreenConversation();
  thread.remember("older question", "older answer");
  thread.remember("  " + "x".repeat(1200), "y".repeat(4000));
  thread.remember("How do I open it?", "Choose File.");
  expect(thread.snapshot()).toEqual([
    { question: "x".repeat(480), answer: "y".repeat(720) },
    { question: "How do I open it?", answer: "Choose File." },
  ]);
  expect(new ScreenConversation().snapshot()).toEqual([]);
});

it.each(["ask", "point", "watch"] as const)("sends one fresh frame and scopes conversation context in %s", async mode => {
  const thread = new ScreenConversation();
  thread.remember("What is open?", "Notepad.");
  const request = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(response({ capabilities: ["vision"] }))
    .mockResolvedValueOnce(new Response('{"message":{"content":"Use File."},"done":true}\n'));
  await guideFromFrame("Where is its menu?", jpeg, new AbortController().signal, vi.fn(), request, mode, thread.snapshot());
  const { messages } = JSON.parse(String(request.mock.calls[1]?.[1]?.body));
  expect(messages.slice(1, -1)).toEqual(mode === "watch" ? [] : [
    { role: "user", content: "What is open?" }, { role: "assistant", content: "Notepad." },
  ]);
  expect(messages.flatMap((message: { images?: string[] }) => message.images || [])).toEqual([jpeg]);
  expect(messages.at(-1).content).toBe("Where is its menu?");
});

it("checks a visible condition with a structured local reply and no streamed JSON", async () => {
  const result = JSON.stringify({ matched: true, text: "The export says Complete." });
  const request = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(response({ capabilities: ["vision"] }))
    .mockResolvedValueOnce(new Response(JSON.stringify({ message: { content: result }, done: true })));
  const emit = vi.fn();
  await expect(guideFromFrame("Export says Complete", jpeg, new AbortController().signal, emit, request,
    "watch-until", [{ question: "Old question", answer: "Old answer" }])).resolves.toBe(result);
  expect(emit).not.toHaveBeenCalled();
  const sent = JSON.parse(String(request.mock.calls[1]?.[1]?.body));
  expect(sent.format.properties.matched).toEqual({ type: "boolean" });
  expect(sent.messages).toHaveLength(2);
  expect(sent.messages[1].images).toEqual([jpeg]);
});

it("discovers installed local 11435 Qwen vision tag after empty default service",async()=>{
 const request=vi.fn<typeof fetch>()
   .mockResolvedValueOnce(new Response("",{status:404}))
   .mockResolvedValueOnce(response({capabilities:["vision","tools"]}))
   .mockResolvedValueOnce(new Response('{"message":{"content":"Local answer"},"done":true}\n'));
 await expect(guideFromFrame("camera?",jpeg,new AbortController().signal,vi.fn(),request)).resolves.toBe("Local answer");
 expect(request.mock.calls.map(([url])=>url)).toEqual(["http://127.0.0.1:11434/api/show","http://127.0.0.1:11435/api/show","http://127.0.0.1:11435/api/chat"]);
 expect(request.mock.calls.slice(0,2).every(([,opt])=>!String(opt?.body).includes(jpeg))).toBe(true);
 expect(JSON.parse(String(request.mock.calls[2]?.[1]?.body)).model).toBe("qwen3.5:2b-q4_K_M");
});

it.each([{ capabilities: ["completion"] }, { capabilities: ["vision"], details: { remote_model: "cloud" } }, { serviceError: true }])("skips incompatible or unavailable earlier aliases to reach a confirmed local model: %j", async wrong => {
  const bad = "serviceError" in wrong ? new Response("", { status: 503 }) : response(wrong);
  const request = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(bad)
    .mockResolvedValueOnce(response({ capabilities: ["vision"] }));
  await expect(findLocalVision(new AbortController().signal, request)).resolves.toEqual({ port: 11435, model: "qwen3.5:2b-q4_K_M" });
  expect(request.mock.calls.map(([url]) => url)).toEqual(["http://127.0.0.1:11434/api/show", "http://127.0.0.1:11435/api/show"]);
  expect(request.mock.calls.every(([, opts]) => opts?.redirect === "error" && Object.keys(JSON.parse(String(opts.body))).join(",") === "model")).toBe(true);
});
it("rechecks capability before sending a frame and avoids every incompatible alias", async () => {
  const request = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(response({ capabilities: ["completion"] }))
    .mockResolvedValueOnce(response({ capabilities: ["vision"] }))
    .mockResolvedValueOnce(new Response('{"message":{"content":"One local frame"},"done":true}\n'));
  await expect(guideFromFrame("where?", jpeg, new AbortController().signal, vi.fn(), request)).resolves.toBe("One local frame");
  expect(request.mock.calls.map(([url]) => url)).toEqual(["http://127.0.0.1:11434/api/show", "http://127.0.0.1:11435/api/show", "http://127.0.0.1:11435/api/chat"]);
  expect(request.mock.calls.slice(0,2).every(([,opts])=>!String(opts?.body).includes(jpeg))).toBe(true);
  expect(JSON.parse(String(request.mock.calls[2]?.[1]?.body)).messages.at(-1).images).toEqual([jpeg]);
});
it("readiness check rejects unavailable local services without capturing a frame", async () => {
  const request = vi.fn<typeof fetch>().mockRejectedValue(new Error("unavailable"));
  await expect(findLocalVision(new AbortController().signal, request)).rejects.toThrow("Start Ollama");
  expect(request.mock.calls.every(([url]) => String(url).endsWith("/api/show"))).toBe(true);
});

it("requires terminal completion even at the exact text limit; no truncated answer is accepted", async () => {
  for (const tail of ["", '\n{"done":true}\n']) {
    const request = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(response({capabilities:["vision"]}))
      .mockResolvedValueOnce(new Response(JSON.stringify({message:{content:"x".repeat(4000)}})+tail));
    const answer = guideFromFrame("where?", jpeg, new AbortController().signal, vi.fn(), request);
    if (tail) await expect(answer).resolves.toHaveLength(4000);
    else await expect(answer).rejects.toThrow("did not finish");
  }
});
it("rejects oversized model output even if a terminal marker follows", async () => {
  const request=vi.fn<typeof fetch>()
    .mockResolvedValueOnce(response({capabilities:["vision"]}))
    .mockResolvedValueOnce(new Response(JSON.stringify({message:{content:"x".repeat(4001)},done:true})));
  const emit=vi.fn();
  await expect(guideFromFrame("where?",jpeg,new AbortController().signal,emit,request)).rejects.toThrow("text limit");
  expect(emit).not.toHaveBeenCalled();
});
it("does not stream partial pointer JSON while a response is incomplete",async()=>{
  const request=vi.fn<typeof fetch>()
    .mockResolvedValueOnce(response({capabilities:["vision"]}))
    .mockResolvedValueOnce(new Response('{"message":{"content":"{partial"}}\n'));
  const emit=vi.fn();
  await expect(guideFromFrame("where?",jpeg,new AbortController().signal,emit,request,"point")).rejects.toThrow("did not finish");
  expect(emit).not.toHaveBeenCalled();
});
it("bounds capability metadata and never uploads a frame to an oversized probe response", async () => {
  const request=vi.fn<typeof fetch>()
    .mockResolvedValueOnce(response({capabilities:["vision"],junk:"x".repeat(512001)}))
    .mockResolvedValueOnce(response({capabilities:["vision"]}))
    .mockResolvedValueOnce(new Response('{"message":{"content":"Local frame"},"done":true}\n'));
  await expect(guideFromFrame("where?",jpeg,new AbortController().signal,vi.fn(),request)).resolves.toBe("Local frame");
  expect(request.mock.calls.slice(0,2).every(([,options])=>!String(options?.body).includes(jpeg))).toBe(true);
  expect(request.mock.calls[2][0]).toBe("http://127.0.0.1:11435/api/chat");
});
