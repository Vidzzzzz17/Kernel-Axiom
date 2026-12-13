import { contextBridge, ipcRenderer } from "electron";

// A separate preload keeps the floating window away from workspace and computer APIs.
contextBridge.exposeInMainWorld("axiomPeek", {
  subscribe: (cb: (value: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, value: unknown) => cb(value);
    ipcRenderer.on("peek:state", listener);
    ipcRenderer.send("peek:cmd", "ready");
    return () => ipcRenderer.removeListener("peek:state", listener);
  },
  command: (action: string) => ipcRenderer.send("peek:cmd", action),
});
