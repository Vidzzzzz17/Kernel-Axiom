# Kernel Axiom

A local-first AI assistant with a white interface and the original tan-square blue-bot logo. Chats and notes stay on-device. Model requests and approved app text go to your selected provider. API keys use Electron safeStorage on desktop and memory only in the browser.

## Run on Windows

Install Node.js 24 and Bun:

```powershell
bun install --frozen-lockfile
bun run dev
# In a second terminal:
bun run electron:dev
```

Complete onboarding, then open **PC setup** in the top bar:

1. Choose a model and enter your key if required. **Test connection** makes one small model request and verifies tool calling without executing an action. Save the model.
2. Choose a workspace folder for file tasks.
3. Click **Enable PC control** and accept the native session permission dialog.
4. Open Notepad, then ask: "Inspect Notepad and type Hello from Axiom." Approve each action and review its result.

Normal Chat mode uses text inference only; select Agent mode when you need tools. The retired anonymous hosted provider migrates to local Ollama, with the CPU-friendly `qwen3.5:2b-q4_K_M` model selected by default. Models are not bundled. Use Settings → Model → Find models to discover installed models on ports 11434 and 11435, then Test connection and Save. If Ollama has no models, start the service pointing at the existing model library or install a compatible small model. The packaged desktop uses a fixed loopback-only native bridge without changing Ollama origin permissions; the web app needs its browser origin explicitly permitted by the local Ollama service. Kernel AI needs an explicitly configured hosted backend and provider quota; no paid fallback or automatic model download occurs. Demo mode cannot enable PC control. Test tools separately before using Agent and PC Command.

### Reconnect an existing local model library on Windows

If Find models shows no models but the model weights already exist in a different
local directory, a separate Ollama server can use that directory without
overwriting the active service's model store. In a new PowerShell window, choose
your actual existing model directory and run the installed executable:

```powershell
$env:OLLAMA_MODELS = "D:\ollama\models"  # example: existing model directory
$env:OLLAMA_HOST = "127.0.0.1:11435"
& "$env:LOCALAPPDATA\Programs\Ollama\ollama.exe" serve
```

These environment settings affect only this PowerShell session. Keep that
window open, then use Settings → Model → Find models and choose the exact
installed model. Close that server window to stop it. If port 11435 is already
occupied, do not start a second server; use Find models to inspect the
existing service. This neither downloads models nor changes the default
11434 service.

## PC control

Windows Electron app only. The website cannot control your PC. Supported actions: inspect Windows accessibility labels and controls, click, type Unicode text, use keyboard shortcuts, and scroll. This is accessibility-based, not screenshot vision. Canvas apps and some browser content may not expose controls. The agent inspects again after each action to verify the result.

Each inspection/action asks for approval. Inspection sends visible app text to your model, potentially including sensitive text outside password fields. Password fields, elevated apps and Windows security prompts require manual interaction. Axiom briefly hides during approved inspection/input, then returns for the next approval.

**Stop PC**, the tray menu, or **Ctrl+Alt+Escape** revoke access and terminate the automation helper. Already-delivered input cannot be undone. Closing/reloading Axiom revokes access. If the emergency shortcut cannot register, PC control stays disabled.

Observations expire after two minutes and authorize one action. The native helper validates window identity, bounds and foreground focus. All arguments travel as JSON on stdin, never as interpolated PowerShell source. App content is untrusted data, not authorization.

File APIs validate workspace paths. **Shell commands are not sandboxed**: the workspace is their starting directory, not an OS security boundary. Review command approvals carefully.

## Build and verify

```powershell
bun run test:computer
bun run test
bunx tsc --noEmit
bunx tsc -p tsconfig.electron.json
bun run electron:build
```

The build prepares desktop icons from `src/assets/kernel-logo.png`, copies the native helper outside ASAR, builds the SPA, and creates an unsigned Windows x64 installer in `release/`. Windows may display a SmartScreen warning for unsigned builds.

**Desktop checks** in GitHub Actions uploads an installer artifact for pull requests and manual runs. The repaired **Release** workflow also accepts manual runs for unsigned candidate artifacts without publishing. A `v*` tag matching `package.json` builds and tests the same package, verifies the installer against its SHA-512 update metadata, writes a SHA-256 checksum, and creates a **draft prerelease only**. Review the Windows smoke tests below before manually publishing a release. The local/CI desktop build command never uploads a release by itself. The existing `/download` ZIP is an older build, not the new PC-control installer.

Desktop built-in API calls use a same-origin Electron proxy to `https://kernel-axiom.vercel.app`. Override `VITE_KERNEL_REMOTE_URL` at build time for another HTTPS backend. The proxy preserves streaming and cancellation without forwarding browser cookies or keys. The backend supplies its server-side gateway credentials; no secrets belong in this repository.

Before release, smoke-test the packaged app: onboarding, model connection, enable/cancel, Notepad inspection and Unicode typing, click/scroll, denied approval, stop while awaiting approval, emergency shortcut, reload, workspace selection, tray and title-bar controls.

## PC Command on Windows

Press **Ctrl+Space** or choose **PC Command** in the tray or in Axiom. A draggable
always-on-top panel opens over the current display without bringing the full Axiom
window to the front. Enable access in **PC setup**, then type a request. **Dictate**
fills a draft only when clicked, where system speech recognition is available;
the speech service may be online. It stops when the panel loses focus.

During a PC task, **Steer** queues your instruction for the next agent step; it
does not interrupt an action already in progress. The panel shows task status and
a short response. **Review** opens Axiom for per-action approval. Axiom temporarily
hides the panel during native input so it cannot intercept the target click.
**Stop PC**, the close button, pressing **Esc** twice, or **Ctrl+Alt+Esc** revoke
PC control. You can toggle the panel with **Ctrl+Space**.

### Screen Guide (Windows preview)

In PC Command, with device control off, choose **Screen Guide → Window to share
→ Share window**. The preview shows the selected window only and captures no
audio. Type a question and choose **Ask about this frame**. Axiom sends one
downscaled image to a compatible, fixed-loopback Ollama API and streams the text reply in
the overlay. Before sharing or starting Camera Guide, choose **Check local vision**.
This frame-free check tries only known Qwen aliases on ports 11434 and 11435,
skips missing, text-only, remote, or failed aliases, and reports the first
local model that advertises vision. It does not capture a frame, run inference,
or guarantee answer quality. You can still open a local preview without a model.
Each Ask independently checks capability again before sending one frame. For a
missing model, install a compatible image-capable Ollama model with
`ollama pull qwen3.5:2b`. The optional embedded text model is text-only: it
cannot see your screen/webcam or use PC tools. Axiom does not save
frames or guide replies to disk, does not send them to its chat provider, and
does not give the vision model click or typing tools. **Stop sharing**, closing
the overlay, or **Ctrl+Alt+Esc** ends the session.

The same floating panel includes:

- **Watch · 2 min**: after explicit opt-in, sample the chosen window using one
  fixed instruction. At most eight frames, one request at a time and no more
  often than every ten seconds. Identical samples don't call the model again;
  the last answer stays visible. Stop Watch ends model requests but keeps the
  local preview visible; Stop sharing ends both.
- **Watch for condition**: enter something visible, such as "The export says
  Complete." Watch stops early and shows a possible match when the local
  model reports one. It has the same two-minute/eight-frame limits, can miss
  changes between samples, and never clicks or performs an action.
- **Point**: draw an approximate marker on the captured frame. Choose **Show on
  desktop** for a brief click-through ring over the actual app. Axiom checks
  that the original window, its size and location still match and that the target
  spot is not covered. If it cannot confirm the match, the preview remains the
  fallback. The ring never clicks or focuses a window.
- **Follow-ups**: typed and voice questions share the last two completed
  question-and-answer pairs, as text only. Each answer uses a fresh frame; past
  frames are never replayed. **New topic** clears that context without stopping
  the shared window. Stop sharing or close the panel to clear it automatically.
  Watch samples stay independent and do not enter the conversation.
- **Start voice session**: choose it once for up to four voice questions or 90
  seconds. By default, the microphone listens between turns, not during readback.
  Silence, leaving the panel, **Esc**, or **End voice session** stops the
  session. The selected window can remain shared without the microphone.
  While it is thinking or speaking, **Ask next now** skips that answer and
  listens for your next question without restarting the session. The optional
  **Experimental: spoken skip** setting listens only during readback and only
  for “Axiom, skip this reply.” Use headphones; your microphone and speech pack
  affect detection. This is not full-duplex voice.
- **Ask by voice**: one click records a single question, sends one current frame
  to local Ollama, and reads the answer back using Windows speech. Press **Esc**
  or **Interrupt** to stop the turn without ending screen sharing; moving focus
  away also interrupts the voice turn. No always-on microphone.
- **Dictate locally** and **Read aloud**: separate, manual Windows desktop
  speech input/output. Dictation requires an installed Windows desktop speech
  pack and a microphone, listens for one utterance, and fills a draft only.
- **Switch to PC control**: clear the shared video and hand your draft to the
  normal PC approval workflow. Frames and model replies do not transfer.

This is not full Skydive parity. The model samples frames rather than taking a
continuous video/audio stream. Desktop pointers require a separate action,
voice is not full duplex, and the model never turns a vision pointer into a click. Performance depends on the Windows machine and model.
