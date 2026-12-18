import test from "node:test";
import assert from "node:assert/strict";
import { proxyApi } from "./api-proxy.ts";
const remote = "https://kernel-axiom.vercel.app";
test("streams an approved route without forwarding browser credentials", async () => {
  let calls = 0;
  const transport: typeof fetch = async (url, init) => {
    calls++;
    assert.equal(url, remote + "/api/kernel/chat/completions");
    assert.equal(init?.credentials, "omit");
    assert.equal(new Headers(init?.headers).has("Authorization"), false);
    assert.equal(new Headers(init?.headers).has("Cookie"), false);
    assert.equal(new Headers(init?.headers).has("Origin"), false);
    assert.equal(new TextDecoder().decode(init?.body as ArrayBuffer), '{"messages":[]}');
    return new Response("data: hello\n\n", { headers: { "Content-Type": "text/event-stream" } });
  };
  const response = await proxyApi(new Request("app://kernel/api/kernel/chat/completions", { method: "POST", body: '{"messages":[]}', headers: { Authorization: "secret", Cookie: "private" } }), remote, transport);
  assert.equal(calls, 1);
  assert.equal(await response.text(), "data: hello\n\n");
});
test("rejects arbitrary routes, foreign hosts, queries and methods", async () => {
  const transport: typeof fetch = async () => { throw new Error("Must not fetch"); };
  for (const url of ["app://kernel/api/secrets", "app://evil/api/opensource/models", "app://kernel/api/opensource/models?url=http://localhost", "https://kernel/api/opensource/models", "app://kernel/api/kernel/search"]) {
    assert.equal((await proxyApi(new Request(url), remote, transport)).status, 404);
  }
});
test("blocks insecure or credential-bearing upstreams", async () => {
  const transport: typeof fetch = async () => { throw new Error("Must not fetch"); };
  for (const host of ["http://example.com", "https://user:secret@example.com"]) assert.equal((await proxyApi(new Request("app://kernel/api/kernel/fetch", { method: "POST", body: "{}" }), host, transport)).status, 503);
});
test("preserves provider errors and reports network failures", async () => {
  const request = () => new Request("app://kernel/api/kernel/fetch", { method: "POST", body: "{}" });
  assert.equal((await proxyApi(request(), remote, async () => new Response("limited", { status: 429 }))).status, 429);
  assert.equal((await proxyApi(request(), remote, async () => { throw new Error("offline"); })).status, 502);
});
test("retired free provider cannot send conversation data",async()=>{
 const response=await proxyApi(new Request("app://kernel/api/opensource/chat/completions",{method:"POST",body:'{}'}),remote,async()=>{throw Error("Must not fetch")});
 assert.equal(response.status,410);
});
test("fixed desktop local routes discover models and stream to the selected port only",async()=>{
 const response=await proxyApi(new Request("app://kernel/api/local-ollama/11435/tags"),"unconfigured",async (url,init)=>{
   assert.equal(url,"http://127.0.0.1:11435/api/tags");assert.equal(init?.redirect,"error");return Response.json({models:[{name:"qwen3.5:2b-q4_K_M"}]});
 });
 assert.equal(response.status,200);
 const answer=await proxyApi(new Request("app://kernel/api/local-ollama/11435/chat/completions",{method:"POST",body:JSON.stringify({model:"qwen3.5:2b-q4_K_M",messages:[{role:"user",content:"Hello"}]}),headers:{Origin:"app://kernel",Authorization:"secret"}}),"unconfigured",async(url,init)=>{
  assert.equal(url,"http://127.0.0.1:11435/v1/chat/completions");assert.equal(new Headers(init?.headers).has("Origin"),false);assert.equal(new Headers(init?.headers).has("Authorization"),false);
  assert.equal(JSON.parse(String(init?.body)).model,"qwen3.5:2b-q4_K_M");return new Response("data: reply\n\n",{headers:{"Content-Type":"text/event-stream"}});
 });
 assert.equal(await answer.text(),"data: reply\n\n");
 for(const url of ["app://kernel/api/local-ollama/22/tags","app://kernel/api/local-ollama/11435/tags?url=http://else","app://other/api/local-ollama/11434/tags"])assert.equal((await proxyApi(new Request(url),remote,async()=>{throw Error("Must not fetch")})).status,404);
});
