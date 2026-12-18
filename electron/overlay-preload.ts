import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("axiomOverlay", {
  vision: {
    check: () => ipcRenderer.invoke("vision:check"),
    cancelCheck: () => ipcRenderer.send("vision:cancel-check"),
  },
  guide: {
    open: () => ipcRenderer.invoke("guide:open"),
    select: (id: string) => ipcRenderer.invoke("guide:select", id),
    ask: (question: string, jpeg: string, mode: "ask" | "watch" | "watch-until" | "point", size?: { width: number; height: number }) => ipcRenderer.invoke("guide:ask", question, jpeg, mode, size),
    newTopic: () => ipcRenderer.invoke("guide:new-topic"),
    cancelRequest: () => ipcRenderer.send("guide:cancel-request"),
    desktopPointer: () => ipcRenderer.invoke("guide:desktop-pointer"),
    watchStart: (question: string, until = false) => ipcRenderer.invoke("guide:watch-start", question, until),
    watchStop: () => ipcRenderer.send("guide:watch-stop"),
    voiceSessionStart: (spokenSkip = false) => ipcRenderer.invoke("guide:voice-session-start", spokenSkip),
    voiceListenForSkip: () => ipcRenderer.invoke("guide:voice-listen-for-skip"),
    voiceSessionEnd: () => ipcRenderer.send("guide:voice-session-end"),
    voiceSessionSkip: () => ipcRenderer.send("guide:voice-session-skip"),
    voice: (mode: "listen" | "speak", text: string, sessionMode = false) => ipcRenderer.invoke("guide:voice", mode, text, sessionMode),
    voiceStop: () => ipcRenderer.send("guide:voice-stop"),
    stop: (collapse: boolean) => ipcRenderer.send("guide:stop", collapse),
    onDelta: (callback: (delta: string) => void) =>
      ipcRenderer.on("guide:delta", (_event, delta: string) => callback(delta)),
  },
  camera: {
    open: () => ipcRenderer.invoke("camera:open"),
    prepare: () => ipcRenderer.invoke("camera:prepare"),
    ready: () => ipcRenderer.invoke("camera:ready"),
    ask: (question: string, jpeg: string) => ipcRenderer.invoke("camera:ask", question, jpeg),
    stop: (collapse: boolean) => ipcRenderer.send("camera:stop", collapse),
    onStopped: (callback: (message: string) => void) =>
      ipcRenderer.on("camera:stopped", (_event, message: string) => callback(message)),
  },
  state: () => ipcRenderer.invoke("overlay:state"),
  send: (text: string) => ipcRenderer.invoke("overlay:send", text),
  setup: () => ipcRenderer.send("overlay:setup"),
  review: () => ipcRenderer.send("overlay:review"),
  stop: () => ipcRenderer.send("overlay:stop"),
  onState: (callback: (state: unknown) => void) => {
    ipcRenderer.on("overlay:state", (_event, state: unknown) => callback(state));
  },
});
