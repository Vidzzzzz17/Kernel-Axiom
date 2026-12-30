import { spawn } from "node:child_process";
import { NativeComputerWorker } from "./native-computer-worker";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { ComputerSession, mapVisualClickToWindow, validateComputerAction } from "./computer-policy";

export function computerApi(scriptPath: string, ownPid: number, beforePointerInput?: (point: {x:number;y:number}) => void) {
  const session = new ComputerSession();
  const executable = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  const worker = new NativeComputerWorker(() => spawn(executable, ["-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", scriptPath], { windowsHide: true, stdio: "pipe" }));
  const status = () => ({ supported: process.platform === "win32", enabled: session.enabled, busy: worker.busy });
  const stop = () => { session.stop(); worker.stop(); return status(); };
  return {
    status,
    enable() {
      if (process.platform !== "win32") throw new Error("PC control currently requires Windows.");
      if (worker.busy) throw new Error("Wait for the previous action to stop.");
      session.enable();
      return status();
    },
    stop,
    async execute(value: unknown) {
      if (!session.enabled) throw new Error("Enable PC control in the setup modal first.");
      if (worker.busy) throw new Error("Another computer action is still running.");
      const action = validateComputerAction(value);
      const generation = session.generation;
      const target = action.action === "inspect" ? undefined : session.consume(action.snapshotId);
      const scriptAction = action.action === "visual_click"
        ? mapVisualClickToWindow(action, target ?? {})
        : action;
      // Coordinates are validated, and a visual click is already mapped to physical pixels.
      // Move only Axiom's own visible Stop panel; never disable the native covered-point check.
      if(scriptAction.action==="click")beforePointerInput?.({x:scriptAction.x,y:scriptAction.y});
      else if(scriptAction.action==="scroll"&&target){
        const {left,top,right,bottom}=target;
        if([left,top,right,bottom].every(v=>typeof v==="number"&&Number.isFinite(v))){
          beforePointerInput?.({x:Math.round(((left as number)+(right as number))/2),y:Math.round(((top as number)+(bottom as number))/2)});
        }
      }
      if(generation!==session.generation||!session.enabled)throw new Error("PC control stopped.");
      const result = await worker.execute({ ...scriptAction, target, ownPid });
      if (generation !== session.generation || !session.enabled) throw new Error("PC control stopped.");
      if (action.action === "inspect" && result.target) {
        const snapshotId = randomUUID();
        const observedTarget = {
          ...(result.target as Record<string, unknown>),
          ...(result.visualFrame ? { visualFrame: result.visualFrame } : {}),
          ...(typeof result.visualHash === "string" ? { visualHash: result.visualHash } : {}),
        };
        session.observe(snapshotId, observedTarget);
        return { ...result, snapshotId };
      }
      return result;
    },
  };
}
