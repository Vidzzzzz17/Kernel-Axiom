import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("axiomOverlay", {
  state: () => ipcRenderer.invoke("overlay:state"),
  send: (text: string) => ipcRenderer.invoke("overlay:send", text),
  setup: () => ipcRenderer.send("overlay:setup"),
  review: () => ipcRenderer.send("overlay:review"),
  stop: () => ipcRenderer.send("overlay:stop"),
  onState: (callback: (state: unknown) => void) => {
    ipcRenderer.on("overlay:state", (_event, state: unknown) => callback(state));
  },
});
