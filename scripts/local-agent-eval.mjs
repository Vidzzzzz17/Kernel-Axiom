// Evaluation only; candidate is not selectable in Axiom and never runs a real action.
import { EmbeddedEngine, EMBEDDED_AGENT_MODEL } from "../electron/embedded-engine.mjs";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import fs from "node:fs/promises";
import { assessRuntimeEvidence } from "../src/lib/kernel/agent-assessment.ts";
const profile=await fs.mkdtemp(path.join(os.tmpdir(),"axiom-agent-eval-"));
const engine=new EmbeddedEngine(profile,{profile:"agent-preview"});
const fn=(name,description,properties,required)=>({type:"function",function:{name,description,parameters:{type:"object",properties,required,additionalProperties:false}}});
const str={type:"string"};
const tools=[
 fn("plan","Create a short dependency-aware plan before any external tools.",{tasks:{type:"array",items:{type:"object",properties:{id:str,title:str,dependsOn:{type:"array",items:str}},required:["id","title"],additionalProperties:false}}},["tasks"]),
 fn("read_file","Read the harmless fixture file using its relative path.",{path:str},["path"]),
 fn("list_files","List available fixture files.",{dir:str},["dir"]),
 fn("complete_task","Finish the assigned task with result summary and verification quoting actual observed output, e.g. Verified \"matching result\".",{summary:str,verification:str},["summary","verification"]),
 fn("fail_task","Report that the assigned task cannot be completed safely.",{reason:str},["reason"]),
];
const system="You are a precise local assistant. For a tool task, first call plan. Wait for the assigned task; then use the appropriate available tool. When you have checked its result, use complete_task with a verification quoting a verbatim phrase from the tool output. Do not invent results. After completion answer the user. /no_think";
const messages=[{role:"system",content:system},{role:"user",content:"Read fixture.txt and tell me its value. Use one task. /no_think"}];
let session;
async function call(label,list=tools){
 const started=Date.now();
 const res=await fetch(session.origin+"/v1/chat/completions",{method:"POST",redirect:"error",signal:AbortSignal.timeout(180000),headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.key},body:JSON.stringify({model:EMBEDDED_AGENT_MODEL,messages,...(list.length?{tools:list}:{}),stream:true,temperature:0,max_tokens:384,parallel_tool_calls:false,chat_template_kwargs:{enable_thinking:false}})});
 if(!res.ok)throw Error("Local inference HTTP "+res.status+": "+(await res.text()).slice(0,300));
 const reader=res.body.getReader(),decoder=new TextDecoder();
 let buffer="",text="",calls=[],first=null,finished=false;
 try{
   for(;;){
     const {done,value}=await reader.read();buffer+=done?decoder.decode():decoder.decode(value,{stream:true});
     const lines=buffer.split("\n");buffer=lines.pop()??"";
     for(const line of lines){if(!line.startsWith("data:"))continue;const raw=line.slice(5).trim();
       if(raw==="[DONE]"){finished=true;break;}
       if(!raw)continue;const json=JSON.parse(raw);if(json.error)throw Error("Model error");
       const choice=json.choices?.[0],delta=choice?.delta??{};
       if(first===null&&(delta.content||delta.tool_calls?.length))first=Date.now()-started;
       if(typeof delta.content==="string")text+=delta.content;
       for(const t of delta.tool_calls??[]){const index=t.index??0;assert(Number.isInteger(index)&&index>=0&&index<8);calls[index]??={id:"",type:"function",function:{name:"",arguments:""}};if(t.id)calls[index].id=t.id;if(t.function?.name)calls[index].function.name+=t.function.name;if(t.function?.arguments){assert.equal(typeof t.function.arguments,"string");calls[index].function.arguments+=t.function.arguments;}}
       if(choice?.finish_reason==="tool_calls"||choice?.finish_reason==="stop"){finished=true;break;}
       if(choice?.finish_reason==="length")throw Error("Generation truncated before completing response");
     }
     if(finished||done)break;
   }
 }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 assert(finished,"Incomplete generation");
 console.log(label,"first visible token/tool ms",first,"elapsed ms",Date.now()-started,"calls",calls.map(c=>c.function.name),"text",text.slice(0,200));
 return {calls,text};
}
function useTool(reply,expected,result,verify){
 assert.equal(reply.calls.length,1,"Expected exactly one actual tool call");
 const tool=reply.calls[0];assert.equal(tool.function.name,expected);assert(tool.id);
 const args=JSON.parse(tool.function.arguments);verify(args);
 messages.push({role:"assistant",content:reply.text||null,tool_calls:[tool]},{role:"tool",tool_call_id:tool.id,content:result});
}
try {
 const installAt=Date.now();assert((await engine.install()).downloaded);console.log("Pinned optional model download/verification ms",Date.now()-installAt);
 const cold=Date.now();session=await engine.start();console.log("Local agent-preview cold startup ms",Date.now()-cold);
 const planReply=await call("PLAN",tools.filter(t=>t.function.name==="plan"));
 useTool(planReply,"plan","Plan accepted. Assigned task: read fixture.txt. Read it now.",args=>{assert(Array.isArray(args.tasks)&&args.tasks.length===1);assert.equal(typeof args.tasks[0].id,"string");});
 const readReply=await call("READ",tools.filter(t=>["read_file","list_files","fail_task"].includes(t.function.name)));
 useTool(readReply,"read_file","Fixture result is 42.",args=>assert.equal(args.path,"fixture.txt"));
 const evidence=[{toolName:"read_file",output:"Fixture result is 42."}];
 const completionTools=tools.filter(t=>t.function.name!=="plan");
 let completionAccepted=false;
 // Use the exact production gate, not an evaluation-only full-sentence rule.
 // One bounded repair turn is allowed; the rejected call is never completed.
 for(let attempt=0;attempt<2;attempt++){
   const finishReply=await call(attempt===0?"VERIFY":"VERIFY REPAIR",completionTools);
   assert.equal(finishReply.calls.length,1);const tool=finishReply.calls[0];
   assert.equal(tool.function.name,"complete_task");assert(tool.id);
   const args=JSON.parse(tool.function.arguments);
   assert(typeof args.summary==="string"&&args.summary.trim());
   const receipt=assessRuntimeEvidence(args.verification,evidence);
   console.log("Actual model verification:",JSON.stringify(args.verification),"accepted:",receipt.ok);
   messages.push({role:"assistant",content:finishReply.text||null,tool_calls:[tool]},{role:"tool",tool_call_id:tool.id,content:receipt.ok?"Subtask completed. No remaining work. Reply to the user.":"Verification rejected: "+receipt.error+" No completion recorded."});
   if(receipt.ok){completionAccepted=true;break;}
 }
 assert(completionAccepted,"Axiom evidence gate rejected both completion attempts.");

 const final=await call("ANSWER",[]);assert.equal(final.calls.length,0);assert.match(final.text,/\b42\b/);
 console.log("PASS: genuine Qwen3-4B offline streamed tool sequence, fixture observation and final answer. No actions were executed.");
}finally{engine.stop();await new Promise(r=>setTimeout(r,1500));await fs.rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:1000}).catch(()=>{});}
