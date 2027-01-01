import { app, BrowserWindow, Menu, Tray, globalShortcut, ipcMain, nativeImage, net, protocol, safeStorage, shell, dialog, screen } from "electron";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { workspaceApi, stopAllWorkspaceProcesses, stopWorkspaceTask } from "./workspace";
import { createScreenGuide } from "./screen-guide";
import { computerApi } from "./computer";
import { validateSteeringNote } from "./computer-policy";
import { proxyApi } from "./api-proxy";
import { appendTaskEvent, readTaskEvents } from "./task-journal";
import { ExecutionGrantStore } from "./execution-grants";
import { TaskAuthorizationStore } from "./task-authorization";
import { assertApprovalInput, authorizeExecution } from "./execution-approval";
import { EmbeddedEngine } from "./embedded-engine.mjs";
import { embeddedProxy } from "./embedded-proxy.mjs";
import { voiceCapture } from "./voice";
import { findOverlayPosition, overlayCorners } from "./overlay-placement";
const voice = voiceCapture(path.join(__dirname.replace(/app\.asar(?=[\\/])/, "app.asar.unpacked"), "voice-recognition.ps1"));
const embedded = new EmbeddedEngine(process.env.LOCALAPPDATA || app.getPath("userData"));

const DEV_URL = process.env.KERNEL_DEV_URL ?? "http://localhost:8080";
const APP_PATH = "/app";
const isDev = !app.isPackaged;
const userData = () => app.getPath("userData");
const resource = (...p: string[]) => path.join(app.getAppPath(), ...p);

let win: BrowserWindow | null = null;
let overlayWin: BrowserWindow | null = null;
let tray: Tray | null = null;
let quitting = false;
let workspaceRoot: string | null = null;
const executionGrants = new ExecutionGrantStore();
const taskAuthorizations = new TaskAuthorizationStore();
function revokeTaskScopes(ownerId: number) {
  for (const token of taskAuthorizations.revokeOwner(ownerId)) stopWorkspaceTask(token);
}
const computerScript = path.join(__dirname.replace(/app\.asar(?=[\\/])/, "app.asar.unpacked"), "computer.ps1");
const guide = createScreenGuide(computerScript, () => voice.cancel());
const computer = computerApi(computerScript, process.pid, moveOverlayAwayFromInput);
function showGuide(){
  if(process.platform !== "win32" || computer.status().enabled || quitting)return false;
  guide.open();
  return true;
}
let controlEpoch = 0;
function moveOverlayAwayFromInput(physicalPoint: {x:number;y:number}) {
  const overlay=overlayWin;
  if(!overlay||overlay.isDestroyed()||!overlay.isVisible())return;
  const point=screen.screenToDipPoint(physicalPoint);
  const bounds=overlay.getBounds();
  const display=screen.getDisplayNearestPoint(point);
  const areas=[display.workArea,...screen.getAllDisplays().filter(d=>d.id!==display.id).map(d=>d.workArea)];
  const next=findOverlayPosition(bounds,areas,point);
  if(!next)throw new Error("The Stop panel covers this input point and cannot be safely moved. Move the panel or inspect another target.");
  if(next.x!==bounds.x||next.y!==bounds.y)overlay.setPosition(next.x,next.y,false);
}
function closeComputerOverlay() {
  if (overlayWin && !overlayWin.isDestroyed()) overlayWin.close();
  overlayWin = null;
}

function showComputerOverlay() {
  if (process.platform !== "win32") return;
  if (overlayWin && !overlayWin.isDestroyed()) { overlayWin.showInactive(); return; }
  const html = [
    "<!doctype html><html><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'>",
    "<style>*{box-sizing:border-box}body{margin:0;background:#f7f6f3;color:#20201f;font:13px Segoe UI,Arial,sans-serif;-webkit-app-region:drag}.panel{padding:14px 16px;border:1px solid #dedbd5;border-radius:14px}.top{display:flex;align-items:center;gap:8px}.dot{width:8px;height:8px;border-radius:50%;background:#27966b}.name{font-weight:650;flex:1}.muted{color:#777;font-size:11px;margin-top:5px}.actions{display:flex;gap:8px;margin-top:12px;-webkit-app-region:no-drag}input{min-width:0;flex:1;border:1px solid #dedbd5;border-radius:8px;padding:9px;background:#fff;color:#222;outline:none}button{border:0;border-radius:8px;padding:8px 11px;font-weight:600;cursor:pointer;background:#262626;color:white}button.stop{background:#a83232}#mic,#review{background:#edece6;color:#222;-webkit-app-region:no-drag}#progress{display:flex;align-items:center;gap:8px;font-size:12px;height:32px;margin-top:4px}#stage{flex:1;color:#345d4c}#review{padding:5px 10px}button:disabled{opacity:.5}.actions{margin-top:7px}.muted{color:#54554f}button.hide{background:transparent;color:#666;padding:5px 7px;-webkit-app-region:no-drag}</style></head>",
    "<body><main class='panel'><div class='top'><span class='dot'></span><span class='name'>Kernel Axiom · PC control active</span></div>",
    "<div class='muted'>Actions require approval in Axiom. Mic drafts a message locally.</div><div id='progress'><span id='stage' role='status'>Ready for a task</span><button id='review'>Open Axiom</button></div>",
    "<form class='actions' id='steer'><input id='note' maxlength='500' placeholder='Steer the current task…' aria-label='Steering instruction'><button id='mic' type='button' aria-label='Dictate instruction'>Mic</button><button type='submit'>Send</button><button type='button' class='stop' id='stop'>Stop</button></form></main>",
    `<script>
      const api=window.kernelOverlay, el=id=>document.getElementById(id);
      const note=el('note'),mic=el('mic'),stage=el('stage');
      el('steer').onsubmit=e=>{
        e.preventDefault();
        const text=note.value.trim();
        if(text&&!mic.disabled){api.steer(text);note.value='';stage.textContent='Instruction sent'}
      };
      el('stop').onclick=()=>api.stop();
      el('review').onclick=()=>api.review();
      api.onProgress(value=>{
        stage.textContent=value;
        el('review').textContent=value==='Waiting for approval'?'Review in Axiom':'Open Axiom';
      });
      mic.onclick=async()=>{
        mic.disabled=true;mic.textContent='Listening…';
        try{
          const text=await api.dictate();
          const draft=(note.value+' '+text).trim();
          if(!text||draft.length>500){stage.textContent='Try a shorter phrase or type it.';return}
          note.value=draft;note.focus();stage.textContent='Review before sending';
        }catch{stage.textContent='Speech unavailable. Type instead.'}
        finally{mic.disabled=false;mic.textContent='Mic'}
      };
    </script></body></html>`
  ].join("");
  const display=win?screen.getDisplayMatching(win.getBounds()):screen.getPrimaryDisplay();
  const position=overlayCorners(display.workArea,{width:410,height:146})[0]??{x:display.workArea.x,y:display.workArea.y};
  overlayWin = new BrowserWindow({ ...position, width: 410, height: 146, resizable: false, minimizable: false, maximizable: false, fullscreenable: false, frame: false, show: false, alwaysOnTop: true, skipTaskbar: true, backgroundColor: "#f7f6f3", webPreferences: { preload: path.join(__dirname, "overlay-preload.cjs"), contextIsolation: true, nodeIntegration: false, sandbox: true } });
  overlayWin.setAlwaysOnTop(true);
  overlayWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlayWin.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  overlayWin.webContents.on("will-navigate", (event) => event.preventDefault());
  const createdOverlay = overlayWin;
  createdOverlay.on("close", (event) => {
    if (computer.status().enabled) { event.preventDefault(); createdOverlay.show(); }
  });
  createdOverlay.webContents.on("render-process-gone", () => stopComputer());
  createdOverlay.on("closed", () => {
    if (overlayWin !== createdOverlay) return;
    overlayWin = null;
    if (computer.status().enabled) stopComputer();
  });
  void overlayWin.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html)).then(() => { if(overlayWin===createdOverlay)createdOverlay.showInactive(); }).catch(() => stopComputer());
}

function assertOverlaySender(event: Electron.IpcMainEvent) {
  if (!overlayWin || event.sender !== overlayWin.webContents || event.senderFrame !== overlayWin.webContents.mainFrame || overlayWin.isDestroyed()) throw new Error("Untrusted overlay request.");
}

function stopComputer() {
  guide.close();
  voice.cancel();
  executionGrants.revokeAll();
  controlEpoch++;
  const status = computer.stop();
  closeComputerOverlay();
  win?.webContents.send("computer:stopped");
  return status;
}
function trustedUrl(value: string) {
  try {
    const url = new URL(value);
    return isDev ? url.origin === new URL(DEV_URL).origin : url.protocol === "app:" && url.host === "kernel";
  } catch { return false; }
}
function assertSender(event: Electron.IpcMainInvokeEvent | Electron.IpcMainEvent) {
  if (!win || event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame || !trustedUrl(event.senderFrame.url)) throw new Error("Untrusted desktop request.");
}
function openExternal(url: string) {
  if (/^(https?:|mailto:|tel:|sms:|geo:)/i.test(url)) void shell.openExternal(url);
}

protocol.registerSchemesAsPrivileged([{ scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

if (!app.requestSingleInstanceLock()) app.quit();
app.on("second-instance", () => showWindow());

/* ---------- window state ---------- */
type Bounds = { x?: number; y?: number; width: number; height: number; maximized?: boolean };
const stateFile = () => path.join(userData(), "window-state.json");
const loadBounds = (): Bounds => {
  try {
    return JSON.parse(fs.readFileSync(stateFile(), "utf8"));
  } catch {
    return { width: 1280, height: 820 };
  }
};
const saveBounds = () => {
  if (!win) return;
  fs.writeFileSync(stateFile(), JSON.stringify({ ...win.getNormalBounds(), maximized: win.isMaximized() }));
};

/* ---------- secrets (safeStorage) ---------- */
const secretsFile = () => path.join(userData(), "secrets.json");
const readSecrets = (): Record<string, string> => {
  try {
    return JSON.parse(fs.readFileSync(secretsFile(), "utf8"));
  } catch {
    return {};
  }
};

function createWindow() {
  const b = loadBounds();
  win = new BrowserWindow({
    ...b,
    minWidth: 960,
    minHeight: 640,
    frame: false,
    show: false,
    backgroundColor: "#FFFFFF",
    icon: resource("build", "icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  if (b.maximized) win.maximize();
  win.once("ready-to-show", () => win?.show());
  win.on("resize", saveBounds);
  win.on("move", saveBounds);
  win.on("close", (e) => {
    stopComputer();
    if (!quitting) {
      e.preventDefault();
      win?.hide();
    }
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => {
    if (!trustedUrl(url)) {
      e.preventDefault();
      openExternal(url);
    }
  });
  win.webContents.on("did-start-navigation", (_event, _url, _inPlace, isMainFrame) => { if (isMainFrame) { revokeTaskScopes(win!.webContents.id); stopComputer(); } });
  win.webContents.on("render-process-gone", () => { revokeTaskScopes(win!.webContents.id); stopComputer(); });
  win.loadURL(isDev ? new URL(APP_PATH, DEV_URL).toString() : `app://kernel${APP_PATH}`);
}

function showWindow(focusBar = false) {
  if (!win) return createWindow();
  win.show();
  win.focus();
  if (focusBar) win.webContents.send("kernel:focus-command-bar");
}

app.whenReady().then(() => {
  // Serve the built SPA from dist/client; unknown paths fall back to the shell.
  const root = resource("dist", "client");
  protocol.handle("app", (req) => {
    const url = new URL(req.url);
    if (url.host !== "kernel") return new Response("Not found", { status: 404 });
    if (url.pathname.startsWith("/api/local-embedded/")) return embeddedProxy(req, embedded);
    if (url.pathname.startsWith("/api/")) return proxyApi(req, process.env.KERNEL_REMOTE_URL || "https://kernel-axiom.vercel.app", net.fetch);
    const rel = decodeURIComponent(new URL(req.url).pathname);
    let file = path.join(root, rel);
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(root, "_shell.html");
    return net.fetch(pathToFileURL(file).toString());
  });

  createWindow();

  tray = new Tray(nativeImage.createFromPath(resource("build", "tray.png")));
  tray.setToolTip("Kernel Axiom");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Open Kernel Axiom", click: () => showWindow() },
      ...(process.platform==="win32" ? [{label:"Screen guide",click:()=>{showGuide();}}] : []),
      { label: "Stop PC control", click: () => { stopComputer(); showWindow(); } },
      { type: "separator" },
      { label: "Quit", click: () => { quitting = true; app.quit(); } },
    ]),
  );
  tray.on("click", () => showWindow());

  globalShortcut.register("Control+Space", () => {
    if (win?.isVisible() && win.isFocused()) win.hide();
    else showWindow(true);
  });

  globalShortcut.register("Control+Alt+Escape", () => { stopComputer(); showWindow(); });
  // Unsigned release candidates are installed manually. A separately reviewed,
  // signed update channel must precede enabling automatic updates.
});

app.on("before-quit", () => { quitting = true; embedded.stop(); if (win && !win.isDestroyed()) revokeTaskScopes(win.webContents.id); stopComputer(); stopAllWorkspaceProcesses(); });
app.on("will-quit", () => globalShortcut.unregisterAll());
app.on("window-all-closed", () => {
  /* stay in tray */
});

/* ---------- IPC ---------- */
const IPC_CAPABILITIES = {
  "screen-guide:open": "screen-guide.open",
  "voice:status": "voice.status", "voice:recognize": "voice.recognize", "voice:cancel": "voice.cancel",
  "embedded:status": "embedded.status", "embedded:install": "embedded.install", "embedded:stop": "embedded.stop",
  "computer:status": "computer.status", "computer:enable": "computer.enable", "computer:stop": "computer.stop", "computer:execute": "computer.execute",
  "secrets:get": "secrets.read", "secrets:set": "secrets.write",
  "ws:choose": "workspace.choose", "ws:root": "workspace.root", "ws:read": "workspace.read", "ws:write": "workspace.write", "ws:list": "workspace.list",
  "ws:run": "process.execute-code", "ws:cmd": "process.execute-command",
  "tasks:record-event": "tasks.record", "tasks:read-events": "tasks.read",
  "tasks:begin-run": "tasks.begin-run", "tasks:begin-task": "tasks.begin-task", "tasks:end-task": "tasks.end-task", "tasks:end-run": "tasks.end-run",
} as const;
type IpcCapability = typeof IPC_CAPABILITIES[keyof typeof IPC_CAPABILITIES];
const assertIpcCapability = (channel: string, capability: IpcCapability) => {
  if (!(channel in IPC_CAPABILITIES) || IPC_CAPABILITIES[channel as keyof typeof IPC_CAPABILITIES] !== capability) {
    throw new Error(`IPC capability mismatch for ${channel}.`);
  }
};
const handle = (channel: keyof typeof IPC_CAPABILITIES, capability: IpcCapability, listener: (event: Electron.IpcMainInvokeEvent, ...args: any[]) => unknown) =>
  ipcMain.handle(channel, (event, ...args) => { assertSender(event); assertIpcCapability(channel, capability); return listener(event, ...args); });
handle("voice:status", "voice.status", () => ({ supported: voice.supported }));
handle("voice:recognize", "voice.recognize", () => {
  if (!win?.isVisible() || !win.isFocused()) throw new Error("Focus Axiom before using your microphone.");
  return voice.recognize();
});
handle("voice:cancel", "voice.cancel", () => voice.cancel());
handle("embedded:status", "embedded.status", () => embedded.status());
handle("embedded:install", "embedded.install", async () => {
  if (!win || win.isDestroyed()) throw new Error("Open Axiom Settings to download a model.");
  const answer = await dialog.showMessageBox(win, { type: "question", title: "Optional local model", message: "Download or verify the free local text model?", detail: "Downloads around 1.12 GB from GitHub and Hugging Face if needed. Uses local disk and CPU. No Ollama or API key. Text only; no vision or PC actions.", buttons: ["Continue", "Cancel"], defaultId: 1, cancelId: 1 });
  if (answer.response !== 0) return embedded.status();
  return embedded.install();
});
handle("embedded:stop", "embedded.stop", () => { embedded.stop(); return embedded.status(); });
handle("screen-guide:open","screen-guide.open",()=>{
  if(!win?.isVisible())return false;
  return showGuide();
});
ipcMain.handle("screen-guide:request",guide.request);
ipcMain.handle("overlay:dictate", async event=>{
  const focused=()=>guide.owns(event) ? guide.focused() :
    !!overlayWin && !overlayWin.isDestroyed() && event.sender===overlayWin.webContents &&
    event.senderFrame===overlayWin.webContents.mainFrame && overlayWin.isFocused() && computer.status().enabled;
  if(!focused())return "";
  const result=await voice.recognize();
  return focused() && result.status==="recognized" && result.confidence>=0.55 ? validateSteeringNote(result.text) ?? "" : "";
});
ipcMain.on("computer:review",event=>{
  assertOverlaySender(event);
  if(computer.status().enabled)showWindow();
});
handle("computer:status", "computer.status", () => computer.status());
handle("computer:enable", "computer.enable", async () => {
  if (!globalShortcut.isRegistered("Control+Alt+Escape")) throw new Error("Ctrl+Alt+Escape is unavailable. Close the app using that shortcut and restart Axiom.");
  const epoch = controlEpoch;
  const answer = await dialog.showMessageBox(win!, {
    type: "question", buttons: ["Cancel", "Enable for this session"], defaultId: 0, cancelId: 0,
    title: "Enable PC control?",
    message: "Allow Kernel Axiom to inspect and control Windows apps?",
    detail: "Visible app text can be sent to your selected AI provider after approval. Clicks, typing and shortcuts ask first. Press Ctrl+Alt+Escape to stop. Access resets when you close or reload Axiom.",
  });
  if (answer.response !== 1 || epoch !== controlEpoch) return computer.status();
  guide.close();
  const status = computer.enable();
  showComputerOverlay();
  return status;
});
handle("computer:stop", "computer.stop", () => stopComputer());
ipcMain.on("computer:overlay-stop", (event) => { assertOverlaySender(event); stopComputer(); });
ipcMain.on("computer:overlay-steer", (event, value: unknown) => {
  assertOverlaySender(event);
  const note = validateSteeringNote(value);
  if (!note) return;
  win?.webContents.send("computer:steer", note);
});
handle("computer:execute", "computer.execute", async (_event, action: unknown) => {
  if (!computer.status().enabled) throw new Error("Enable PC control first.");
  if (computer.status().busy) throw new Error("A computer action is already running.");
  const visible = !!win?.isVisible();
  win?.hide();
  try { return await computer.execute(action); }
  finally { if (visible && !quitting) showWindow(); }
});
ipcMain.on("win:minimize", (e) => { assertSender(e); win?.minimize(); });
ipcMain.on("win:toggle-maximize", (e) => { assertSender(e); win?.isMaximized() ? win.unmaximize() : win?.maximize(); });
ipcMain.on("win:close", (e) => { assertSender(e); win?.close(); });

handle("secrets:get", "secrets.read", (_e, name: string) => {
  const enc = readSecrets()[name];
  if (!enc || !safeStorage.isEncryptionAvailable()) return null;
  return safeStorage.decryptString(Buffer.from(enc, "base64"));
});
handle("secrets:set", "secrets.write", (_e, name: string, value: string) => {
  if (!safeStorage.isEncryptionAvailable()) throw new Error("System encryption is unavailable.");
  const all = readSecrets();
  all[name] = safeStorage.encryptString(value).toString("base64");
  fs.writeFileSync(secretsFile(), JSON.stringify(all));
});

const wsFile = () => path.join(userData(), "workspace.json");
try {
  const saved = JSON.parse(fs.readFileSync(wsFile(), "utf8")).root;
  if (saved && fs.existsSync(saved)) workspaceRoot = saved;
} catch {
  /* none saved */
}
const ws = workspaceApi(() => workspaceRoot);

handle("ws:choose", "workspace.choose", async () => {
  const r = await dialog.showOpenDialog(win!, { properties: ["openDirectory", "createDirectory"] });
  if (!r.canceled) {
    workspaceRoot = path.resolve(r.filePaths[0]);
    fs.writeFileSync(wsFile(), JSON.stringify({ root: workspaceRoot }));
  }
  return workspaceRoot;
});
handle("ws:root", "workspace.root", () => workspaceRoot);
handle("ws:read", "workspace.read", (_e, rel: string) => ws.read(rel));
handle("ws:write", "workspace.write", (_e, rel: string, content: string) => ws.write(rel, content));
handle("ws:list", "workspace.list", (_e, rel: string) => ws.list(rel));
async function approveLocalExecution(title: string, command: string) {
  if (!win || win.isDestroyed()) throw new Error("The desktop window is unavailable.");
  const preview = assertApprovalInput(command);
  const answer = await dialog.showMessageBox(win, {
    type: "warning",
    buttons: ["Cancel", "Run once"],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
    title,
    message: process.platform === "win32" ? "Run once in a restricted Windows AppContainer?" : "This code will run with your OS account permissions.",
    detail: (process.platform === "win32"
      ? "The command runs against a staged copy of the selected workspace. Windows grants the isolated process access to that copy and required runtime files only; no network capabilities are granted. Changes are copied back when the original files have not changed. This is process isolation, not a disposable virtual machine."
      : "The selected workspace is only a working directory, not a security sandbox. This process may read or change files elsewhere and access network resources.")
      + " Only continue if you trust the command.\n\n" + preview,
  });
  return answer.response === 1;
}
handle("tasks:begin-run", "tasks.begin-run", (event) => taskAuthorizations.beginRun(event.sender.id));
handle("tasks:begin-task", "tasks.begin-task", (event, runToken: string, taskId: string) => taskAuthorizations.beginTask(event.sender.id, runToken, taskId));
handle("tasks:end-task", "tasks.end-task", (event, runToken: string, taskToken: string) => {
  const ended = taskAuthorizations.endTask(event.sender.id, runToken, taskToken);
  if (ended) stopWorkspaceTask(taskToken);
  return ended;
});
handle("tasks:end-run", "tasks.end-run", (event, runToken: string) => {
  const activeToken = taskAuthorizations.activeTaskToken(event.sender.id, runToken);
  if (activeToken) stopWorkspaceTask(activeToken);
  return taskAuthorizations.endRun(event.sender.id, runToken);
});
handle("ws:run", "process.execute-code", async (event, code: string, lang: string, runToken: string, taskToken: string) => {
  if (!taskAuthorizations.resolve(event.sender.id, runToken, taskToken)) throw new Error("A main-process active task scope is required.");
  assertApprovalInput(code);
  if (lang !== "javascript" && lang !== "js" && lang !== "python" && lang !== "py") throw new Error("Unsupported execution language.");
  const approved = await authorizeExecution({
    grants: executionGrants,
    taskToken,
    capability: "process.execute-code",
    approve: () => approveLocalExecution("Approve code execution", code),
    isTaskActive: () => taskAuthorizations.resolve(event.sender.id, runToken, taskToken) !== null,
  });
  if (!approved) return { stdout: "", stderr: "Cancelled by user.", code: -1 };
  return ws.run(code, lang, taskToken);
});
handle("ws:cmd", "process.execute-command", async (event, command: string, runToken: string, taskToken: string) => {
  if (!taskAuthorizations.resolve(event.sender.id, runToken, taskToken)) throw new Error("A main-process active task scope is required.");
  if (typeof command !== "string" || !command.trim()) throw new Error("Command is invalid.");
  assertApprovalInput(command);
  const approved = await authorizeExecution({
    grants: executionGrants,
    taskToken,
    capability: "process.execute-command",
    approve: () => approveLocalExecution("Approve command execution", command),
    isTaskActive: () => taskAuthorizations.resolve(event.sender.id, runToken, taskToken) !== null,
  });
  if (!approved) return { stdout: "", stderr: "Cancelled by user.", code: -1 };
  return ws.cmd(command, taskToken);
});


handle("tasks:record-event", "tasks.record", (_event, event: unknown) => {
  if (overlayWin && !overlayWin.isDestroyed() && computer.status().enabled && event && typeof event==="object") {
    const {kind,state,status}=event as {kind?:string;state?:string;status?:string};
    // Keep app content and model-supplied labels out of the floating panel.
    const progress = kind==="task-started" ? "Working" :
      kind==="task-stopped" ? "Task stopped" : kind==="task-failed" ? "Task needs attention" :
      kind==="task-finished" ? "Task finished" : kind==="approval" ? "Decision received" :
      kind==="step" && status==="running" ? "Working on a step" :
      kind==="status" ? (state==="needs-approval" ? "Waiting for approval" : state==="speaking" ? "Writing a reply" : "Working") : "";
    if(progress)overlayWin.webContents.send("computer:progress",progress);
  }
  return appendTaskEvent(path.join(userData(),"task-journal"),event);
});
handle("tasks:read-events", "tasks.read", (_event, taskId: string, limit?: number) => readTaskEvents(path.join(userData(), "task-journal"), taskId, limit));
