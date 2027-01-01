import { afterEach, describe, expect, it, vi } from "vitest";
import { streamChat } from "./modelClient";
import type { Settings } from "./types";

const settings: Settings = {id:"settings", onboarded:true, provider:"opensource",baseUrl:"/api/opensource",model:"openai-fast"};
const ask = () => streamChat({settings,messages:[{role:"user",content:"Test"}],onToken:()=>undefined});
const frame = (choice:unknown) => "data: "+JSON.stringify({choices:[choice]})+"\n\n";
const tool = {index:0,id:"one",type:"function",function:{name:"connection_check",arguments:"{}"}};

describe("Simple Start chat transport", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("finishes a text reply even if the provider keeps the socket open", async () => {
    const cancel = vi.fn();
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(frame({delta:{content:"Ready"},finish_reason:"stop"})));
      }, cancel,
    });
    vi.stubGlobal("fetch", async () => new Response(body));
    expect((await ask()).text).toBe("Ready");
    expect(cancel).toHaveBeenCalledOnce();
  });
  it("never shows the raw provider error in a conversation", async () => {
    vi.stubGlobal("fetch", async () => new Response('{"error":"private request"}',{status:503}));
    await expect(ask()).rejects.toThrow("The model service is unavailable. Try again later or change connection.");
  });
  it("rejects incomplete or ambiguous tool batches", async () => {
    for (const bad of [{...tool,id:""}, {...tool,type:"unknown"}, {...tool,index:1}, {...tool,function:{name:"connection_check",arguments:"{"}}]) {
      vi.stubGlobal("fetch", async () => new Response(frame({delta:{tool_calls:[bad]},finish_reason:"tool_calls"})));
      await expect(ask()).rejects.toThrow();
    }
    for (const reason of ["stop", "length", "content_filter"]) {
      vi.stubGlobal("fetch", async () => new Response(frame({delta:{tool_calls:[tool]},finish_reason:reason})+"data: [DONE]\n\n"));
      await expect(ask()).rejects.toThrow();
    }
    vi.stubGlobal("fetch", async () => new Response(frame({delta:{tool_calls:[tool]},finish_reason:"tool_calls"})));
    expect((await ask()).toolCalls[0]?.id).toBe("one");
  });
});
