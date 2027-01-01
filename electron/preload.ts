import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("kernel", {
  voice: { status: () => ipcRenderer.invoke("voice:status"), recognize: () => ipcRenderer.invoke("voice:recognize"), cancel: () => ipcRenderer.invoke("voice:cancel") },
  embedded: { status: () => ipcRenderer.invoke("embedded:status"), install: () => ipcRenderer.invoke("embedded:install"), stop: () => ipcRenderer.invoke("embedded:stop") },
  openGuide: () => ipcRenderer.invoke("screen-guide:open"),
  computer: {
    status: () => ipcRenderer.invoke("computer:status"),
    enable: () => ipcRenderer.invoke("computer:enable"),
    stop: () => ipcRenderer.invoke("computer:stop"),
    execute: (action: unknown) => ipcRenderer.invoke("computer:execute", action),
    onStopped: (cb: () => void) => {
      const listener = () => cb();
      ipcRenderer.on("computer:stopped", listener);
      return () => ipcRenderer.removeListener("computer:stopped", listener);
    },
    onSteer: (cb: (text: string) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, text: string) => cb(text);
      ipcRenderer.on("computer:steer", listener);
      return () => ipcRenderer.removeListener("computer:steer", listener);
    },
  },
  taskJournal: {
    record: (event: unknown) => ipcRenderer.invoke("tasks:record-event", event),
    read: (taskId: string, limit?: number) => ipcRenderer.invoke("tasks:read-events", taskId, limit),
    beginRun: () => ipcRenderer.invoke("tasks:begin-run"),
    beginTask: (runToken: string, taskId: string) => ipcRenderer.invoke("tasks:begin-task", runToken, taskId),
    endTask: (runToken: string, taskToken: string) => ipcRenderer.invoke("tasks:end-task", runToken, taskToken),
    endRun: (runToken: string) => ipcRenderer.invoke("tasks:end-run", runToken),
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
    runCode: (code: string, lang: string, runToken: string, taskToken: string) => ipcRenderer.invoke("ws:run", code, lang, runToken, taskToken),
    runCommand: (command: string, runToken: string, taskToken: string) => ipcRenderer.invoke("ws:cmd", command, runToken, taskToken),
    listFiles: (rel: string) => ipcRenderer.invoke("ws:list", rel),
    root: () => ipcRenderer.invoke("ws:root"),
  },
  onFocusCommandBar: (cb: () => void) => {
    const listener = () => cb();
    ipcRenderer.on("kernel:focus-command-bar", listener);
    return () => ipcRenderer.removeListener("kernel:focus-command-bar", listener);
  },
});

