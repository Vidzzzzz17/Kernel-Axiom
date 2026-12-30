import { spawn } from "node:child_process";
import { NativeComputerWorker } from "./native-computer-worker.ts";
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
  const exe=path.join(process.env.SystemRoot || "C:\\Windows","System32","WindowsPowerShell","v1.0","powershell.exe");
  const worker=new NativeComputerWorker(() => spawn(exe,["-NoLogo","-NoProfile","-NonInteractive","-ExecutionPolicy","Bypass","-File",scriptPath,"-Worker"],{windowsHide:true,stdio:"pipe"}),15000,30000);
  let generation=0;
  return {
    supported: process.platform === "win32",
    async recognize(): Promise<VoiceResult> {
      if(process.platform!=="win32") return empty("unavailable");
      if(worker.busy) return empty("error");
      const attempt=generation;
      try {
        const result=await worker.execute({action:"recognize"});
        if(attempt!==generation)return empty("cancelled");
        return parseVoiceResult(JSON.stringify(result));
      }catch{return empty(attempt!==generation?"cancelled":"error");}
    },
    cancel(){generation++;worker.stop("Voice capture cancelled.");},
  };
}
