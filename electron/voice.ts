import { execFile, type ChildProcess } from "node:child_process";
import path from "node:path";
export type VoiceResult = { status: "recognized" | "empty" | "unavailable" | "cancelled" | "error"; text: string; confidence: number };
const empty = (status: VoiceResult["status"]): VoiceResult => ({status,text:"",confidence:0});
export function parseVoiceResult(raw: string): VoiceResult {
  try {
    const data = JSON.parse(raw);
    if (data.status === "empty" || data.status === "unavailable") return empty(data.status);
    if (data.status !== "recognized" || typeof data.text !== "string" || !data.text.trim() || data.text.length > 4096 ||
      typeof data.confidence !== "number" || !Number.isFinite(data.confidence) || data.confidence < 0 || data.confidence > 1) return empty("error");
    return {status:"recognized",text:data.text.trim(),confidence:data.confidence};
  } catch { return empty("error"); }
}
export function voiceCapture(scriptPath: string) {
  let active: { child?: ChildProcess; cancelled: boolean } | null = null;
  return {
    supported: process.platform === "win32",
    recognize(): Promise<VoiceResult> {
      if(process.platform!=="win32") return Promise.resolve(empty("unavailable"));
      if(active) return Promise.resolve(empty("error"));
      const capture: { child?: ChildProcess; cancelled: boolean } = {cancelled:false};
      active=capture;
      const exe=path.join(process.env.SystemRoot || "C:\\Windows","System32","WindowsPowerShell","v1.0","powershell.exe");
      return new Promise(resolve=>{
        try {
          capture.child=execFile(exe,["-NoLogo","-NoProfile","-NonInteractive","-ExecutionPolicy","Bypass","-File",scriptPath],
            {windowsHide:true,timeout:15000,maxBuffer:32768,encoding:"utf8"},(error,stdout)=>{
              if(active===capture)active=null;
              resolve(capture.cancelled ? empty("cancelled") : error ? empty("error") : parseVoiceResult(stdout));
            });
        }catch{active=null;resolve(empty("error"));}
      });
    },
    cancel(){if(active){active.cancelled=true;active.child?.kill();}},
  };
}
