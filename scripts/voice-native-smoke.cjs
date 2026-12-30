// CI only: actual Windows local recognition of fresh in-memory synthetic speech.
const {spawn,spawnSync}=require("node:child_process");
const {randomUUID}=require("node:crypto");
const readline=require("node:readline");
const path=require("node:path");
const assert=require("node:assert/strict");
const exe=path.join(process.env.SystemRoot||"C:\\Windows","System32","WindowsPowerShell","v1.0","powershell.exe");
const args=["-NoLogo","-NoProfile","-NonInteractive","-ExecutionPolicy","Bypass","-File",path.resolve("release/win-unpacked/resources/app.asar.unpacked/dist-electron/voice-recognition.ps1"),"-SelfTest"];
(async()=>{
 const start=Date.now();
 const r=spawnSync(exe,args,{encoding:"utf8",timeout:20000,windowsHide:true});
 if(r.error)throw r.error;
 assert.equal(r.status,0,r.stderr);
 const result=JSON.parse(r.stdout.trim());
 if(result.status==="unavailable"){console.log("Windows speech self-test UNAVAILABLE: runner lacks installed English recognizer/voice; physical microphone unverified.");return;}
 assert.equal(result.status,"recognized",r.stderr||r.stdout);assert.match(result.text,/^stop task[.!]?$/i);
 console.log("PASS: actual Windows offline speech recognized a synthetic command; elapsed ms:",Date.now()-start,"confidence:",result.confidence);
 const coldStart=Date.now();
 const child=spawn(exe,[...args,"-Worker"],{windowsHide:true,stdio:"pipe"});
 const lines=readline.createInterface({input:child.stdout});
 let stderr="",pending=null,unsolicited=false;
 child.stderr.on("data",d=>stderr+=String(d));
 lines.on("line",line=>{
   if(!pending){unsolicited=true;return;}
   const p=pending;pending=null;clearTimeout(p.timer);
   try{const envelope=JSON.parse(line);assert.equal(envelope.id,p.id);if(envelope.error)throw Error(envelope.error+" "+stderr);p.resolve(JSON.parse(envelope.payload));}
   catch(e){p.reject(e);}
 });
 child.on("error",e=>{if(pending){clearTimeout(pending.timer);pending.reject(e);pending=null;}});
 const closed=new Promise(resolve=>child.once("close",code=>{if(pending){clearTimeout(pending.timer);pending.reject(Error("Voice worker closed: "+stderr));pending=null;}resolve(code);}));
 const command=()=>new Promise((resolve,reject)=>{
   assert(!pending);const id=randomUUID();
   const timer=setTimeout(()=>{pending=null;child.kill();reject(Error("Voice worker timeout: "+stderr));},15000);
   pending={id,resolve,reject,timer};
   child.stdin.write(JSON.stringify({id,request:{action:"recognize"}})+"\n");
 });
 try{
   const cold=await command();assert.equal(cold.status,"recognized",stderr);assert.match(cold.text,/^stop task[.!]?$/i);
   console.log("PASS: warm-capable voice worker cold synthetic command ms:",Date.now()-coldStart,"confidence:",cold.confidence);
   // No background capture/result; subsequent requests must recognize fresh audio,
   // not return the previous cached transcript.
   await new Promise(resolve=>setTimeout(resolve,150));
   assert.equal(unsolicited,false);
   const warm=[];
   for(const expected of [/^cancel task[.!]?$/i,/^stop axiom[.!]?$/i]){
     const at=Date.now();const next=await command();
     assert.equal(next.status,"recognized",stderr);assert.match(next.text,expected);warm.push(Date.now()-at);
   }
   console.log("PASS: warm voice worker recognized distinct fresh synthetic commands; elapsed ms:",JSON.stringify(warm));
   assert.equal(unsolicited,false);
   child.stdin.end();assert.equal(await closed,0,stderr);
 }finally{if(child.exitCode===null)child.kill();lines.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
