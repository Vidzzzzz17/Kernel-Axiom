import { afterEach, describe, expect, it, vi } from "vitest";
import { streamChat } from "./modelClient";
import type { Settings } from "./types";

describe("multimodal model messages", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("preserves approved image content in the OpenAI-compatible request", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(
      `data: ${JSON.stringify({ choices: [{ delta: { content: "I can see the window." } }] })}\n\ndata: [DONE]\n\n`,
      { status: 200, headers: { "Content-Type": "text/event-stream" } },
    ));
    vi.stubGlobal("fetch", fetchMock);
    const settings: Settings = {
      id: "settings", onboarded: true, provider: "opensource",
      baseUrl: "https://example.test/v1", model: "vision-test",
    };
    const image = { type: "image_url" as const, image_url: { url: "data:image/jpeg;base64,ZmFrZQ==", detail: "high" as const } };
    const result = await streamChat({
      settings,
      messages: [
        { role: "system", content: "Inspect this approved screenshot." },
        { role: "user", content: [{ type: "text", text: "What is visible?" }, image] },
      ],
      onToken: () => undefined,
    });
    expect(result.text).toBe("I can see the window.");
    const body = JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string);
    expect(body.messages[1].content[1]).toEqual(image);
  });
});

describe("terminal stream latency",()=>{
  const settings: Settings={id:"settings",onboarded:true,provider:"opensource",baseUrl:"/api/opensource",model:"openai-fast"};
  const request=()=>streamChat({settings,messages:[{role:"user",content:"Test"}],onToken:()=>undefined});
  const frame=(choice:unknown)=>"data: "+JSON.stringify({choices:[choice]})+"\n\n";
  afterEach(()=>vi.unstubAllGlobals());
  it("returns at DONE even when the connection stays open",async()=>{
    const cancel=vi.fn();
    const body=new ReadableStream({start(c){c.enqueue(new TextEncoder().encode(frame({delta:{content:"Ready"}})+"data: [DONE]\n\n"));},cancel});
    vi.stubGlobal("fetch",vi.fn(async()=>new Response(body,{headers:{"Content-Type":"text/event-stream"}})));
    expect((await request()).text).toBe("Ready");
    expect(cancel).toHaveBeenCalledOnce();
  });
  it("returns completed tools without waiting for socket EOF", async()=>{
    const cancel=vi.fn();
    const body=new ReadableStream({start(c){c.enqueue(new TextEncoder().encode(frame({delta:{tool_calls:[{index:0,id:"t1",type:"function",function:{name:"read_file",arguments:'{"path":"a.txt"}'}}]},finish_reason:"tool_calls"})));},cancel});
    vi.stubGlobal("fetch",vi.fn(async()=>new Response(body,{headers:{"Content-Type":"text/event-stream"}})));
    expect((await request()).toolCalls[0]?.function.name).toBe("read_file");
    expect(cancel).toHaveBeenCalledOnce();
  });
  it("rejects the entire malformed tool batch",async()=>{
    const data=frame({delta:{tool_calls:[{index:0,id:"t1",function:{name:"read_file",arguments:'{"path":"a.txt"}'}},{index:1,id:"t2",function:{name:"write_file",arguments:'{"path":'}}]},finish_reason:"tool_calls"});
    vi.stubGlobal("fetch",vi.fn(async()=>new Response(data,{headers:{"Content-Type":"text/event-stream"}})));
    await expect(request()).rejects.toThrow(/did not complete valid tool/);
  });
  it("rejects tool calls before a terminal event",async()=>{
    vi.stubGlobal("fetch",vi.fn(async()=>new Response(frame({delta:{tool_calls:[{index:0,id:"t1",function:{name:"write_file",arguments:'{}'}}]}}),{headers:{"Content-Type":"text/event-stream"}})));
    await expect(request()).rejects.toThrow(/did not complete valid tool/);
  });
});
