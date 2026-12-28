import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("kernelOverlay", {
  stop: () => ipcRenderer.send("computer:overlay-stop"),
  steer: (text: string) => ipcRenderer.send("computer:overlay-steer", text),
});
