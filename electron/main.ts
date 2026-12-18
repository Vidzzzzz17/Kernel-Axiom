import { app, BrowserWindow, Menu, Tray, globalShortcut, ipcMain, nativeImage, net, protocol, safeStorage, shell, dialog, screen, session, desktopCapturer } from "electron";
import { autoUpdater } from "electron-updater";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { workspaceApi } from "./workspace";
import { recoverWindowBounds } from "./window-bounds";
import { computerApi } from "./computer";
import { proxyApi } from "./api-proxy";
import { EmbeddedEngine } from "./embedded-engine.mjs";
import { embeddedProxy } from "./embedded-proxy.mjs";
const embedded = new EmbeddedEngine(process.env.LOCALAPPDATA || app.getPath("userData"));
import { findLocalVision, guideFromFrame, screenQuestion, ScreenConversation } from "./screen-guide";
import { CameraGrant } from "./camera-policy";
import { ScreenWatch, parsePointer, parseWatchCondition } from "./screen-watch";
import { safeReadback, waitForMicrophone, windowsVoice } from "./windows-voice";
import { canShowPin, getWindowGeometry, matchingFrame, pinPoint, type PhysicalPoint, type PointerAnchor } from "./desktop-pointer";

const DEV_URL = process.env.KERNEL_DEV_URL ?? "http://localhost:8080";
const isDev = !app.isPackaged;
const userData = () => app.getPath("userData");
const resource = (...p: string[]) => path.join(app.getAppPath(), ...p);

let win: BrowserWindow | null = null;
let tray: Tray | null = null;
let quitting = false;
let workspaceRoot: string | null = null;
const computer = computerApi(path.join(__dirname.replace(/app\.asar(?=[\\/])/, "app.asar.unpacked"), "computer.ps1"), process.pid);
let controlEpoch = 0;
let overlay: BrowserWindow | null = null;
let overlayState = { running: false, blocked: false, pending: false, label: "", reply: "" };
const overlayUrl = pathToFileURL(path.join(__dirname, "overlay.html")).href;
const overlaySnapshot = () => ({ ...overlayState, enabled: computer.status().enabled });
const publishOverlay = () => {
  if (overlay && !overlay.isDestroyed()) overlay.webContents.send("overlay:state", overlaySnapshot());
};
function assertOverlay(event: Electron.IpcMainInvokeEvent | Electron.IpcMainEvent) {
  if (!overlay || event.sender !== overlay.webContents || event.senderFrame !== overlay.webContents.mainFrame ||
      event.senderFrame.url !== overlayUrl) throw new Error("Untrusted PC overlay request.");
}
let hoverRing: BrowserWindow | undefined;
let pendingPin: { source: string; panel: BrowserWindow; anchor: PointerAnchor; expires: number } | undefined;
let pointerEpoch = 0;
const nativeGeometry = () => path.join(__dirname.replace(/app\.asar(?=[\\/])/, "app.asar.unpacked"), "window-geometry.ps1");
function clearDesktopPointer() {
  pointerEpoch++;
  const ring = hoverRing;
  hoverRing = undefined;
  pendingPin = undefined;
  if (ring && !ring.isDestroyed()) ring.destroy();
}
async function showDesktopPointer(point: PhysicalPoint, epoch: number) {
  const center = screen.screenToDipPoint(point);
  const size = 68;
  const marker = new BrowserWindow({
    x: center.x - size / 2, y: center.y - size / 2, width: size, height: size,
    title: "Axiom Desktop Pointer", frame: false, transparent: true, show: false, focusable: false,
    alwaysOnTop: true, skipTaskbar: true, resizable: false, movable: false,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, devTools: false },
  });
  hoverRing = marker;
  marker.setIgnoreMouseEvents(true);
  marker.setContentProtection(true);
  marker.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  marker.webContents.on("will-navigate", event => event.preventDefault());
  marker.once("closed", () => { if (hoverRing === marker) hoverRing = undefined; });
  const html = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>Axiom Desktop Pointer</title><style>html,body{background:transparent;margin:0}div{position:absolute;inset:7px;border:4px solid #ffe45b;border-radius:100%;box-shadow:0 0 0 2px #202020,0 2px 10px #0008}span{position:absolute;top:31px;left:31px;width:6px;height:6px;border-radius:100%;background:#ffe45b;box-shadow:0 0 0 1px #202020}</style><div></div><span></span>`;
  try {
    await marker.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html));
    if (epoch !== pointerEpoch || marker.isDestroyed()) return;
    marker.showInactive();
    setTimeout(() => { if (!marker.isDestroyed()) marker.destroy(); }, 1600);
  } catch {
    if (!marker.isDestroyed()) marker.destroy();
    throw new Error("Couldn’t draw the desktop pointer.");
  }
}
let selectedWindow: { id: string; panel: BrowserWindow; expires: number } | undefined;
let sharingWindow: string | undefined;
let screenConversation: ScreenConversation | undefined;
let guideTask: AbortController | undefined;
const cameraGrant = new CameraGrant();
let cameraConversation: ScreenConversation | undefined;
let cameraTask: AbortController | undefined;
let cameraExpiry: ReturnType<typeof setTimeout> | undefined;
let visionCheckTask: AbortController | undefined;
function stopCamera(message = "Camera stopped. Start it again when you are ready.") {
  visionCheckTask?.abort(); visionCheckTask = undefined;
  const wasGranted = cameraGrant.pendingOrActive;
  cameraGrant.stop(); cameraConversation = undefined; cameraTask?.abort(); cameraTask = undefined;
  if (cameraExpiry) clearTimeout(cameraExpiry); cameraExpiry = undefined;
  if (wasGranted && overlay && !overlay.isDestroyed()) overlay.webContents.send("camera:stopped", message);
}
let voiceTask: AbortController | undefined;
let voiceSession: { timer: ReturnType<typeof setTimeout>; remaining: number; spokenSkip: boolean } | undefined;
let sessionReadback: AbortController | undefined;
let skipListener: AbortController | undefined;
let skipWorker: Promise<string> | undefined;
const VOICE_SESSION_MS = 90_000;
const VOICE_SESSION_TURNS = 4;
const watch = new ScreenWatch();
function stopVoice() {
  skipListener?.abort();
  skipListener = undefined;
  sessionReadback = undefined;
  voiceTask?.abort();
  voiceTask = undefined;
}
const voiceScript = () => path.join(__dirname.replace(/app\.asar(?=[\\/])/, "app.asar.unpacked"), "windows-voice.ps1");
function stopVoiceSession() {
  if (!voiceSession) return;
  clearTimeout(voiceSession.timer);
  voiceSession = undefined;
  stopVoice();
  guideTask?.abort();
}
function stopWatch() { watch.stop(); guideTask?.abort(); }
const windowSources = async () => (await desktopCapturer.getSources({
  types: ["window"], thumbnailSize: { width: 0, height: 0 }, fetchWindowIcons: false,
})).filter(source => source.id.startsWith("window:") && source.name.trim() &&
  !/^(Kernel Axiom|Axiom PC Command)$/i.test(source.name.trim()));
function stopScreenGuide() {
  stopCamera();
  clearDesktopPointer();
  selectedWindow = undefined;
  sharingWindow = undefined;
  screenConversation = undefined;
  stopVoiceSession();
  stopWatch();
  stopVoice();
  guideTask = undefined;
}
function resizeScreenGuide(open: boolean) {
  if (!overlay || overlay.isDestroyed()) return;
  const bounds = overlay.getBounds();
  const area = screen.getDisplayMatching(bounds).workArea;
  const height = Math.min(open ? 570 : 241, area.height);
  const width = Math.min(open ? 420 : 398, area.width);
  const x = Math.max(area.x, Math.min(bounds.x, area.x + area.width - width));
  const y = Math.max(area.y, Math.min(bounds.y, area.y + area.height - height));
  overlay.setBounds({ x, y, width, height });
}
function stopComputer() {
  controlEpoch++;
  const status = computer.stop();
  overlayState = { running: false, blocked: false, pending: false, label: "", reply: "" };
  publishOverlay();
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
app.on("second-instance", () => { if (app.isReady() && !quitting) showWindow(); });

/* ---------- window state ---------- */
const stateFile = () => path.join(userData(), "window-state.json");
const loadBounds = () => {
  let saved: unknown;
  try { saved = JSON.parse(fs.readFileSync(stateFile(), "utf8")); } catch { /* use connected display */ }
  return recoverWindowBounds(saved, screen.getPrimaryDisplay().workArea, screen.getAllDisplays().map(display => display.workArea));
};
const saveBounds = () => {
  if (!win || win.isDestroyed() || win.isMinimized()) return;
  try {
    fs.writeFileSync(stateFile(), JSON.stringify({ ...win.getNormalBounds(), maximized: win.isMaximized() }));
  } catch (error) {
    console.warn("Could not save main window position:", error instanceof Error ? error.message : "Unknown error");
  }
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
  const { maximized, ...b } = loadBounds();
  const current = new BrowserWindow({
    ...b,
    minWidth: Math.min(960, b.width),
    minHeight: Math.min(640, b.height),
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
  win = current;
  if (maximized) current.maximize();
  const reveal = () => { if (!quitting && win === current && !current.isDestroyed() && !current.isVisible()) current.show(); };
  current.once("ready-to-show", reveal);
  current.on("closed", () => { if (win === current) win = null; });
  win.on("resize", saveBounds);
  win.on("move", saveBounds);
  win.on("close", (e) => {
    stopComputer();
    if (!quitting && tray) {
      e.preventDefault();
      current.hide();
    } else if (!quitting) {
      quitting = true;
      app.quit();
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
  win.webContents.on("did-start-navigation", (_event, _url, _inPlace, isMainFrame) => { if (isMainFrame) stopComputer(); });
  win.webContents.on("render-process-gone", stopComputer);
  void current.loadURL(isDev ? DEV_URL : "app://kernel/").then(reveal).catch((error: unknown) => {
    if (quitting || win !== current || current.isDestroyed()) return;
    console.error("Kernel Axiom could not start:", error instanceof Error ? error.message : error);
    dialog.showErrorBox("Kernel Axiom could not start", "The application could not open its interface. Close Kernel Axiom completely, then reopen it. If this persists, reinstall the official Windows installer.");
    quitting = true;
    app.quit();
  });
}

function openPcCommand() {
  if (process.platform !== "win32") return;
  if (overlay) { overlay.close(); return; }
  const { x, y, width, height } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  const isolated = session.fromPartition("axiom-pc-overlay");
  isolated.setDisplayMediaRequestHandler((request, callback) => {
    const selection = selectedWindow;
    selectedWindow = undefined;
    if (cameraGrant.pendingOrActive || !selection || selection.panel !== overlay || Date.now() > selection.expires ||
        request.frame !== selection.panel.webContents.mainFrame || request.frame?.url !== overlayUrl ||
        !request.userGesture || !request.videoRequested || request.audioRequested || computer.status().enabled) {
      callback(null);
      return;
    }
    // This is a one-shot, panel-bound grant for the window the user picked.
    sharingWindow = selection.id;
    screenConversation = new ScreenConversation();
    void windowSources().then(sources => {
      const source = sources.find(item => item.id === selection.id);
      if (!source || selection.panel !== overlay || sharingWindow !== selection.id || computer.status().enabled) {
        if (overlay === selection.panel && sharingWindow === selection.id) stopScreenGuide();
        callback(null);
        return;
      }
      callback({ video: source });
    }, () => { if (overlay === selection.panel) stopScreenGuide(); callback(null); });
  });
  isolated.setPermissionRequestHandler((wc, permission, callback, details) => {
    const panel=overlay;
    const trusted=!!panel && wc === panel.webContents && details.isMainFrame && details.requestingUrl === overlayUrl;
    if (!trusted || !panel) { callback(false); return; }
    const types="mediaTypes" in details ? details.mediaTypes ?? [] : [];
    if (permission === "media" && (cameraGrant.pendingOrActive || types.includes("video"))) {
      callback(!computer.status().enabled && !sharingWindow && !selectedWindow &&
        cameraGrant.permit(panel.id,panel.isFocused(),types));
      return;
    }
    callback((permission === "display-capture" && !!(selectedWindow || sharingWindow)) ||
      (permission === "media" && types.length === 1 && types[0] === "audio"));
  });
  isolated.setPermissionCheckHandler((wc, permission, _origin, details) =>
    wc === overlay?.webContents && details.isMainFrame && ((permission === "display-capture" && !cameraGrant.pendingOrActive && !!(selectedWindow || sharingWindow)) ||
      (permission === "media" && !cameraGrant.pendingOrActive && details.mediaType === "audio")));
  const panel = new BrowserWindow({
    x: x + Math.max(0, width - 418), y: y + Math.max(0, height - 261),
    width: 398, height: 241, frame: false, transparent: true, resizable: false,
    alwaysOnTop: true, skipTaskbar: true, show: false,
    webPreferences: { preload: path.join(__dirname, "overlay-preload.cjs"), session: isolated,
      sandbox: true, contextIsolation: true, nodeIntegration: false, devTools: false },
  });
  overlay = panel;
  panel.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  panel.webContents.on("will-navigate", event => event.preventDefault());
  panel.webContents.on("render-process-gone", () => panel.destroy());
  panel.once("ready-to-show", () => { if (!panel.isDestroyed()) panel.show(); });
  panel.on("blur", () => { stopVoiceSession(); stopCamera("Camera stopped because Axiom lost focus."); });
  panel.on("closed", () => {
    if (overlay === panel) { stopScreenGuide(); overlay = null; stopComputer(); }
  });
  void panel.loadURL(overlayUrl).catch(() => { if (!panel.isDestroyed()) panel.destroy(); });
}

function dismissPcCommand() {
  if (overlay) overlay.close();
  else stopComputer();
}

function showWindow(focusBar = false) {
  if (quitting || !app.isReady()) return;
  if (!win || win.isDestroyed()) return createWindow();
  if (win.isMinimized()) win.restore();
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

  try {
    tray = new Tray(nativeImage.createFromPath(resource("build", "tray.png")));
    tray.setToolTip("Kernel Axiom");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Open Kernel Axiom", click: () => showWindow() },
      ...(process.platform === "win32" ? [{ label: "PC Command", click: () => openPcCommand() }] : []),
      { label: "Stop PC control", click: dismissPcCommand },
      { type: "separator" },
      { label: "Quit", click: () => { quitting = true; app.quit(); } },
    ]),
  );
    tray.on("click", () => showWindow());
  } catch (error) {
    if (tray && !tray.isDestroyed()) tray.destroy();
    tray = null;
    console.warn("System tray unavailable:", error instanceof Error ? error.message : "Unknown error");
  }

  globalShortcut.register("Control+Space", () => {
    if (process.platform === "win32") return openPcCommand();
    if (win?.isVisible() && win.isFocused()) win.hide();
    else showWindow(true);
  });

  globalShortcut.register("Control+Alt+Escape", dismissPcCommand);
  // Draft/unsigned previews should not download stable or older update packages.
  if (!isDev && !app.getVersion().includes("-")) autoUpdater.checkForUpdatesAndNotify().catch(() => undefined);
}).catch((error: unknown) => {
  console.error("Kernel Axiom startup failed:", error instanceof Error ? error.message : error);
  dialog.showErrorBox("Kernel Axiom could not start", "The desktop application could not finish startup. Close the app, reopen it, or reinstall the official Windows installer.");
  quitting = true;
  app.quit();
});

app.on("before-quit", () => { quitting = true; embedded.stop(); dismissPcCommand(); });
app.on("will-quit", () => globalShortcut.unregisterAll());
app.on("window-all-closed", () => {
  if (!tray && !quitting) app.quit(); // Only stay resident when a tray is actually available.
});

/* ---------- IPC ---------- */
const handle = (channel: string, listener: (event: Electron.IpcMainInvokeEvent, ...args: any[]) => unknown) =>
  ipcMain.handle(channel, (event, ...args) => { assertSender(event); return listener(event, ...args); });
handle("embedded:status", () => embedded.status());
handle("embedded:install", async () => {
  const answer = await dialog.showMessageBox(win!, {type:"question",title:"Optional local model",message:"Download the free local text model?",detail:"Downloads around 1.12 GB from GitHub and Hugging Face; uses local disk and CPU. No Ollama or API key. Vision and PC tools are not supported.",buttons:["Download","Cancel"],defaultId:1,cancelId:1});
  if(answer.response!==0) return embedded.status();
  return embedded.install();
});
handle("embedded:stop", () => { embedded.stop(); return embedded.status(); });
handle("computer:overlay", () => { openPcCommand(); });
handle("computer:overlay-state", (_event, value: typeof overlayState) => {
  overlayState = {
    running: value?.running === true, blocked: value?.blocked === true, pending: value?.pending === true,
    label: typeof value?.label === "string" ? value.label.slice(0, 180) : "",
    reply: typeof value?.reply === "string" ? value.reply.slice(-240) : "",
  };
  publishOverlay();
});
ipcMain.handle("vision:check", async event => {
  assertOverlay(event);
  const panel = overlay;
  if (!panel?.isFocused() || computer.status().enabled || computer.status().busy ||
      cameraTask || guideTask || voiceTask || voiceSession || watch.active || visionCheckTask) {
    throw new Error("Finish the current task or stop PC control before checking local vision.");
  }
  const task = new AbortController();
  visionCheckTask = task;
  const timer = setTimeout(() => task.abort(), 17_000);
  try {
    const route = await findLocalVision(task.signal);
    if (visionCheckTask !== task || overlay !== panel || !panel.isFocused()) throw new Error("Local vision check stopped.");
    return route;
  } catch (error) {
    if (task.signal.aborted) throw new Error("Local vision check stopped or timed out. Try again.");
    throw error;
  } finally {
    clearTimeout(timer);
    if (visionCheckTask === task) visionCheckTask = undefined;
  }
});
ipcMain.on("vision:cancel-check", event => { assertOverlay(event); visionCheckTask?.abort(); visionCheckTask = undefined; });
ipcMain.handle("camera:open", event => {
  assertOverlay(event);
  if (!overlay?.isFocused() || sharingWindow || selectedWindow || cameraGrant.pendingOrActive ||
      computer.status().enabled || computer.status().busy || !globalShortcut.isRegistered("Control+Alt+Escape"))
    throw new Error("Stop Screen Guide or PC control first; emergency stop must be available.");
  resizeScreenGuide(true);
});
ipcMain.handle("camera:prepare", event => {
  assertOverlay(event);
  if (!overlay?.isFocused() || sharingWindow || selectedWindow || computer.status().enabled || computer.status().busy)
    throw new Error("Stop Screen Guide or PC control before starting the camera.");
  cameraGrant.prepare(overlay.id,true);
  cameraExpiry=setTimeout(() => stopCamera("Camera permission timed out. Try Start camera again."),15_000);
});
ipcMain.handle("camera:ready", event => {
  assertOverlay(event);
  if (!overlay || computer.status().enabled || sharingWindow || selectedWindow) throw new Error("Camera sharing is unavailable.");
  cameraGrant.ready(overlay.id,overlay.isFocused());
  if (cameraExpiry) clearTimeout(cameraExpiry);cameraExpiry=undefined;
  cameraConversation=new ScreenConversation();
});
ipcMain.handle("camera:ask", async (event,question:unknown,jpeg:unknown) => {
  assertOverlay(event);
  const panel=overlay, conversation=cameraConversation;
  if (!panel || !conversation || !cameraGrant.active(panel.id,panel.isFocused()) || cameraTask ||
      computer.status().enabled || sharingWindow || selectedWindow) throw new Error("Start the camera before asking.");
  const data=screenQuestion(question,jpeg),task=new AbortController();
  cameraTask=task;
  const timer=setTimeout(()=>task.abort(),120_000);
  try {
    const answer=await guideFromFrame(data.question,data.jpeg,task.signal,()=>undefined,undefined,"ask",conversation.snapshot());
    task.signal.throwIfAborted();
    if (!cameraGrant.active(panel.id,panel.isFocused()) || cameraConversation!==conversation || overlay!==panel)
      throw new Error("Camera sharing stopped.");
    conversation.remember(data.question,answer);
    return answer;
  } catch(error) {
    if (task.signal.aborted) throw new Error("Camera request stopped or timed out.");
    throw error;
  } finally { clearTimeout(timer); if(cameraTask===task)cameraTask=undefined; }
});
ipcMain.on("camera:stop", (event, collapse:unknown) => {
  assertOverlay(event);stopCamera();if(collapse===true)resizeScreenGuide(false);
});
ipcMain.handle("guide:open", async event => {
  assertOverlay(event);
  if (cameraGrant.pendingOrActive || computer.status().enabled || computer.status().busy) throw new Error("Stop Camera Guide or PC control before opening Screen Guide.");
  if (!globalShortcut.isRegistered("Control+Alt+Escape")) throw new Error("Emergency stop shortcut is unavailable.");
  const panel = overlay;
  const sources = await windowSources();
  if (overlay !== panel) return [];
  resizeScreenGuide(true);
  return sources.slice(0, 100).map(source => ({ id: source.id, title: source.name.slice(0, 160) }));
});
ipcMain.handle("guide:select", (event, id: unknown) => {
  assertOverlay(event);
  if (!overlay?.isFocused() || cameraGrant.pendingOrActive || sharingWindow || computer.status().enabled ||
      typeof id !== "string" || !/^window:[0-9]{1,20}:[0-9]{1,12}$/.test(id)) {
    throw new Error("Screen selection is unavailable.");
  }
  selectedWindow = { id, panel: overlay, expires: Date.now() + 8000 };
});
ipcMain.handle("guide:watch-start", (event, question: unknown, until: unknown) => {
  assertOverlay(event);
  if (!overlay?.isFocused() || !sharingWindow || guideTask || voiceSession || computer.status().enabled || typeof question !== "string") {
    throw new Error("Choose a window and an instruction before starting Watch.");
  }
  return watch.start(sharingWindow, question, until === true);
});
ipcMain.on("guide:watch-stop", event => { assertOverlay(event); stopWatch(); });
ipcMain.handle("guide:voice-session-start", (event, spokenSkip: unknown) => {
  assertOverlay(event);
  if (!overlay?.isFocused() || !sharingWindow || computer.status().enabled ||
      voiceSession || voiceTask || guideTask || watch.active) {
    throw new Error("Finish the current Screen Guide turn first.");
  }
  voiceSession = { timer: setTimeout(stopVoiceSession, VOICE_SESSION_MS), remaining: VOICE_SESSION_TURNS, spokenSkip: spokenSkip === true };
  return { duration: VOICE_SESSION_MS, turns: VOICE_SESSION_TURNS };
});
ipcMain.on("guide:voice-session-end", event => { assertOverlay(event); stopVoiceSession(); });
ipcMain.on("guide:voice-session-skip", event => {
  assertOverlay(event);
  if (!voiceSession || !overlay?.isFocused() || !sharingWindow || computer.status().enabled) return;
  // End only this answer. Keep the original session timer and turn budget.
  stopVoice();
  guideTask?.abort();
});
ipcMain.handle("guide:voice-listen-for-skip", async event => {
  assertOverlay(event);
  const session = voiceSession;
  const readback = sessionReadback;
  if (!session?.spokenSkip || session.remaining <= 0 || !readback || skipListener || skipWorker ||
      !overlay?.isFocused() || !sharingWindow || computer.status().enabled) return false;
  const task = new AbortController();
  skipListener = task;
  const worker = windowsVoice(voiceScript(), "skip", "", task.signal);
  skipWorker = worker;
  try {
    const result = await worker;
    return !task.signal.aborted && voiceSession === session && sessionReadback === readback &&
      overlay?.isFocused() === true && result === "skip";
  } catch { return false; }
  finally {
    if (skipListener === task) skipListener = undefined;
    if (skipWorker === worker) skipWorker = undefined;
  }
});
ipcMain.handle("guide:voice", async (event, mode: unknown, text: unknown, sessionMode: unknown) => {
  assertOverlay(event);
  if (!overlay?.isFocused() || !sharingWindow || computer.status().enabled || voiceTask ||
    (mode !== "listen" && mode !== "speak") || typeof text !== "string" || text.length > 700 ||
      (sessionMode === true ? !voiceSession : !!voiceSession)) {
    throw new Error("Local voice is unavailable right now.");
  }
  if (mode === "listen" && voiceSession) {
    if (voiceSession.remaining <= 0) throw new Error("Voice session reached its question limit.");
    voiceSession.remaining--;
  }
  const task = new AbortController();
  voiceTask = task;
  if (mode === "speak" && voiceSession?.spokenSkip) sessionReadback = task;
  try {
    if (mode === "listen" && skipWorker) {
      const grant = voiceSession;
      const source = sharingWindow;
      await waitForMicrophone(skipWorker, task.signal);
      if (!overlay?.isFocused() || source !== sharingWindow || grant !== voiceSession || computer.status().enabled) {
        throw new Error("Screen Guide listening stopped.");
      }
    }
    const message = mode === "listen" ? "" : sessionReadback === task ? safeReadback(text) : text;
    return await windowsVoice(voiceScript(), mode, message, task.signal);
  } finally {
    if (sessionReadback === task) {
      skipListener?.abort();
      skipListener = sessionReadback = undefined;
    }
    if (voiceTask === task) voiceTask = undefined;
  }
});
ipcMain.on("guide:cancel-request", event => {
  assertOverlay(event);
  stopVoiceSession();
  if (!watch.active) guideTask?.abort();
  stopVoice();
});
ipcMain.on("guide:voice-stop", event => { assertOverlay(event); stopVoice(); });
ipcMain.handle("guide:new-topic", event => {
  assertOverlay(event);
  if (!overlay?.isFocused() || !sharingWindow || guideTask || voiceTask || voiceSession || watch.active ||
      computer.status().enabled) throw new Error("Finish the current Screen Guide turn first.");
  clearDesktopPointer();
  screenConversation = new ScreenConversation();
});
ipcMain.handle("guide:desktop-pointer", async event => {
  assertOverlay(event);
  const pin = pendingPin;
  if (!pin || !overlay?.isFocused() || pin.panel !== overlay || pin.source !== sharingWindow || guideTask ||
    computer.status().enabled || Date.now() > pin.expires) throw new Error("The desktop pointer expired. Run Point again.");
  pendingPin = undefined;
  const epoch = ++pointerEpoch;
  const actual = await getWindowGeometry(nativeGeometry(), pin.source, pin.anchor.point).catch(() => null);
  if (epoch !== pointerEpoch || !actual || overlay !== pin.panel || !overlay.isFocused() || sharingWindow !== pin.source ||
      Date.now() > pin.expires || !canShowPin(pin.anchor, actual)) {
    throw new Error("That spot is covered or the window moved. Keep it visible and run Point again.");
  }
  await showDesktopPointer(pin.anchor.point, epoch);
});
ipcMain.handle("guide:ask", async (event, question: unknown, jpeg: unknown, mode: unknown, size: unknown) => {
  assertOverlay(event);
  const watching = mode === "watch" || mode === "watch-until";
  if (!overlay || !sharingWindow || guideTask || computer.status().enabled ||
      (mode !== "ask" && mode !== "watch" && mode !== "watch-until" && mode !== "point") ||
      (!watching && (!overlay.isFocused() || watch.active))) {
    throw new Error("Start sharing a window before asking.");
  }
  const data = screenQuestion(question, jpeg);
  const panel = overlay;
  const sourceId = sharingWindow;
  const conversation = screenConversation;
  clearDesktopPointer();
  const pointerCapture = pointerEpoch;
  const started = Date.now();
  const dimensions = size as { width: number; height: number } | null;
  const analyze = !watching || watch.take(sourceId, data.question, data.jpeg, mode === "watch-until");
  const task = new AbortController();
  guideTask = task;
  const timeout = setTimeout(() => task.abort(), watching ? watch.remaining : 120000);
  try {
    if (!(await windowSources()).some(source => source.id === sourceId)) throw new Error("The shared window is no longer available.");
    task.signal.throwIfAborted();
    if (overlay !== panel || sharingWindow !== sourceId) throw new Error("Window sharing stopped.");
    if (!analyze) return { text: "", point: null, skipped: true };
    const geometry = mode === "point" && dimensions && typeof dimensions === "object"
      ? await getWindowGeometry(nativeGeometry(), sourceId).catch(() => null) : null;
    task.signal.throwIfAborted();
    const answer = await guideFromFrame(data.question, data.jpeg, task.signal, delta => {
      if (mode !== "point" && overlay === panel && !panel.isDestroyed() && guideTask === task && !task.signal.aborted) {
        panel.webContents.send("guide:delta", delta);
      }
    }, undefined, mode, conversation?.snapshot());
    task.signal.throwIfAborted();
    if (overlay !== panel || screenConversation !== conversation || sharingWindow !== sourceId) {
      throw new Error("Window sharing stopped.");
    }
    if (mode === "ask") conversation?.remember(data.question, answer);
    if (mode === "watch-until") {
      const result = parseWatchCondition(answer);
      if (result.matched) watch.stop();
      return { ...result, point: null };
    }
    if (mode !== "point") return { text: answer, point: null };
    const result = parsePointer(answer);
    const anchor = geometry && dimensions && result.point && matchingFrame(geometry, dimensions)
      ? pinPoint(geometry, dimensions, result.point) : null;
    if (anchor && !task.signal.aborted && pointerCapture === pointerEpoch && sharingWindow === sourceId && overlay === panel &&
        Date.now() < started + 120000) {
      pendingPin = { source: sourceId, panel, anchor, expires: Math.min(Date.now() + 15000, started + 120000) };
    }
    return { ...result, desktop: Boolean(pendingPin) };
  } catch (error) {
    if (task.signal.aborted) throw new Error("Screen Guide request stopped or timed out.");
    throw error;
  } finally {
    clearTimeout(timeout);
    if (guideTask === task) guideTask = undefined;
  }
});
ipcMain.on("guide:stop", (event, collapse: unknown) => {
  assertOverlay(event);
  stopScreenGuide();
  if (collapse === true) resizeScreenGuide(false);
});
ipcMain.handle("overlay:state", event => { assertOverlay(event); return overlaySnapshot(); });
ipcMain.handle("overlay:send", (event, value: unknown) => {
  assertOverlay(event);
  if (!win || !computer.status().enabled || overlayState.blocked || typeof value !== "string" ||
      !value.trim() || value.length > 2000) throw new Error("PC command is unavailable.");
  win.webContents.send("computer:overlay-command", value.trim());
});
ipcMain.on("overlay:setup", event => {
  assertOverlay(event);
  showWindow();
  win?.webContents.send("computer:overlay-setup");
});
ipcMain.on("overlay:review", event => {
  assertOverlay(event);
  showWindow();
});
ipcMain.on("overlay:stop", event => { assertOverlay(event); dismissPcCommand(); });
handle("computer:status", () => computer.status());
handle("computer:enable", async () => {
  if (cameraGrant.pendingOrActive || sharingWindow || selectedWindow) throw new Error("Stop Screen Guide before enabling PC control.");
  if (!globalShortcut.isRegistered("Control+Alt+Escape")) throw new Error("Ctrl+Alt+Escape is unavailable. Close the app using that shortcut and restart Axiom.");
  const epoch = controlEpoch;
  const answer = await dialog.showMessageBox(win!, {
    type: "question", buttons: ["Cancel", "Enable for this session"], defaultId: 0, cancelId: 0,
    title: "Enable PC control?",
    message: "Allow Kernel Axiom to inspect and control Windows apps?",
    detail: "Visible app text can be sent to your selected AI provider after approval. Clicks, typing and shortcuts ask first. Press Ctrl+Alt+Escape to stop. Access resets when you close or reload Axiom.",
  });
  if (answer.response !== 1 || epoch !== controlEpoch || cameraGrant.pendingOrActive || sharingWindow || selectedWindow) return computer.status();
  const status = computer.enable();
  publishOverlay();
  return status;
});
handle("computer:stop", () => stopComputer());
handle("computer:execute", async (_event, action: unknown) => {
  if (!computer.status().enabled) throw new Error("Enable PC control first.");
  if (computer.status().busy) throw new Error("A computer action is already running.");
  const visible = !!win?.isVisible();
  const panel = overlay;
  win?.hide();
  panel?.hide();
  try { return await computer.execute(action); }
  finally {
    if (!quitting && panel && overlay === panel && !panel.isDestroyed()) panel.showInactive();
    else if (visible && !quitting && !panel) showWindow();
  }
});
ipcMain.on("win:minimize", (e) => { assertSender(e); win?.minimize(); });
ipcMain.on("win:toggle-maximize", (e) => { assertSender(e); win?.isMaximized() ? win.unmaximize() : win?.maximize(); });
ipcMain.on("win:close", (e) => { assertSender(e); win?.close(); });

handle("secrets:get", (_e, name: string) => {
  const enc = readSecrets()[name];
  if (!enc || !safeStorage.isEncryptionAvailable()) return null;
  return safeStorage.decryptString(Buffer.from(enc, "base64"));
});
handle("secrets:set", (_e, name: string, value: string) => {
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

handle("ws:choose", async () => {
  const r = await dialog.showOpenDialog(win!, { properties: ["openDirectory", "createDirectory"] });
  if (!r.canceled) {
    workspaceRoot = path.resolve(r.filePaths[0]);
    fs.writeFileSync(wsFile(), JSON.stringify({ root: workspaceRoot }));
  }
  return workspaceRoot;
});
handle("ws:root", () => workspaceRoot);
handle("ws:read", (_e, rel: string) => ws.read(rel));
handle("ws:write", (_e, rel: string, content: string) => ws.write(rel, content));
handle("ws:list", (_e, rel: string) => ws.list(rel));
handle("ws:run", (_e, code: string, lang: string) => ws.run(code, lang));
handle("ws:cmd", (_e, command: string) => ws.cmd(command));

