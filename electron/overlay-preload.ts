import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("kernelOverlay", {
  guide: (op:string, arg?:unknown) => ipcRenderer.invoke("screen-guide:request",op,arg),
  dictate: () => ipcRenderer.invoke("overlay:dictate"),
  review: () => ipcRenderer.send("computer:review"),
  onProgress: (callback:(state:string)=>void) => {
    ipcRenderer.on("computer:progress",(_event,value:string)=>callback(value));
  },
  stop: () => ipcRenderer.send("computer:overlay-stop"),
  steer: (text: string) => ipcRenderer.send("computer:overlay-steer", text),
});
