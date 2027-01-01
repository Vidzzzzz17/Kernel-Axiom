// Deterministic model-protocol fixture: exercises the shipped renderer -> agent -> native PC path.
// This is not a benchmark of model reasoning or a live third-party model.
const { _electron: electron } = require("../.smoke-tools/node_modules/playwright");
const path=require("node:path"),fs=require("node:fs"),fsp=require("node:fs/promises"),os=require("node:os");
const {spawn}=require("node:child_process");
const assert=require("node:assert/strict");
const endpoint="https://axiom-fixture.invalid/v1";
const headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"content-type,authorization","Content-Type":"text/event-stream"};
const packet=(delta,finish_reason)=>"data: "+JSON.stringify({choices:[{index:0,delta,finish_reason}]})+"\n\n";
const tool=(name,args,sequence)=>packet({tool_calls:[{index:0,id:"fixture-"+sequence,type:"function",function:{name,arguments:JSON.stringify(args)}}]},"tool_calls");
const answer=(text)=>packet({content:text},"stop");
const plan=()=>({tasks:[{id:"fixture",title:"Verify disposable fixture"}]});
async function traceState(page){
 return page.evaluate(()=>new Promise((resolve,reject)=>{
   const open=indexedDB.open("kernel-axiom");
   open.onerror=()=>reject(open.error);
   open.onsuccess=()=>{
     const db=open.result,tx=db.transaction(["agentTrace","agentActions"],"readonly");
     const traces=tx.objectStore("agentTrace").getAll(),actions=tx.objectStore("agentActions").getAll();
     tx.oncomplete=()=>{db.close();resolve({traces:traces.result,actions:actions.result});};
     tx.onerror=()=>{db.close();reject(tx.error);};
   };
 }));
}
(async()=>{
 const profile=await fsp.mkdtemp(path.join(os.tmpdir(),"axiom-agent-fixture-"));
 let app,page,fixture;
 try{
   app=await electron.launch({executablePath:path.resolve("release/win-unpacked/Kernel Axiom.exe"),args:["--user-data-dir="+profile],env:{...process.env,APPDATA:profile,LOCALAPPDATA:profile},timeout:60000});
   page=await app.firstWindow(); page.setDefaultTimeout(25000);
   const errors=[];page.on("pageerror",e=>errors.push(e.message));
   fixture=spawn("powershell.exe",["-NoLogo","-NoProfile","-STA","-ExecutionPolicy","Bypass","-File",path.resolve("scripts/desktop-fixture.ps1")],{windowsHide:false,stdio:["ignore","pipe","pipe"]});
   fixture.stderr.on("data",d=>console.error("Fixture:",d.toString()));
   const windowId=await new Promise((resolve,reject)=>{
     const timer=setTimeout(()=>reject(Error("Fixture did not become ready")),30000);
     let output="";
     fixture.stdout.on("data",d=>{output+=d.toString();const m=output.match(/Fixture ready: (\d+)/);if(m){clearTimeout(timer);resolve(m[1]);}});
     fixture.once("error",e=>{clearTimeout(timer);reject(e);});
     fixture.once("exit",c=>{clearTimeout(timer);reject(Error("Fixture exited: "+c));});
   });
   let phase=0,turn=0,requests=0,verified=false,stoppedBeforeVerification=false;
   let firstVisible=0,started=0,coveredPoint=null,firstInspection=null;
   const routeErrors=[];
   let checks=0,redirected=false;
   await page.route(endpoint+"/chat/completions",async route=>{
     try{
       if(route.request().method()==="OPTIONS"){await route.fulfill({status:204,headers});return;}
       assert.equal(route.request().method(),"POST");
       const body=route.request().postDataJSON();requests++;
       const offered=new Set((body.tools??[]).map(t=>t.function.name));
       if(offered.has("connection_check")){
         assert.equal(body.messages.length,1);
         assert.deepEqual([...offered],["connection_check"]);
         const response=++checks===1?answer("Chat only"):tool("connection_check",{},requests);
         await route.fulfill({status:200,headers,body:response});
         return;
       }
       // Phase-specific schemas reduce prompt size while policy checks remain authoritative.
       const last=body.messages.filter(m=>m.role==="tool").at(-1);
       const observation=()=>{assert(last);return JSON.parse(last.content);};
       let response;
       if(phase===0 && turn===3 && !redirected){
         assert(body.messages.some(m=>m.role==="user" && typeof m.content==="string" && m.content.includes("Inspect again before clicking.")));
         assert(!offered.has("computer_click"),"Prior control must be invalidated when steering");
         assert(offered.has("computer_inspect"));
         redirected=true;
         turn=2;
         await route.fulfill({status:200,headers,body:tool("computer_inspect",{windowId},requests)});
         return;
       }
       const n=turn++;
       if(n===0){assert.deepEqual([...offered],["plan"]);response=tool("plan",plan(),requests);}
       else if(n===1){assert(offered.has("computer_inspect"));assert(!offered.has("plan"));assert(!offered.has("complete_task"));response=tool("computer_inspect",{windowId},requests);}
       else if(n===2){
         assert(offered.has("computer_click"));
         const snapshot=observation();
         if(phase===0 && redirected)assert(!snapshot.controls.some(c=>c.name==="Click verified"),"Withdrawn click reached Windows");
         if(phase===0)firstInspection={id:last.tool_call_id,content:last.content};
         const control=phase===0?snapshot.controls.find(c=>c.name==="Fixture click"):snapshot.controls.find(c=>c.type==="ControlType.Edit"||/EDIT/i.test(c.className));
         assert(control,"Expected known disposable fixture control");
         if(phase===0){
           // Reproduce the regression: place Axiom's Stop panel over the disposable click point.
           coveredPoint={x:control.x,y:control.y};
           const covered=await app.evaluate(({screen,BrowserWindow},physical)=>{
             const point=screen.screenToDipPoint(physical),area=screen.getDisplayNearestPoint(point).workArea;
             const overlay=BrowserWindow.getAllWindows().find(w=>w.isAlwaysOnTop()&&w.webContents.getURL().startsWith("data:"));
             if(!overlay)throw Error("Stop panel not present"); const bounds=overlay.getBounds();
             overlay.setPosition(Math.max(area.x,Math.min(point.x-20,area.x+area.width-bounds.width)),Math.max(area.y,Math.min(point.y-20,area.y+area.height-bounds.height)),false);
             const b=overlay.getBounds();return point.x>=b.x&&point.x<b.x+b.width&&point.y>=b.y&&point.y<b.y+b.height;
           },coveredPoint);
           assert(covered,"Test must begin with the Stop panel covering the fixture control");
         }
         response=tool("computer_click",{snapshotId:snapshot.snapshotId,x:control.x,y:control.y,button:"left",count:1},requests);
       }else if(n===3){
         if(phase===0){
           const safe=await app.evaluate(({screen,BrowserWindow},physical)=>{
             const point=screen.screenToDipPoint(physical);const overlay=BrowserWindow.getAllWindows().find(w=>w.isAlwaysOnTop()&&w.webContents.getURL().startsWith("data:"));
             if(!overlay||!overlay.isVisible())return false;const b=overlay.getBounds();return !(point.x>=b.x&&point.x<b.x+b.width&&point.y>=b.y&&point.y<b.y+b.height);
           },coveredPoint);assert(safe,"Stop panel must stay visible and move off the actual input point");
         }
         assert(offered.has("computer_inspect"));assert(!offered.has("computer_type"));assert(!offered.has("computer_click"));response=tool("computer_inspect",{windowId},requests);}
       else if(n===4){
         const snapshot=observation();
         if(phase===0){
           assert(offered.has("complete_task"));
           assert(snapshot.controls.some(c=>c.name==="Click verified"),"Actual click verification missing");
           assert(!snapshot.historicalInspection,"Latest verification snapshot must remain complete");
           const prior=body.messages.find(m=>m.role==="tool"&&m.tool_call_id===firstInspection?.id);
           assert(prior,"Historical observation must remain in request");
           const priorSize=Buffer.byteLength(firstInspection.content), sentSize=Buffer.byteLength(prior.content);
           assert(sentSize<=priorSize,"Historical observation must not grow");
           console.log("Native inspection context before/after bytes:",priorSize,sentSize);
           verified=true;
           response=tool("complete_task",{summary:"Disposable fixture clicked.",verification:'Fresh native inspection contains "Click verified".'},requests);
         }else{assert(offered.has("computer_type"));response=tool("computer_type",{snapshotId:snapshot.snapshotId,text:"MUST NOT TYPE AFTER STOP"},requests);}
       }else if(phase===0&&n===5){assert.equal(offered.size,0);response=answer("Fixture click verified by fresh inspection.");}
       else{stoppedBeforeVerification=true;throw Error("Unexpected continuation after Stop");}
       await route.fulfill({status:200,headers,body:response});
     }catch(e){routeErrors.push(String(e));console.error("Fixture protocol diagnostic:",String(e),route.request().postDataJSON()?.messages?.filter(m=>m.role==="tool").at(-1)?.content?.slice(0,1800));await route.fulfill({status:500,headers,body:"Fixture protocol error"}).catch(()=>{});}
   });
   const setupButton = name=>page.getByRole("button",{name,exact:true});
   await setupButton("Chat connection").click();
   await setupButton("Other models").click();
   await page.getByLabel("Model provider").selectOption("ollama");
   const base=page.getByText("Base URL",{exact:true}).locator("..").getByRole("textbox");
   await base.fill(endpoint);
   await setupButton("Save").click();
   await setupButton("Back to chat").click();
   await page.getByRole("heading",{name:"What can I help you get done?"}).waitFor();
   // Stub only the OS-level enable dialog in CI; every renderer action
   // still requires a separate actual Allow once click.
   await app.evaluate(({dialog})=>{dialog.showMessageBox=async()=>({response:1,checkboxChecked:false});});
   async function enable(){
     const overlayReady=app.waitForEvent("window",{timeout:25000});
     await setupButton("PC setup").click();
     if (checks===0) {
       await setupButton("Check and enable PC control").click();
       await page.getByText(/could not confirm computer actions/).waitFor();
       assert.equal((await page.evaluate(()=>window.kernel.computer.status())).enabled,false);
     }
     await setupButton("Check and enable PC control").click();
     await page.getByRole("dialog",{name:"PC control"}).waitFor({state:"detached"});
     assert((await page.evaluate(()=>window.kernel.computer.status())).enabled);
     const overlay=await overlayReady;
     await overlay.getByText("Kernel Axiom · PC control active",{exact:true}).waitFor();
     return overlay;
   }
   let overlay=await enable();
   const prompt=page.getByRole("textbox",{name:"Message",exact:true});
   const approve=async title=>{
     const dialog=page.getByRole("alertdialog",{name:"Approval request"}).filter({has:page.getByRole("heading",{name:title,exact:true})});
     await dialog.waitFor(); if(!firstVisible)firstVisible=Date.now()-started;
     await dialog.getByRole("button",{name:"Allow once",exact:true}).click();
     await dialog.waitFor({state:"detached"});
   };
   await prompt.fill("Click the harmless disposable fixture and verify it.");
   started=Date.now();
   await page.getByRole("button",{name:"Send",exact:true}).click();
   await approve("Inspect Windows apps");
   const oldApproval=page.getByRole("alertdialog").filter({has:page.getByRole("heading",{name:"PC control: click",exact:true})});
   await oldApproval.waitFor();
   await overlay.getByLabel("Steering instruction").fill("Inspect again before clicking.");
   await overlay.getByRole("button",{name:"Send",exact:true}).click();
   await oldApproval.waitFor({state:"detached"});
   await approve("Inspect Windows apps");
   assert(redirected,"Steering must reach the model before an action");
   await approve("PC control: click");await approve("Inspect Windows apps");
   console.log("PASS: steering withdrew a pending click and required a fresh observation and fresh approval.");
   await page.getByText("Fixture click verified by fresh inspection.",{exact:true}).waitFor();
   await page.getByRole("button",{name:"Copy reply",exact:true}).waitFor();
   assert(verified);assert.equal(turn,6);assert.equal(routeErrors.length,0);
   let records=await traceState(page);
   assert(records.traces.some(t=>t.kind==="run"&&t.status==="completed"));
   // Both decisions are journaled. Only the approved click may reach Windows.
   assert.equal(records.actions.filter(a=>a.toolName==="computer_click"&&a.status==="declined").length,1);
   assert.equal(records.actions.filter(a=>a.toolName==="computer_click"&&a.status==="completed").length,1);
   console.log("PASS: packaged agent plan -> approved native click -> fresh inspection -> verified completion; visible Stop panel repositioned away from input; first approval visible ms:",firstVisible,"total elapsed ms:",Date.now()-started);
   phase=1;turn=0;firstVisible=0;
   await prompt.fill("Focus the fixture input, then type the test marker.");
   await page.getByRole("button",{name:"Send",exact:true}).click();
   await approve("Inspect Windows apps");await approve("PC control: click");await approve("Inspect Windows apps");
   const typeApproval=page.getByRole("alertdialog",{name:"Approval request"}).filter({has:page.getByRole("heading",{name:"PC control: type",exact:true})});
   await typeApproval.waitFor();
   await overlay.getByText("Waiting for approval",{exact:true}).waitFor();
   await overlay.getByRole("button",{name:"Review in Axiom",exact:true}).click();
   assert(await typeApproval.isVisible(),"Review must not accept an action");
   console.log("PASS: floating task status reflects a pending approval. Review left the decision to the user.");
   const stopAt=Date.now(),callsAtStop=requests;
   await overlay.getByRole("button",{name:"Stop",exact:true}).click();
   await page.waitForFunction(async()=>!(await window.kernel.computer.status()).enabled);
   const stopMs=Date.now()-stopAt;
   await typeApproval.waitFor({state:"detached"});
   await page.getByText("Stopped.",{exact:false}).last().waitFor();
   await page.waitForFunction(()=>document.querySelectorAll('button[aria-label="Copy reply"]').length>=2);
   assert.equal(requests,callsAtStop);
   assert.equal(stoppedBeforeVerification,false);
   assert.equal(routeErrors.length,0);
   // Re-enable only after the previous fixed native worker actually closes.
   await page.waitForFunction(async()=>!(await window.kernel.computer.status()).busy);
   // Re-enable solely to read the disposable fixture and verify the text was not entered.
   overlay=await enable();
   const snapshot=await page.evaluate(id=>window.kernel.computer.execute({action:"inspect",windowId:id}),windowId);
   assert(!JSON.stringify(snapshot.controls).includes("MUST NOT TYPE AFTER STOP"),"Queued typing reached fixture after stop");
   const marker=JSON.stringify(snapshot.controls);
   assert(marker.includes("Click verified"),"Expected original fixture label remained");
   await overlay.getByRole("button",{name:"Stop",exact:true}).click();
   records=await traceState(page);
   assert(records.traces.some(t=>t.kind==="run"&&t.status==="cancelled"));
   assert.equal(records.actions.filter(a=>a.toolName==="computer_type"&&a.status==="completed").length,0);
   assert.equal(errors.length,0,errors.join("; "));
   console.log("PASS: real native Stop while second action awaited approval; zero further model requests, marker absent, cancelled run recorded. Stop to disabled native session ms:",stopMs);
 }catch(e){
   fs.mkdirSync("release/smoke",{recursive:true});
   if(page){console.error((await page.locator("body").innerText().catch(()=>"")).slice(0,3000));await page.screenshot({path:"release/smoke/agent-fixture-failure.png"}).catch(()=>{});}
   throw e;
 }finally{fixture?.kill();if(app)await app.close();await fsp.rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:1000}).catch(()=>{});}
})().catch(e=>{console.error(e);process.exitCode=1;});