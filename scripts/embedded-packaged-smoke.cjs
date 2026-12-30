// Real packaged Windows app + native proxy + pinned CPU model (isolated runner only).
const { _electron: electron } = require('../.smoke-tools/node_modules/playwright');
const path=require("node:path"),os=require("node:os"),fs=require("node:fs/promises");
(async()=>{
 const profile=await fs.mkdtemp(path.join(os.tmpdir(),"axiom-real-"));
 let app;
 try{
   const {EmbeddedEngine}=await import("../electron/embedded-engine.mjs");
   const engine=new EmbeddedEngine(profile);
   if(!(await engine.install()).downloaded)throw Error("Model not downloaded");
   app=await electron.launch({executablePath:path.resolve(process.env.AXIOM_SMOKE_EXE || "release/win-unpacked/Kernel Axiom.exe"),args:["--user-data-dir="+profile],env:{...process.env,APPDATA:profile,LOCALAPPDATA:profile},timeout:60000});
   const page=await app.firstWindow(); page.setDefaultTimeout(20000);
   await page.getByRole("button",{name:"Get started",exact:true}).click();
   await page.getByRole("combobox",{name:"Model provider"}).selectOption("embedded");
   await page.getByRole("button",{name:"Verify local model",exact:true}).waitFor();
   const cold=Date.now();
   await page.getByRole("button",{name:"Test connection",exact:true}).click();
   await page.getByText("Chat connected. The model returned a real text reply.",{exact:false}).waitFor({timeout:180000});
   console.log("Cold connection test elapsed ms:",Date.now()-cold);
   await page.getByRole("button",{name:"Done",exact:true}).click();
   await page.getByRole("heading",{name:"What can I help you get done?"}).waitFor();
   await page.getByRole("textbox",{name:"Message",exact:true}).fill("What is 2 + 2? Answer with a single digit.");
   const warm=Date.now();
   await page.getByRole("button",{name:"Send",exact:true}).click();
   await page.getByRole("button",{name:"Copy reply",exact:true}).waitFor({timeout:180000});
   const reply=await page.getByText(/^4[.!]?$/).first().textContent({timeout:3000});
   if(!reply)throw Error("Expected genuine reply");
   console.log("Warm question to verified reply elapsed ms:",Date.now()-warm);
   await page.waitForFunction(async()=>{
     const records=await new Promise((resolve,reject)=>{
       const open=indexedDB.open("kernel-axiom");
       open.onerror=()=>reject(open.error);
       open.onsuccess=()=>{
         const db=open.result;
         const tx=db.transaction(["agentTrace","agentActions"],"readonly");
         const trace=tx.objectStore("agentTrace").getAll();
         const actions=tx.objectStore("agentActions").getAll();
         tx.oncomplete=()=>{db.close();resolve({trace:trace.result,actions:actions.result});};
         tx.onerror=()=>{db.close();reject(tx.error);};
       };
     });
     return records.actions.length===0 && records.trace.some(row=>row.kind==="run"&&row.status==="completed");
   },{},{timeout:10000});
   console.log("PASS: actual IndexedDB recorded completed text run without any side effects.");
   console.log("PASS: packaged Windows Axiom UI got a genuine no-Ollama CPU model reply:",reply);
 }finally{if(app)await app.close();await new Promise(r=>setTimeout(r,1500));await fs.rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:1000}).catch(()=>{});}
})().catch(e=>{console.error(e);process.exitCode=1;});
