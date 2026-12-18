import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "@/lib/kernel/db";
import { PROVIDER_PRESETS, friendlyMessage, discoverLocalOllama, streamChat } from "@/lib/kernel/modelClient";
import { normalizeProviderSettings, localOllamaPort } from "@/lib/kernel/providerSettings";

afterEach(()=>vi.unstubAllGlobals());

describe("Default model", () => {
  it("migrates retired anonymous provider only to local with the exact CPU model", () => {
    const result=normalizeProviderSettings({...DEFAULT_SETTINGS,provider:"opensource",baseUrl:"https://text.pollinations.ai/openai",model:"mistral"});
    expect(result.provider).toBe("ollama");expect(result.model).toBe("qwen3.5:2b-q4_K_M");
    expect(result.baseUrl).toBe("http://127.0.0.1:11434/v1");
    expect(normalizeProviderSettings({...DEFAULT_SETTINGS,provider:"openrouterfree"}).provider).toBe("openrouterfree");
  });
  it("starts on local model without an API key", () => {
    expect(DEFAULT_SETTINGS.provider).toBe("ollama");
    expect(PROVIDER_PRESETS.ollama.needsKey).toBe(false);
    expect(DEFAULT_SETTINGS.baseUrl).toBe(PROVIDER_PRESETS.ollama.baseUrl);
  });
  it("allows only strict loopback origins in the native bridge",()=>{
    expect(localOllamaPort("http://127.0.0.1:11435/v1")).toBe("11435");
    for(const url of ["https://127.0.0.1:11434/v1","http://evil.example:11434/v1","http://localhost:123/v1","http://localhost:11434/v1?u=x","http://user@localhost:11434/v1"])expect(localOllamaPort(url)).toBeNull();
  });
  it("has actionable missing-model and retired provider messages",()=>{
    expect(friendlyMessage("ollama",404,"raw")).toContain("not installed");
    expect(friendlyMessage("opensource",402,"raw")).toContain("Local Ollama");
    expect(friendlyMessage("kernel",402,"raw")).toContain("credits");
  });
  it("discovers the exact installed model on 11435 when 11434 is empty",async()=>{
    const fetcher=vi.fn(async (url:string)=>Response.json({models:url.includes("11435")?[{name:DEFAULT_SETTINGS.model}]:[]}));
    vi.stubGlobal("fetch",fetcher);
    const local=await discoverLocalOllama(DEFAULT_SETTINGS.baseUrl,DEFAULT_SETTINGS.model);
    expect(local.baseUrl).toContain("11435");expect(local.models).toEqual([DEFAULT_SETTINGS.model]);expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("does not pretend a connected model when all local ports are empty",async()=>{
    vi.stubGlobal("fetch",vi.fn(async()=>Response.json({models:[]})));
    await expect(discoverLocalOllama(DEFAULT_SETTINGS.baseUrl,DEFAULT_SETTINGS.model)).rejects.toThrow("no models");
  });
  it("streams an actual reply frame even without a trailing newline and no tools",async()=>{
    const reqs:Record<string,unknown>[]=[];
    vi.stubGlobal("fetch",vi.fn(async (url:string,init?:RequestInit)=>{
      if(url.endsWith("/api/tags"))return Response.json({models:[{name:DEFAULT_SETTINGS.model}]});
      reqs.push(JSON.parse(String(init?.body)));
      expect(new Headers(init?.headers).has("Authorization")).toBe(false);
      return new Response('data: {"choices":[{"delta":{"content":"42"}}]}',{headers:{"Content-Type":"text/event-stream"}});
    }));
    const onToken=vi.fn();
    const result=await streamChat({settings:DEFAULT_SETTINGS,messages:[{role:"user",content:"17+25"}],onToken});
    expect(result.text).toBe("42");expect(onToken).toHaveBeenCalledWith("42");
    expect(reqs[0]).not.toHaveProperty("tools");
  });
  it("supports JSON responses and refuses a fake answer on missing installed model",async()=>{
    vi.stubGlobal("fetch",vi.fn(async (url:string)=>url.endsWith("/api/tags")?Response.json({models:[{name:DEFAULT_SETTINGS.model}]}):Response.json({choices:[{message:{content:"Real text response"}}]})));
    expect((await streamChat({settings:DEFAULT_SETTINGS,messages:[{role:"user",content:"Question"}],onToken:()=>undefined})).text).toBe("Real text response");
    vi.stubGlobal("fetch",vi.fn(async()=>Response.json({models:[{name:"different"}]})));
    await expect(streamChat({settings:DEFAULT_SETTINGS,messages:[{role:"user",content:"Question"}],onToken:()=>undefined})).rejects.toThrow("not installed");
  });
  it("uses a fixed native-only local text route and refuses tool requests",async()=>{
    vi.stubGlobal("kernel",{embedded:{}});
    const fetcher=vi.fn(async (url:string,init?:RequestInit)=>{expect(url).toBe("/api/local-embedded/chat/completions");expect(JSON.parse(String(init?.body)).model).toBe(PROVIDER_PRESETS.embedded.model);expect(new Headers(init?.headers).has("Authorization")).toBe(false);return new Response('data: {"choices":[{"delta":{"content":"4"}}]}',{headers:{"Content-Type":"text/event-stream"}});});
    vi.stubGlobal("fetch",fetcher);
    const opts={settings:{...DEFAULT_SETTINGS,provider:"embedded" as const,baseUrl:"https://example.com",model:"wrong"},messages:[{role:"user" as const,content:"2+2"}],onToken:()=>undefined};
    expect((await streamChat(opts)).text).toBe("4");
    await expect(streamChat({...opts,tools:[{type:"function",function:{name:"test",description:"test",parameters:{}}}]})).rejects.toThrow("cannot use tools");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("stops on DONE even when the provider leaves the connection open", async()=>{
    const cancel=vi.fn();
    const stream=new ReadableStream<Uint8Array>({
      start(controller){controller.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"42"}}]}\n\ndata: [DONE]\n\n'));},
      cancel,
    });
    vi.stubGlobal("fetch",vi.fn(async(url:string)=>url.endsWith("/api/tags")?Response.json({models:[{name:DEFAULT_SETTINGS.model}]}):new Response(stream,{headers:{"Content-Type":"text/event-stream"}})));
    const result=await streamChat({settings:DEFAULT_SETTINGS,messages:[{role:"user",content:"17+25"}],onToken:()=>undefined});
    expect(result.text).toBe("42");expect(cancel).toHaveBeenCalledOnce();
  });
  it("honors terminal stop and tool choices without waiting for DONE or EOF", async()=>{
    const frame=(d:object)=>"data: "+JSON.stringify(d)+"\n\n";
    const opts={settings:DEFAULT_SETTINGS,messages:[{role:"user" as const,content:"Inspect"}],onToken:()=>undefined};
    for(const [choice,expected] of [
      [{delta:{content:"Finished"},finish_reason:"stop"},{text:"Finished",toolCalls:[]}],
      [{delta:{tool_calls:[{index:0,id:"one",function:{name:"computer_inspect",arguments:"{}"}}]},finish_reason:"tool_calls"},{text:"",toolCalls:[{id:"one",type:"function",function:{name:"computer_inspect",arguments:"{}"}}]}],
    ] as const){
      const cancel=vi.fn();
      const stream=new ReadableStream<Uint8Array>({start(controller){controller.enqueue(new TextEncoder().encode(frame({choices:[choice]})));},cancel});
      vi.stubGlobal("fetch",vi.fn(async(url:string)=>url.endsWith("/api/tags")?Response.json({models:[{name:DEFAULT_SETTINGS.model}]}):new Response(stream,{headers:{"Content-Type":"text/event-stream"}})));
      expect(await streamChat(opts)).toEqual(expected);
      expect(cancel).toHaveBeenCalledOnce();
    }
  });
  it("rejects an invalid terminal tool choice without waiting for EOF",async()=>{
    const data="data: "+JSON.stringify({choices:[{delta:{tool_calls:[{index:0,id:"one",function:{name:"computer_inspect",arguments:"{"}}]},finish_reason:"tool_calls"}]})+"\n\n";
    const stream=new ReadableStream<Uint8Array>({start(controller){controller.enqueue(new TextEncoder().encode(data));}});
    vi.stubGlobal("fetch",vi.fn(async(url:string)=>url.endsWith("/api/tags")?Response.json({models:[{name:DEFAULT_SETTINGS.model}]}):new Response(stream,{headers:{"Content-Type":"text/event-stream"}})));
    await expect(streamChat({settings:DEFAULT_SETTINGS,messages:[{role:"user",content:"Inspect"}],onToken:()=>undefined})).rejects.toThrow("did not complete valid tool requests");
  });
  it("discards incomplete tool-call streams instead of returning executable prefixes",async()=>{
    const frame=(d:object)=>"data: "+JSON.stringify(d)+"\n\n";
    const toolFrame=frame({choices:[{delta:{tool_calls:[{index:0,id:"one",function:{name:"computer_inspect",arguments:'{"windowId":"123"}'}}]}}]});
    let response=toolFrame;
    vi.stubGlobal("fetch",vi.fn(async(url:string)=>url.endsWith("/api/tags")?Response.json({models:[{name:DEFAULT_SETTINGS.model}]}):new Response(response,{headers:{"Content-Type":"text/event-stream"}})));
    const opts={settings:DEFAULT_SETTINGS,messages:[{role:"user" as const,content:"Inspect"}],onToken:()=>undefined};
    await expect(streamChat(opts)).rejects.toThrow("did not complete valid tool requests");
    response=toolFrame+frame({choices:[{delta:{},finish_reason:"tool_calls"}]})+"data: [DONE]\n\n";
    expect((await streamChat(opts)).toolCalls).toEqual([{id:"one",type:"function",function:{name:"computer_inspect",arguments:'{"windowId":"123"}'}}]);
    response=toolFrame+"data: not-json\n\ndata: [DONE]\n\n";
    await expect(streamChat(opts)).rejects.toThrow("invalid stream frame");
    response=toolFrame+frame({choices:[{delta:{tool_calls:[{index:0,function:{arguments:"{"}}]}}]})+"data: [DONE]\n\n";
    await expect(streamChat(opts)).rejects.toThrow("did not complete valid tool requests");
  });
  it("rejects an entire JSON tool batch if any call is incomplete or duplicates an id",async()=>{
    const call={id:"one",type:"function",function:{name:"computer_inspect",arguments:'{"windowId":"123"}'}};
    let response: unknown = [call];
    let finish_reason="tool_calls";
    vi.stubGlobal("fetch",vi.fn(async(url:string)=>url.endsWith("/api/tags")?Response.json({models:[{name:DEFAULT_SETTINGS.model}]}):Response.json({choices:[{message:{content:null,tool_calls:response},finish_reason}]})));
    const opts={settings:DEFAULT_SETTINGS,messages:[{role:"user" as const,content:"Inspect"}],onToken:()=>undefined};
    expect((await streamChat(opts)).toolCalls).toEqual([call]);
    for(const invalid of [null,{...call,id:""},{...call,id:"two",function:{...call.function,arguments:"[]"}},{...call,id:"two",function:{...call.function,arguments:"{"}},call]){
      response=[call,invalid];
      await expect(streamChat(opts)).rejects.toThrow("did not complete valid tool requests");
    }
    response=[call];finish_reason="length";
    await expect(streamChat(opts)).rejects.toThrow("did not complete valid tool requests");
  });
  it("refuses duplicate identifiers across completed streamed calls",async()=>{
    const calls=[0,1].map(index=>({index,id:"one",function:{name:"computer_inspect",arguments:"{}"}}));
    const body="data: "+JSON.stringify({choices:[{delta:{tool_calls:calls},finish_reason:"tool_calls"}]})+"\n\ndata: [DONE]\n\n";
    vi.stubGlobal("fetch",vi.fn(async(url:string)=>url.endsWith("/api/tags")?Response.json({models:[{name:DEFAULT_SETTINGS.model}]}):new Response(body,{headers:{"Content-Type":"text/event-stream"}})));
    await expect(streamChat({settings:DEFAULT_SETTINGS,messages:[{role:"user",content:"Inspect"}],onToken:()=>undefined})).rejects.toThrow("did not complete valid tool requests");
  });
  it("offers an explicit free-model OpenRouter connection",()=>expect(PROVIDER_PRESETS.openrouterfree.model.endsWith(":free")).toBe(true));
});
