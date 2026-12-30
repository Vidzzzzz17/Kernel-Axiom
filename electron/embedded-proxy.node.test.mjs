import assert from "node:assert/strict";
import { test } from "node:test";
import { EmbeddedEngine, EMBEDDED_MODEL, buildLaunchArgs, hashFile } from "./embedded-engine.mjs";
import { embeddedProxy } from "./embedded-proxy.mjs";
const request=body=>new Request("app://kernel/api/local-embedded/chat/completions",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
const input={model:EMBEDDED_MODEL,stream:true,messages:[{role:"user",content:"Hi"}]};
const endpoint={status:async()=>({downloaded:true}),start:async()=>({origin:"http://127.0.0.1:5678",key:"private-token"})};
test("embedded route is text-only and fixed",async()=>{
  let captured=false;
  for(const data of [{...input,tools:[{}]},{...input,model:"another"},{...input,messages:[{role:"user",content:[{type:"image_url"}]}]}]){
    assert.equal((await embeddedProxy(request(data),endpoint,()=>{throw Error("Unexpected inference")})).status,400);
  }
  const response=await embeddedProxy(request({...input,apiKey:"not-used",url:"https://example.com"}),endpoint,async (url,opts)=>{
    captured=true;assert.equal(url,"http://127.0.0.1:5678/v1/chat/completions");assert.equal(opts.headers.Authorization,"Bearer private-token");assert.deepEqual(JSON.parse(opts.body).messages,input.messages);assert.equal(JSON.parse(opts.body).url,undefined);
    return new Response('data: {"choices":[{"delta":{"content":"hello"}}]}\n\n',{headers:{"Content-Type":"text/event-stream","X-Secret":"private-token"}});
  });
  assert.ok(captured);assert.equal(response.headers.has("X-Secret"),false);assert.ok((await response.text()).includes("hello"));
});
test("no downloads or fallback on ordinary chat",async()=>{
  assert.equal((await embeddedProxy(request(input),{status:async()=>({downloaded:false}),start:()=>{throw Error("Unexpected startup")}})).status,503);
  const engine=new EmbeddedEngine("root",{platform:"linux",arch:"x64"});
  assert.equal(engine.supported,false);assert.equal(engine.root.replaceAll("\\","/"),"root/Substrate/LocalModel/qwen-coder-v1");
  assert.equal(engine.remove,undefined);
  const args=buildLaunchArgs("model",5678,"private-token",4);
  assert.equal(args[args.indexOf("--host")+1],"127.0.0.1");
});

test("candidate profile is fixed, separate and not the default text runtime",()=>{
  const baseline=new EmbeddedEngine("root",{platform:"win32",arch:"x64"});
  const candidate=new EmbeddedEngine("root",{platform:"win32",arch:"x64",profile:"agent-preview"});
  assert.notEqual(baseline.root,candidate.root);
  assert.equal(baseline.modelId,EMBEDDED_MODEL);
  assert.equal(candidate.modelId,"qwen3-4b-q4_k_m");
  assert.throws(()=>new EmbeddedEngine("root",{profile:"arbitrary"}));
  const normal=buildLaunchArgs("model",1,"key",4);
  const agent=buildLaunchArgs("model",1,"key",4,"agent-preview");
  assert(!normal.includes("--jinja"));assert(agent.includes("--jinja"));
  assert.equal(agent[agent.indexOf("--host")+1],"127.0.0.1");
});

test("large buffered hash preserves exact pinned SHA-256 and rejects oversized files",async()=>{
  const {mkdtemp,writeFile,rm}=await import("node:fs/promises");
  const {tmpdir}=await import("node:os");
  const {join}=await import("node:path");
  const {createHash}=await import("node:crypto");
  const dir=await mkdtemp(join(tmpdir(),"axiom-hash-"));
  try{
    const file=join(dir,"fixture.gguf"), data=Buffer.alloc(2*1024*1024+17,0x6a);
    data[data.length-1]=0x55;
    await writeFile(file,data);
    assert.equal(await hashFile(file,data.length),createHash("sha256").update(data).digest("hex"));
    await assert.rejects(hashFile(file,data.length-1),/bounded file/);
    const controller=new AbortController();controller.abort();
    await assert.rejects(hashFile(file,data.length,controller.signal),/abort/i);
  }finally{await rm(dir,{force:true,recursive:true});}
});
