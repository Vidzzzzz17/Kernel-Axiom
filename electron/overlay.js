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

function render() {
  document.body.dataset.ready = String(!!state.enabled);
  status.textContent = state.pending ? "Waiting for your approval" : state.enabled
    ? (state.label || "Ready · Windows control on") : "Windows control off";
  setup.hidden = !!state.enabled;
  byId("toggle-guide").hidden = !!state.enabled || !!state.running;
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
function stop() { stopSpeech(); clearGuide(true, null, false); api.stop(); }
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
let guideStream;
let guideBusy = false;
let guideRevision = 0;

function guideButtons() {
  const track = guideStream?.getVideoTracks()[0];
  const sharing = !!track && track.readyState === "live";
  guideStart.hidden = guidePicker.hidden = sharing;
  guideStart.disabled = !pick.value || guideBusy;
  guideStop.hidden = question.hidden = guideAsk.hidden = preview.hidden = !sharing;
  guideAsk.disabled = !sharing || !!track?.muted || !question.value.trim() ||
    !preview.videoWidth || guideBusy;
}
function clearGuide(collapse, message, notify = true) {
  guideRevision++;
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
  if (!guideStream || !guideBusy) return;
  guideResult.hidden = false;
  guideResult.textContent += delta;
});
guideAsk.addEventListener("click", async () => {
  if (guideAsk.disabled) return;
  const revision = guideRevision;
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 1280 / preview.videoWidth, 720 / preview.videoHeight);
  canvas.width = Math.max(1, Math.floor(preview.videoWidth * scale));
  canvas.height = Math.max(1, Math.floor(preview.videoHeight * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  guideBusy = true;
  guideButtons();
  guideResult.textContent = "";
  guideResult.hidden = true;
  guideStatus.textContent = "Checking this frame with local Ollama…";
  try {
    ctx.drawImage(preview, 0, 0, canvas.width, canvas.height);
    const bytes = canvas.toDataURL("image/jpeg", 0.75).split(",")[1];
    canvas.width = canvas.height = 0;
    const answer = await api.guide.ask(question.value.trim(), bytes);
    if (revision !== guideRevision) return;
    guideResult.hidden = false;
    guideResult.textContent = answer;
    guideStatus.textContent = "Sharing on · Answer reflects the frame you asked about";
  } catch (error) {
    if (revision !== guideRevision) return;
    guideStatus.textContent = String(error.message || error).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
  } finally {
    if (revision === guideRevision) { guideBusy = false; guideButtons(); }
  }
});
