import { BrowserWindow, screen } from "electron";
import { spawn } from "node:child_process";
import path from "node:path";
import { NativeComputerWorker } from "./native-computer-worker";
import { guideMatches, sameGuideControl, type GuideControl } from "./guide-match";
import { guidePanel } from "./guide-panel";

type AppWindow = { windowId:string; processId:number; title:string };
type Selection = { app:AppWindow; query:string; matches:ReturnType<typeof guideMatches> };

export function createScreenGuide(script:string, cancelVoice:()=>void) {
  const exe = path.join(process.env.SystemRoot || "C:\\Windows", "System32","WindowsPowerShell","v1.0","powershell.exe");
  const worker = new NativeComputerWorker(() => spawn(exe, ["-NoLogo","-NoProfile","-NonInteractive","-ExecutionPolicy","Bypass","-File",script],{windowsHide:true,stdio:"pipe"}),7000,15000);
  let panel:BrowserWindow|null=null;
  let ring:BrowserWindow|null=null;
  let selected:Selection|null=null;
  let apps:AppWindow[]=[];
  let generation=0;
  let next:ReturnType<typeof setTimeout>|undefined;
  let expiry:ReturnType<typeof setTimeout>|undefined;

  function clear(reset=true) {
    generation++;
    clearTimeout(next);
    clearTimeout(expiry);
    if(reset)selected=null;
    if(ring&&!ring.isDestroyed())ring.destroy();
    ring=null;
  }
  function close() {
    clear();
    apps=[];
    worker.stop();
    const old=panel;
    panel=null;
    if(old)cancelVoice();
    if(old&&!old.isDestroyed())old.destroy();
  }
  function open() {
    if(panel && !panel.isDestroyed()){panel.show();return}
    const area=screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    const created=panel=new BrowserWindow({
      width:390,height:470,x:area.x+area.width-404,y:area.y+14,show:false,frame:false,
      resizable:false,alwaysOnTop:true,skipTaskbar:true,backgroundColor:"#faf9f6",
      webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,preload:path.join(__dirname,"overlay-preload.cjs")},
    });
    created.webContents.setWindowOpenHandler(()=>({action:"deny"}));
    created.webContents.on("will-navigate",e=>e.preventDefault());
    created.webContents.on("render-process-gone",()=>{if(panel===created)close()});
    created.on("closed",()=>{if(panel===created)close()});
    void created.loadURL("data:text/html;charset=utf-8,"+encodeURIComponent(guidePanel)).then(()=>{
      if(panel===created)created.show();
    }).catch(()=>{if(panel===created)close()});
  }
  function owns(event:Electron.IpcMainInvokeEvent) {
    return !!panel && !panel.isDestroyed() && event.sender===panel.webContents && event.senderFrame===panel.webContents.mainFrame;
  }

  async function scan(app:AppWindow,query:string){
    // The renderer never supplies a native action, PID, handle or coordinates.
    const result=await worker.execute({action:"guideInspect",windowId:app.windowId,pid:app.processId,title:app.title,ownPid:process.pid});
    const bounds=result.target as AppWindow & {left:number;top:number;right:number;bottom:number};
    if(!bounds || bounds.windowId!==app.windowId || bounds.processId!==app.processId || !Array.isArray(result.controls))throw Error("Window unavailable.");
    return guideMatches(query,result.controls as GuideControl[],bounds);
  }

  async function highlight(session:Selection,control:GuideControl) {
    clear(false);
    const token=generation;
    function finish(){
      if(generation!==token)return;
      clear(false);
      panel?.webContents.send("computer:progress","clear");
    }
    const current=async()=>{
      const fresh=await scan(session.app,session.query);
      return token===generation && fresh.some(m=>sameGuideControl(m.control,control));
    };
    if(!await current() || token!==generation)return false;
    const p=screen.screenToDipPoint({x:control.x,y:control.y});
    const mark=ring=new BrowserWindow({
      x:p.x-32,y:p.y-32,width:64,height:64,frame:false,resizable:false,show:false,
      focusable:false,transparent:true,hasShadow:false,alwaysOnTop:true,skipTaskbar:true,
      webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false},
    });
    mark.setIgnoreMouseEvents(true);
    // Keep the centre uncovered for both user clicks and native hit testing.
    mark.setShape([{x:0,y:0,width:64,height:18},{x:0,y:46,width:64,height:18},
      {x:0,y:18,width:18,height:28},{x:46,y:18,width:18,height:28}]);
    const html='<title>Axiom highlight</title><style>body{margin:7px;border-radius:50%;border:4px solid #3273eb;box-shadow:0 0 0 2px white,0 0 0 5px #3273eb55;height:42px;animation:pulse 1s infinite alternate}@keyframes pulse{to{border-color:#1f48ae;transform:scale(.91)}}</style>';
    try {
      await mark.loadURL("data:text/html;charset=utf-8,"+encodeURIComponent(html));
      if(!await current() || token!==generation){finish();return false}
      mark.showInactive();
      expiry=setTimeout(finish,8000);
      const watch=async()=>{
        try {
          if(!await current() || token!==generation){finish();return}
          next=setTimeout(watch,450);
        } catch { finish(); }
      };
      next=setTimeout(watch,450);
      return true;
    }catch{finish();return false}
  }

  async function request(event:Electron.IpcMainInvokeEvent,op:unknown,arg:unknown){
    if(!owns(event))throw Error("Untrusted guide request.");
    if(op==="close"){close();return}
    if(op==="clear"){clear();return}
    if(op==="list"){
      clear();apps=[];
      const token=generation;
      const result=await worker.execute({action:"guideList",ownPid:process.pid});
      if(generation!==token || !Array.isArray(result.windows))return [];
      apps=(result.windows as AppWindow[]).filter(a=>a.title?.trim()&&a.title.length<=512&&/^\d{1,16}$/.test(a.windowId));
      return apps.map(a=>a.title);
    }
    if(op==="find"){
      clear();
      const {index,query}=(arg??{}) as {index:number;query:string};
      if(!Number.isInteger(index)||!apps[index]||typeof query!=="string"||query.length>140||!query.trim())return [];
      const token=generation,app=apps[index];
      const matches=await scan(app,query);
      if(generation!==token)return [];
      selected={app,query,matches};
      return matches.map(({control,kind})=>({name:control.name,kind}));
    }
    if(op==="point" && selected && typeof arg==="number" && Number.isInteger(arg)){
      const match=selected.matches[arg];
      if(match)return highlight(selected,match.control);
    }
    return false;
  }
  return {open,close,request,owns,focused:()=>!!panel?.isFocused()};
}
