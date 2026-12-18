"use strict";
const byId = (id) => document.getElementById(id);
const [draft, status, hint, setup, review, mic, send] =
  ["draft", "status", "hint", "setup", "review", "mic", "send"].map(byId);
const api = window.axiomOverlay;
const reply = byId("reply");
const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
let state = {};
let speech;
let sending = false;
let escapeUntil = 0;
let visionProbe;

function render() {
  document.body.dataset.ready = String(!!state.enabled);
  status.textContent = state.pending ? "Waiting for your approval" : state.enabled
    ? (state.label || "Ready · Windows control on") : "Windows control off";
  setup.hidden = !!state.enabled;
  byId("toggle-guide").hidden = byId("toggle-camera").hidden = !!state.enabled || !!state.running;
  reply.textContent = state.enabled ? state.reply || "" : "";
  reply.hidden = !reply.textContent;
  review.hidden = !state.pending && reply.hidden;
  review.textContent = state.pending ? "Review" : "Open chat";
  mic.hidden = !Speech || !state.enabled;
  send.textContent = state.running ? "Steer" : "Send";
  send.disabled = !state.enabled || !!state.blocked || !draft.value.trim() || sending || !!speech;
}
function stopSpeech() {
  const current = speech;
  speech = undefined;
  if (current) {
    current.onresult = current.onend = current.onerror = null;
    try { current.abort(); } catch { /* already inactive */ }
  }
  mic.textContent = "Dictate";
  render();
}
function update(next) {
  state = next;
  if (!next.enabled && speech) stopSpeech();
  render();
}
api.onState(update);
api.state().then(update).catch(() => { status.textContent = "Couldn’t connect to Axiom"; });
async function submit() {
  if (send.disabled) return;
  sending = true;
  render();
  try { await api.send(draft.value.trim()); draft.value = ""; }
  catch { hint.textContent = "Command wasn’t sent. Check PC setup and try again."; }
  finally { sending = false; render(); }
}
draft.addEventListener("input", render);
send.addEventListener("click", submit);
setup.addEventListener("click", () => { stopSpeech(); api.setup(); });
review.addEventListener("click", () => { stopSpeech(); api.review(); });
function stop() { stopSpeech(); clearGuide(true, null, false); clearCamera(true, null, false); api.stop(); }
byId("stop").addEventListener("click", stop);
byId("close").addEventListener("click", stop);
window.addEventListener("blur", stopSpeech);
window.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing && event.target === draft) {
    event.preventDefault(); void submit();
  }
  if (event.key !== "Escape" || event.repeat) return;
  if (performance.now() < escapeUntil) { stop(); return; }
  escapeUntil = performance.now() + 1000;
  stopSpeech();
  cancelVisionProbe(visionProbe?.mode);
  interruptGuide();
  if (cameraStream || cameraBusy) clearCamera(false,"Camera stopped.");
  hint.textContent = "Press Esc again to stop and close.";
});
mic.addEventListener("click", () => {
  if (speech) { stopSpeech(); return; }
  if (!Speech || !state.enabled) return;
  const session = new Speech();
  const previous = draft.value.trim();
  speech = session;
  session.continuous = false;
  session.interimResults = false;
  session.onresult = (event) => {
    if (speech !== session) return;
    const text = Array.from(event.results).filter(row => row.isFinal).map(row => row[0].transcript.trim()).join(" ");
    draft.value = [previous, text].filter(Boolean).join(" ").slice(0, 2000);
  };
  session.onend = () => { if (speech === session) stopSpeech(); };
  session.onerror = () => {
    if (speech !== session) return;
    stopSpeech(); hint.textContent = "Dictation unavailable. You can still type.";
  };
  hint.textContent = "Listening to draft only. Your system may use online speech recognition.";
  try { session.start(); mic.textContent = "Stop dictation"; render(); }
  catch { session.onerror(); }
});

const pick = byId("guide-sources");
const preview = byId("guide-preview");
const question = byId("guide-question");
const guideResult = byId("guide-result");
const guideStatus = byId("guide-status");
const guideAsk = byId("guide-ask");
const guideStart = byId("guide-start");
const guideStop = byId("guide-stop");
const guidePicker = byId("guide-picker");
const guideFrame = byId("guide-frame");
const guideWatch = byId("guide-watch");
const guideWatchUntil = byId("guide-watch-until");
const guidePoint = byId("guide-point");
const guideDictate = byId("guide-dictate");
const guideRead = byId("guide-read");
const guideVoiceAsk = byId("guide-voice-ask");
const guideInterrupt = byId("guide-interrupt");
const guideSession = byId("guide-voice-session");
const guideAskNext = byId("guide-ask-next");
const guideSpokenSkip = byId("guide-spoken-skip");
const guideNewTopic = byId("guide-new-topic");
let voiceTurn;
let frameRequest;
let watching;
let voiceMode;
let manualVoiceInterrupted = false;
let pointer = false;
const desktopPoint = byId("guide-desktop-point");
let guideStream;
let guideBusy = false;
let guideRevision = 0;

function guideButtons() {
  const track = guideStream?.getVideoTracks()[0];
  const sharing = !!track && track.readyState === "live";
  guideStart.hidden = guidePicker.hidden = sharing;
  guideStart.disabled = !pick.value || guideBusy || !!visionProbe;
  byId("guide-vision-check").disabled = !!visionProbe || guideBusy || !!watching || !!voiceTurn || !!voiceMode;
  guideStop.hidden = question.hidden = guideAsk.hidden = byId("guide-tools").hidden = !sharing;
  preview.hidden = !sharing || pointer;
  guideFrame.hidden = !sharing || !pointer;
  const frameReady = sharing && !track.muted && !!preview.videoWidth;
  question.readOnly = !!watching || !!voiceTurn || voiceMode === "listen";
  guideAsk.disabled = !frameReady || !question.value.trim() || !!visionProbe || guideBusy || !!watching || !!voiceMode || !!voiceTurn;
  guidePoint.disabled = guideAsk.disabled;
  guideNewTopic.hidden = !sharing;
  guideNewTopic.disabled = guideBusy || !!watching || !!voiceTurn || !!voiceMode;
  guideWatch.disabled = !watching && guideAsk.disabled;
  guideWatchUntil.disabled = guideAsk.disabled;
  guideWatch.textContent = watching ? "Stop Watch" : "Watch · 2 min";
  guideVoiceAsk.disabled = !frameReady || !!visionProbe || guideBusy || !!watching || !!voiceMode || !!voiceTurn;
  guideSession.textContent = voiceTurn?.session ? "End voice session" : "Start voice session";
  guideSession.disabled = voiceTurn?.session ? voiceTurn.cancelled : guideVoiceAsk.disabled;
  byId("guide-spoken-skip-label").hidden = !sharing;
  guideSpokenSkip.disabled = !!(voiceTurn || voiceMode || guideBusy || watching);
  guideAskNext.hidden = !sharing || !voiceTurn?.session || !voiceTurn.hasNext ||
    (voiceTurn.stage !== "answering" && voiceTurn.stage !== "speaking");
  guideAskNext.disabled = !!(voiceTurn?.cancelled || voiceTurn?.skip);
  guideInterrupt.hidden = !sharing || !(frameRequest || voiceTurn || voiceMode || watching);
  guideInterrupt.disabled = !!(frameRequest?.cancelled || voiceTurn?.cancelled);
  guideDictate.disabled = !!watching || guideBusy || !!voiceTurn || voiceMode === "speak";
  guideDictate.textContent = voiceMode === "listen" ? "Stop listening" : "Dictate locally";
  guideRead.disabled = !guideResult.textContent || guideBusy || !!voiceTurn || voiceMode === "listen";
  guideRead.textContent = voiceMode === "speak" ? "Stop reading" : "Read aloud";
}
function clearGuide(collapse, message, notify = true) {
  guideRevision++;
  cancelVisionProbe("guide", notify);
  if (collapse) byId("guide-vision-status").textContent = "Not checked. Local preview does not require a model.";
  if (watching) { clearTimeout(watching.timer); clearTimeout(watching.deadline); watching = undefined; }
  voiceMode = undefined;
  if (voiceTurn?.timer) clearTimeout(voiceTurn.timer);
  voiceTurn = frameRequest = undefined;
  guideSpokenSkip.checked = false;
  clearPointer();
  guideBusy = false;
  for (const track of guideStream?.getTracks() || []) track.stop();
  guideStream = undefined;
  preview.srcObject = null;
  guideResult.textContent = "";
  guideResult.hidden = true;
  if (notify) api.guide?.stop(collapse);
  if (collapse) {
    byId("guide-controls").hidden = true;
    byId("pc-controls").hidden = false;
    question.value = "";
  } else {
    guideStatus.textContent = message || "Sharing stopped. Choose a window to share again.";
  }
  guideButtons();
}
byId("toggle-guide").addEventListener("click", async () => {
  if (!api.guide || guideBusy) return;
  stopSpeech();
  const revision = ++guideRevision;
  guideBusy = true;
  try {
    const sources = await api.guide.open();
    if (revision !== guideRevision) return;
    pick.length = 1;
    for (const { id, title } of sources) {
      const option = document.createElement("option");
      option.value = id;
      option.textContent = title;
      pick.appendChild(option);
    }
    byId("guide-controls").hidden = false;
    byId("pc-controls").hidden = true;
    guideStatus.textContent = sources.length ? "Choose a window. Nothing is sent until you ask." : "No shareable windows. Open one and try again.";
  } catch {
    if (revision === guideRevision) hint.textContent = "Couldn’t open Screen Guide. Close PC control and try again.";
  } finally {
    if (revision === guideRevision) { guideBusy = false; guideButtons(); }
  }
});
pick.addEventListener("change", guideButtons);
preview.addEventListener("loadeddata", guideButtons);
question.addEventListener("input", guideButtons);
byId("guide-back").addEventListener("click", () => clearGuide(true));
guideStop.addEventListener("click", () => clearGuide(false));
window.addEventListener("pagehide", () => clearGuide(true, null, false));
guideStart.addEventListener("click", async () => {
  if (!pick.value || guideBusy || guideStream) return;
  const revision = ++guideRevision;
  const selectedName = pick.selectedOptions[0].textContent;
  guideBusy = true;
  guideButtons();
  try {
    await api.guide.select(pick.value);
    if (revision !== guideRevision) return;
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { max: 5 } }, audio: false });
    if (revision !== guideRevision) { for (const track of stream.getTracks()) track.stop(); return; }
    const track = stream.getVideoTracks()[0];
    if (!track || stream.getAudioTracks().length) {
      for (const item of stream.getTracks()) item.stop();
      throw new Error("Wrong capture type.");
    }
    guideStream = stream;
    track.addEventListener("ended", () => { if (guideStream === stream) clearGuide(false, "The shared window closed."); });
    track.addEventListener("mute", guideButtons);
    track.addEventListener("unmute", guideButtons);
    preview.srcObject = stream;
    guideButtons();
    await preview.play();
    if (revision === guideRevision) guideStatus.textContent = "Sharing: " + selectedName;
  } catch {
    if (revision === guideRevision) clearGuide(false, "Couldn’t share that window. Keep it open, then try again.");
  } finally {
    if (revision === guideRevision) { guideBusy = false; guideButtons(); }
  }
});
api.guide?.onDelta(delta => {
  if (!guideStream || !frameRequest || frameRequest.cancelled) return;
  if (!frameRequest.streaming) {
    frameRequest.streaming = true;
    guideResult.textContent = "";
  }
  guideResult.hidden = false;
  guideResult.textContent += delta;
});
function clearPointer() {
  pointer = false;
  desktopPoint.hidden = true;
  guideFrame.width = guideFrame.height = 0;
}
guideFrame.addEventListener("click", () => { clearPointer(); guideButtons(); });
function endWatch(message) {
  if (!watching) return;
  clearTimeout(watching.timer);
  clearTimeout(watching.deadline);
  watching = undefined;
  frameRequest = undefined;
  guideRevision++;
  guideBusy = false;
  api.guide.watchStop();
  guideStatus.textContent = message || "Watch stopped. The window is still shared locally.";
  guideButtons();
}
function interruptGuide(message = "Interrupted · The window is still shared locally.") {
  if (watching) { endWatch(); return; }
  if (!frameRequest && !voiceTurn && !voiceMode) return;
  if (frameRequest) frameRequest.cancelled = true;
  if (voiceTurn) voiceTurn.cancelled = true;
  if (voiceMode) manualVoiceInterrupted = true;
  api.guide.cancelRequest();
  guideStatus.textContent = message;
  guideButtons();
}
async function requestFrame(mode, watchState, turn) {
  if (watchState ? watchState !== watching || guideBusy :
      turn ? turn !== voiceTurn || turn.cancelled || guideBusy : guideAsk.disabled) return;
  if (!preview.videoWidth || preview.srcObject?.getVideoTracks()[0]?.muted) {
    if (watchState === watching && watchState) endWatch("Watch stopped because the window is unavailable.");
    return;
  }
  clearPointer();
  const revision = guideRevision;
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 1280 / preview.videoWidth, 720 / preview.videoHeight);
  canvas.width = Math.max(1, Math.floor(preview.videoWidth * scale));
  canvas.height = Math.max(1, Math.floor(preview.videoHeight * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) { if (watchState) endWatch("Watch could not read a frame."); return; }
  const request = { cancelled: false, streaming: false };
  frameRequest = request;
  guideBusy = true;
  guideButtons();
  if (!watchState) {
    guideResult.textContent = "";
    guideResult.hidden = true;
  }
  guideStatus.textContent = watching ? "Watching your shared window · Checking a sample…" : "Checking this frame with local Ollama…";
  try {
    ctx.drawImage(preview, 0, 0, canvas.width, canvas.height);
    const bytes = canvas.toDataURL("image/jpeg", 0.75).split(",")[1];
    const answer = await api.guide.ask((watchState?.question || turn?.question || question.value).trim(), bytes, mode,
      mode === "point" ? { width: preview.videoWidth, height: preview.videoHeight } : undefined);
    if (revision !== guideRevision || request.cancelled) return;
    if (answer.skipped) {
      guideStatus.textContent = "Watch on · Sample unchanged";
      return;
    }
    guideResult.hidden = false;
    guideResult.textContent = answer.text;
    if (mode === "watch-until" && answer.matched === true) {
      endWatch("Possible match in the sampled frame · Watch stopped");
      return;
    }
    if (mode === "point" && answer.point) {
      const drawing = guideFrame.getContext("2d");
      guideFrame.width = canvas.width;
      guideFrame.height = canvas.height;
      drawing.drawImage(canvas, 0, 0);
      drawing.beginPath();
      drawing.arc(answer.point[0] * canvas.width, answer.point[1] * canvas.height, Math.max(12, canvas.width / 27), 0, 2 * Math.PI);
      drawing.lineWidth = Math.max(5, canvas.width / 95);
      drawing.strokeStyle = "#fde047";
      drawing.stroke();
      pointer = true;
      desktopPoint.hidden = !answer.desktop;
    }
    guideStatus.textContent = pointer ? "Sharing on · Approximate pointer on a saved-in-memory frame" :
      mode === "watch-until" ? "Watch on · No match in latest sample" :
      watching ? "Watch on · Latest sampled frame" : "Sharing on · Answer reflects the frame you asked about";
    return answer.text;
  } catch (error) {
    if (revision !== guideRevision || request.cancelled) return;
    const message = String(error.message || error).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
    if (watchState && watching === watchState) endWatch(message);
    else guideStatus.textContent = message;
  } finally {
    canvas.width = canvas.height = 0;
    if (frameRequest === request) frameRequest = undefined;
    if (revision === guideRevision) {
      guideBusy = false;
      if (watchState && watching === watchState) {
        watchState.frames++;
        if (watchState.frames >= 8) endWatch(watchState.until ? "Watch reached its frame limit · No match reported" : "Watch reached its frame limit.");
        else watchState.timer = setTimeout(() => void requestFrame(watchState.until ? "watch-until" : "watch", watchState), watchState.interval);
      }
      guideButtons();
    }
  }
}
guideNewTopic.addEventListener("click", async () => {
  if (guideNewTopic.hidden || guideNewTopic.disabled) return;
  const revision = guideRevision;
  guideBusy = true;
  guideButtons();
  try {
    await api.guide.newTopic();
    if (revision !== guideRevision) return;
    clearPointer();
    question.value = "";
    guideResult.hidden = true;
    guideResult.textContent = "";
    guideStatus.textContent = "New topic · The window is still shared locally.";
    question.focus();
  } catch {
    if (revision === guideRevision) guideStatus.textContent = "Couldn’t reset Screen Guide. Try again.";
  } finally {
    if (revision === guideRevision) { guideBusy = false; guideButtons(); }
  }
});
guideAsk.addEventListener("click", () => void requestFrame("ask"));
guidePoint.addEventListener("click", () => void requestFrame("point"));
async function startWatch(until) {
  if (watching || (until ? guideWatchUntil.disabled : guideWatch.disabled)) return;
  const instruction = question.value.trim();
  const revision = guideRevision;
  guideBusy = true;
  guideButtons();
  try {
    const timing = await api.guide.watchStart(instruction, until);
    if (revision !== guideRevision) return;
    if (until) { guideResult.textContent = ""; guideResult.hidden = true; }
    watching = { ...timing, question: instruction, frames: 0, until,
      deadline: setTimeout(() => endWatch(until ? "Watch ended after two minutes · No match reported" : "Watch ended after two minutes."), timing.duration) };
  } catch {
    if (revision === guideRevision) guideStatus.textContent = "Couldn’t start Watch. Try sharing the window again.";
  } finally {
    if (revision === guideRevision) {
      guideBusy = false;
      if (watching) void requestFrame(until ? "watch-until" : "watch", watching);
      guideButtons();
    }
  }
}
guideWatch.addEventListener("click", () => watching ? endWatch() : startWatch(false));
guideWatchUntil.addEventListener("click", () => startWatch(true));
async function handleVoice(mode) {
  if (voiceMode === mode) { interruptGuide(); return; }
  if (voiceMode || !guideStream) return;
  const revision = guideRevision;
  manualVoiceInterrupted = false;
  voiceMode = mode;
  if (mode === "listen") guideStatus.textContent = "Listening locally · One utterance";
  guideButtons();
  try {
    const result = await api.guide.voice(mode, mode === "speak" ? guideResult.textContent.slice(0, 700) : "");
    if (revision !== guideRevision || manualVoiceInterrupted || mode !== "listen") return;
    if (result) {
      question.value = [question.value.trim(), result].filter(Boolean).join(" ").slice(0, 1200);
      guideStatus.textContent = "Draft ready · Nothing sent";
    } else {
      guideStatus.textContent = "No speech recognized. You can still type.";
    }
  } catch (error) {
    if (revision === guideRevision && !manualVoiceInterrupted) guideStatus.textContent = String(error.message || error).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
  } finally {
    if (revision === guideRevision) { voiceMode = undefined; guideButtons(); }
  }
}
function skipVoiceReply() {
  if (guideAskNext.hidden || guideAskNext.disabled || !voiceTurn) return;
  voiceTurn.skip = true;
  if (frameRequest) {
    frameRequest.cancelled = true;
    guideResult.textContent = "";
    guideResult.hidden = true;
  }
  api.guide.voiceSessionSkip();
  guideStatus.textContent = "Skipping reply · Getting ready to listen";
  guideButtons();
}
async function askByVoice(session = false) {
  if (guideVoiceAsk.disabled) return;
  const turn = { cancelled: false, question: "", session, timer: undefined, stage: "", skip: false, hasNext: false };
  voiceTurn = turn;
  const active = () => voiceTurn === turn && !turn.cancelled;
  guideStatus.textContent = "Listening locally · Speak one question";
  guideButtons();
  try {
    let limit = 1;
    if (session) {
      turn.spokenSkip = guideSpokenSkip.checked === true;
      const settings = await api.guide.voiceSessionStart(turn.spokenSkip);
      if (!active()) return;
      limit = settings.turns;
      turn.timer = setTimeout(() => {
        if (active()) interruptGuide("Voice session timed out · The window is still shared locally.");
      }, settings.duration);
    }
    for (let index = 0; index < limit && active() && document.hasFocus(); index++) {
      turn.skip = false;
      turn.stage = "listening";
      turn.hasNext = index + 1 < limit;
      guideButtons();
      guideStatus.textContent = index ? "Listening locally · Ask a follow-up" : "Listening locally · Speak one question";
      const heard = await api.guide.voice("listen", "", session);
      if (!active()) return;
      turn.question = String(heard || "").trim().slice(0, 1200);
      if (!turn.question) {
        guideStatus.textContent = session ? "Voice session ended after silence · Sharing stays on" :
          "No question recognized. Try again or type it.";
        return;
      }
      question.value = turn.question;
      turn.stage = "answering";
      guideButtons();
      const answer = await requestFrame("ask", undefined, turn);
      if (!active()) return;
      if (turn.skip) continue;
      if (!answer?.trim() || !document.hasFocus()) return;
      turn.stage = "speaking";
      guideButtons();
      const spokenSkip = turn.spokenSkip && turn.hasNext;
      guideStatus.textContent = spokenSkip ? "Speaking locally · Say “Axiom, skip this reply” to interrupt" :
        "Speaking locally · Esc to interrupt";
      const speaking = api.guide.voice("speak", answer.slice(0, 700), session);
      let currentReadback = true;
      if (spokenSkip) {
        void api.guide.voiceListenForSkip().then(detected => {
          if (detected && currentReadback && active()) skipVoiceReply();
        }).catch(() => {});
      }
      try { await speaking; }
      catch (error) { if (!turn.skip) throw error; }
      finally { currentReadback = false; }
    }
    if (active()) guideStatus.textContent = session ? "Voice session ended · Sharing stays on" : "Sharing on · Voice reply finished";
  } catch (error) {
    if (active()) guideStatus.textContent = String(error.message || error).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
  } finally {
    clearTimeout(turn.timer);
    if (voiceTurn === turn) {
      if (session && !turn.cancelled) api.guide.voiceSessionEnd();
      voiceTurn = undefined;
      guideButtons();
    }
  }
}
guideVoiceAsk.addEventListener("click", () => void askByVoice());
guideSession.addEventListener("click", () => {
  if (voiceTurn?.session) interruptGuide("Voice session ended · Sharing stays on");
  else void askByVoice(true);
});
guideInterrupt.addEventListener("click", () => interruptGuide());
guideAskNext.addEventListener("click", skipVoiceReply);
guideDictate.addEventListener("click", () => void handleVoice("listen"));
guideRead.addEventListener("click", () => void handleVoice("speak"));
window.addEventListener("blur", () => {
  if (voiceTurn || voiceMode) interruptGuide();
});
byId("guide-control").addEventListener("click", () => {
  const handoff = question.value.trim();
  clearGuide(true);
  if (handoff) { draft.value = handoff; render(); }
  api.setup();
});

desktopPoint.addEventListener("click", async () => {
  desktopPoint.hidden = true;
  const revision = guideRevision;
  try {
    await api.guide.desktopPointer();
    if (revision === guideRevision) guideStatus.textContent = "Approximate pointer shown on the shared app";
  } catch (error) {
    if (revision === guideRevision) guideStatus.textContent = String(error.message || error).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
  }
});

const cameraPreview=byId("camera-preview");
const cameraQuestion=byId("camera-question");
const cameraStatus=byId("camera-status");
const cameraResult=byId("camera-result");
const cameraStart=byId("camera-start");
const cameraStop=byId("camera-stop");
const cameraAsk=byId("camera-ask");
let cameraStream, cameraBusy=false, cameraRevision=0;
function cameraButtons() {
  const track=cameraStream?.getVideoTracks()[0];
  const active=!!track && track.readyState==="live";
  cameraStart.hidden=active;
  cameraStart.disabled=cameraBusy||!!visionProbe;
  byId("camera-vision-check").disabled=cameraBusy||!!visionProbe;
  cameraPreview.hidden=cameraQuestion.hidden=cameraStop.hidden=cameraAsk.hidden=!active;
  cameraAsk.disabled=!active||track.muted||!cameraPreview.videoWidth||!cameraQuestion.value.trim()||cameraBusy||!!visionProbe;
}
function clearCamera(collapse,message,notify=true) {
  cameraRevision++;cameraBusy=false;
  cancelVisionProbe("camera",notify);
  if(collapse)byId("camera-vision-status").textContent="Not checked. Local preview does not require a model.";
  for(const track of cameraStream?.getTracks()||[])track.stop();
  cameraStream=undefined;cameraPreview.srcObject=null;cameraResult.hidden=true;cameraResult.textContent="";
  cameraStatus.textContent=message||"Camera stopped · Nothing captured";
  if(notify)api.camera?.stop(collapse);
  if(collapse) {
    byId("camera-controls").hidden=true;byId("pc-controls").hidden=false;cameraQuestion.value="";
  }
  cameraButtons();
}
byId("toggle-camera").addEventListener("click",async()=>{
  if(!api.camera||state.enabled||cameraBusy)return;
  const revision=++cameraRevision;
  try {
    await api.camera.open();
    if(revision!==cameraRevision)return;
    byId("pc-controls").hidden=true;byId("camera-controls").hidden=false;
    cameraStatus.textContent="Camera off · Ready to start";
  } catch(error) { hint.textContent="Camera Guide unavailable. Stop PC or Screen Guide and retry."; }
});
cameraStart.addEventListener("click",async()=>{
  if(cameraBusy||cameraStream)return;
  const revision=++cameraRevision;cameraBusy=true;cameraButtons();
  cameraStatus.textContent="Requesting video-only camera access…";
  try {
    await api.camera.prepare();
    if(revision!==cameraRevision)return;
    const stream=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:1280},height:{ideal:720},frameRate:{max:5}},audio:false});
    if(revision!==cameraRevision){for(const track of stream.getTracks())track.stop();return;}
    cameraStream=stream;
    const track=stream.getVideoTracks()[0];
    if(!track||stream.getVideoTracks().length!==1||stream.getAudioTracks().length)throw new Error("Wrong camera capture type.");
    await api.camera.ready();
    if(revision!==cameraRevision)return;
    track.addEventListener("ended",()=>{if(cameraStream===stream)clearCamera(false,"Camera disconnected or stopped.");});
    track.addEventListener("mute",cameraButtons);track.addEventListener("unmute",cameraButtons);
    cameraPreview.srcObject=stream;
    await cameraPreview.play();
    if(revision===cameraRevision)cameraStatus.textContent="Camera on · Preview local, nothing sent yet";
  }catch(error){
    if(revision===cameraRevision)clearCamera(false,error?.name==="NotFoundError"?"No camera found. Connect one and retry.":error?.name==="NotAllowedError"?"Camera permission denied. Check Windows camera privacy settings.":"Couldn’t start the camera. Check Windows camera settings and close other camera apps.");
  }finally{if(revision===cameraRevision){cameraBusy=false;cameraButtons();}}
});
cameraAsk.addEventListener("click",async()=>{
  if(cameraAsk.disabled)return;
  const revision=cameraRevision;
  cameraBusy=true;cameraButtons();
  cameraStatus.textContent="Analyzing one camera frame locally…";
  try {
    const canvas=document.createElement("canvas"), scale=Math.min(1,1280/cameraPreview.videoWidth,720/cameraPreview.videoHeight);
    canvas.width=Math.max(1,Math.round(cameraPreview.videoWidth*scale));canvas.height=Math.max(1,Math.round(cameraPreview.videoHeight*scale));
    canvas.getContext("2d").drawImage(cameraPreview,0,0,canvas.width,canvas.height);
    const jpeg=canvas.toDataURL("image/jpeg",.72).split(",")[1];
    const answer=await api.camera.ask(cameraQuestion.value.trim(),jpeg);
    if(revision!==cameraRevision)return;
    cameraResult.textContent=answer;cameraResult.hidden=false;
    cameraStatus.textContent="Camera on · Answer reflects one requested frame";
  }catch(error){
    if(revision!==cameraRevision)return;
    cameraStatus.textContent="Camera on · Couldn’t analyze frame";
    cameraResult.textContent=String(error?.message||"Local camera analysis failed.").replace(/^Error invoking remote method '[^']+': Error: /,"");
    cameraResult.hidden=false;
  }finally{if(revision===cameraRevision){cameraBusy=false;cameraButtons();}}
});
cameraPreview.addEventListener("loadeddata",cameraButtons);
cameraQuestion.addEventListener("input",cameraButtons);
cameraStop.addEventListener("click",()=>clearCamera(false));
byId("camera-back").addEventListener("click",()=>clearCamera(true));
api.camera?.onStopped(message=>{if(!byId("camera-controls").hidden && (cameraStream||cameraBusy))clearCamera(false,message,false);});
window.addEventListener("blur",()=>{if(cameraStream||cameraBusy)clearCamera(false,"Camera stopped because Axiom lost focus.");});
window.addEventListener("pagehide",()=>clearCamera(true,null,false));
cameraButtons();

function cancelVisionProbe(mode, notify = true) {
  if (!mode || visionProbe?.mode !== mode) return;
  visionProbe = undefined;
  if (notify) api.vision?.cancelCheck();
  byId(mode + "-vision-status").textContent = "Local vision check stopped.";
  if (mode === "guide") guideButtons(); else cameraButtons();
}
async function checkLocalVision(mode) {
  if (!api.vision || visionProbe || byId(mode + "-vision-check").disabled) return;
  const probe = { mode };
  visionProbe = probe;
  const label = byId(mode + "-vision-status");
  label.textContent = "Checking fixed localhost model aliases only. No frame or inference.";
  if (mode === "guide") guideButtons(); else cameraButtons();
  try {
    const route = await api.vision.check();
    if (visionProbe !== probe) return;
    label.textContent = "Local vision capability advertised: " + route.model + " (port " + route.port + "). Answer quality not tested.";
  } catch (error) {
    if (visionProbe !== probe) return;
    label.textContent = String(error?.message || "Unable to confirm local vision.").replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
  } finally {
    if (visionProbe === probe) {
      visionProbe = undefined;
      if (mode === "guide") guideButtons(); else cameraButtons();
    }
  }
}
byId("guide-vision-check").addEventListener("click", () => void checkLocalVision("guide"));
byId("camera-vision-check").addEventListener("click", () => void checkLocalVision("camera"));
window.addEventListener("blur", () => cancelVisionProbe(visionProbe?.mode));
