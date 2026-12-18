import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("kernel", {
  embedded: { status: () => ipcRenderer.invoke("embedded:status"), install: () => ipcRenderer.invoke("embedded:install"), stop: () => ipcRenderer.invoke("embedded:stop") },
  computer: {
    openOverlay: () => ipcRenderer.invoke("computer:overlay"),
    setOverlayState: (state: unknown) => ipcRenderer.invoke("computer:overlay-state", state),
    onOverlayCommand: (callback: (text: string) => void) => {
      const listener = (_event: unknown, text: string) => callback(text);
      ipcRenderer.on("computer:overlay-command", listener);
      return () => ipcRenderer.removeListener("computer:overlay-command", listener);
    },
    onOverlaySetup: (callback: () => void) => {
      const listener = () => callback();
      ipcRenderer.on("computer:overlay-setup", listener);
      return () => ipcRenderer.removeListener("computer:overlay-setup", listener);
    },
    status: () => ipcRenderer.invoke("computer:status"),
    enable: () => ipcRenderer.invoke("computer:enable"),
    stop: () => ipcRenderer.invoke("computer:stop"),
    execute: (action: unknown) => ipcRenderer.invoke("computer:execute", action),
    onStopped: (cb: () => void) => {
      const listener = () => cb();
      ipcRenderer.on("computer:stopped", listener);
      return () => ipcRenderer.removeListener("computer:stopped", listener);
    },
  },
  secrets: {
    get: (name: string) => ipcRenderer.invoke("secrets:get", name),
    set: (name: string, value: string) => ipcRenderer.invoke("secrets:set", name, value),
  },
  window: {
    minimize: () => ipcRenderer.send("win:minimize"),
    toggleMaximize: () => ipcRenderer.send("win:toggle-maximize"),
    close: () => ipcRenderer.send("win:close"),
  },
  workspace: {
    choose: () => ipcRenderer.invoke("ws:choose"),
    readFile: (rel: string) => ipcRenderer.invoke("ws:read", rel),
    writeFile: (rel: string, content: string) => ipcRenderer.invoke("ws:write", rel, content),
    runCode: (code: string, lang: string) => ipcRenderer.invoke("ws:run", code, lang),
    runCommand: (command: string) => ipcRenderer.invoke("ws:cmd", command),
    listFiles: (rel: string) => ipcRenderer.invoke("ws:list", rel),
    root: () => ipcRenderer.invoke("ws:root"),
  },
  onFocusCommandBar: (cb: () => void) => {
    const listener = () => cb();
    ipcRenderer.on("kernel:focus-command-bar", listener);
    return () => ipcRenderer.removeListener("kernel:focus-command-bar", listener);
  },
});

