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
function stop() { stopSpeech(); api.stop(); }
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
