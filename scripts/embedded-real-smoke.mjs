import assert from "node:assert/strict";
import { EmbeddedEngine, EMBEDDED_MODEL } from "../electron/embedded-engine.mjs";
import { embeddedProxy } from "../electron/embedded-proxy.mjs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
const dir=await mkdtemp(path.join(tmpdir(),"axiom-model-smoke-"));
const engine=new EmbeddedEngine(dir);
try{
 const state=await engine.install();
 assert.equal(state.downloaded,true);
 const response=await embeddedProxy(new Request("app://kernel/api/local-embedded/chat/completions",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({model:EMBEDDED_MODEL,stream:true,messages:[{role:"user",content:"What is 2 + 2? Answer using a single digit."}]})}),engine);
 assert.equal(response.status,200);
 const lines=(await response.text()).split("\n").filter(l=>l.startsWith("data: {"));
 const answer=lines.map(l=>JSON.parse(l.slice(6)).choices?.[0]?.delta?.content??"").join("");
 assert.match(answer,/\b4\b/); console.log("Genuine local CPU response:",answer);
}finally{engine.stop();await new Promise(r=>setTimeout(r,1500));await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:1000});}
