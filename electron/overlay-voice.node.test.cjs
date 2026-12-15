const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const source = fs.readFileSync(path.join(__dirname, "overlay.js"), "utf8");
const tick = () => new Promise(resolve => setImmediate(resolve));
function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}
async function setup({ listen, ask, speak, detectSkip, timers, limit = 4 } = {}) {
  const calls = [];
  const nodes = new Map();
  const events = new Map();
  let delta;
  const track = { readyState: "live", addEventListener() {}, stop() { this.readyState = "ended"; } };
  const element = id => {
    if (!nodes.has(id)) nodes.set(id, {
      textContent: "", value: "", dataset: {}, listeners: {},
      addEventListener(name, cb) { this.listeners[name] = cb; },
      click() { return this.listeners.click(); },
      play() { return Promise.resolve(); },
      getContext() { return { drawImage() {} }; },
      toDataURL() { return "data:image/jpeg;base64,fixture"; },
    });
    return nodes.get(id);
  };
  const video = element("guide-preview");
  video.videoWidth = 640;
  video.videoHeight = 480;
  const window = {
    addEventListener(name, cb) { events.set(name, [...(events.get(name) || []), cb]); },
    axiomOverlay: {
      onState() {}, state: async () => ({}),
      guide: {
        select: async () => {}, stop() { calls.push("stop"); },
        cancelRequest() { calls.push("cancel"); },
        async watchStart(question, until) { if (until) calls.push(["condition", question]); return { duration: 120000, interval: 10000 }; },
        watchStop() { calls.push("stop-watch"); },
        async voiceSessionStart() { calls.push("start"); return { duration: 90_000, turns: limit }; },
        voiceSessionEnd() { calls.push("end"); },
        voiceSessionSkip() { calls.push("skip"); },
        async voiceListenForSkip() { calls.push("watch-phrase"); return detectSkip?.(); },
        onDelta(cb) { delta = cb; },
        async voice(mode, text) {
          calls.push([mode, text]);
          return mode === "listen" ? (listen ? listen() : "Where is search?") : speak?.();
        },
        async ask(question, image, mode) {
          calls.push([mode, question, image]);
          return ask ? ask() : { text: "Top right." };
        },
      },
    },
  };
  const document = { getElementById: element, body: { dataset: {} }, createElement: () => element("canvas"), hasFocus: () => true };
  vm.runInNewContext(source, {
    window, document, setTimeout: timers?.setTimeout ?? setTimeout, clearTimeout: timers?.clearTimeout ?? clearTimeout, performance: { now: () => 1 },
    navigator: { mediaDevices: { getDisplayMedia: async () => ({ getVideoTracks: () => [track], getAudioTracks: () => [], getTracks: () => [track] }) } },
  });
  const picker = element("guide-sources");
  picker.value = "fixture";
  picker.selectedOptions = [{ textContent: "Fixture" }];
  await element("guide-start").click();
  return { element, calls, track, delta, fire(name, e) { for (const cb of events.get(name) || []) cb(e); } };
}
test("explicit voice turn uses one spoken question, one frame and one local reply", async () => {
  const { element, calls } = await setup();
  assert.deepEqual(calls, []);
  element("guide-voice-ask").click();
  await tick();
  assert.deepEqual(calls, [["listen", ""], ["ask", "Where is search?", "fixture"], ["speak", "Top right."]]);
  assert.equal(element("guide-result").textContent, "Top right.");
});
test("interrupt during inference keeps sharing and discards late text and readback", async () => {
  const waiting = deferred();
  const { element, calls, track, delta, fire } = await setup({ ask: () => waiting.promise });
  element("guide-voice-ask").click();
  await tick();
  fire("keydown", { key: "Escape" });
  delta("late stream");
  waiting.resolve({ text: "late final" });
  await tick();
  assert.deepEqual(calls, [["listen", ""], ["ask", "Where is search?", "fixture"], "cancel"]);
  assert.equal(track.readyState, "live");
  assert.equal(element("guide-result").textContent, "");
  assert.equal(element("guide-voice-ask").disabled, false);
});
test("leaving the panel during listening never submits the recognized words", async () => {
  const waiting = deferred();
  const { element, calls, track, fire } = await setup({ listen: () => waiting.promise });
  element("guide-voice-ask").click();
  fire("blur");
  waiting.resolve("Do not send");
  await tick();
  assert.deepEqual(calls, [["listen", ""], "cancel"]);
  assert.equal(track.readyState, "live");
});
test("stop sharing during readback ends the video track and clears the view", async () => {
  const waiting = deferred();
  const { element, calls, track } = await setup({ speak: () => waiting.promise });
  element("guide-voice-ask").click();
  await tick();
  element("guide-stop").click();
  waiting.resolve();
  await tick();
  assert.deepEqual(calls, [["listen", ""], ["ask", "Where is search?", "fixture"], ["speak", "Top right."], "stop"]);
  assert.equal(track.readyState, "ended");
  assert.equal(element("guide-result").textContent, "");
  assert.match(element("guide-status").textContent, /Sharing stopped/);
});

test("one explicit start alternates listen and reply, then ends at the limit", async () => {
  let spoken = 0;
  const { element, calls } = await setup({ limit: 2, listen: () => "Question " + ++spoken });
  assert.deepEqual(calls, []);
  element("guide-voice-session").click();
  await tick();
  assert.deepEqual(calls, [
    "start", ["listen", ""], ["ask", "Question 1", "fixture"], ["speak", "Top right."],
    ["listen", ""], ["ask", "Question 2", "fixture"], ["speak", "Top right."], "end",
  ]);
  assert.equal(element("guide-voice-session").textContent, "Start voice session");
});

test("silence ends voice mode without sending a frame or closing screen sharing", async () => {
  const { element, calls, track } = await setup({ listen: () => "" });
  element("guide-voice-session").click();
  await tick();
  assert.deepEqual(calls, ["start", ["listen", ""], "end"]);
  assert.equal(track.readyState, "live");
});

test("an interruption during readback never rearms the microphone", async () => {
  const waiting = deferred();
  const { element, calls, track } = await setup({ speak: () => waiting.promise });
  element("guide-voice-session").click();
  await tick();
  assert.equal(element("guide-voice-session").textContent, "End voice session");
  element("guide-voice-session").click();
  waiting.resolve();
  await tick();
  assert.deepEqual(calls, ["start", ["listen", ""], ["ask", "Where is search?", "fixture"], ["speak", "Top right."], "cancel"]);
  assert.equal(track.readyState, "live");
});

test("Ask next now skips a pending answer, discards its text, and resumes listening", async () => {
  const pending = deferred();
  let listens = 0;
  const { element, calls, delta, track } = await setup({
    listen: () => ++listens === 1 ? "First question" : "",
    ask: () => pending.promise,
  });
  element("guide-voice-session").click();
  await tick();
  assert.equal(element("guide-ask-next").hidden, false);
  element("guide-ask-next").click();
  delta("late stream");
  pending.resolve({ text: "late answer" });
  await tick();
  assert.deepEqual(calls, ["start", ["listen", ""], ["ask", "First question", "fixture"], "skip", ["listen", ""], "end"]);
  assert.equal(element("guide-result").textContent, "");
  assert.equal(track.readyState, "live");
});

test("skipping readback waits for it to stop before opening the microphone", async () => {
  const waiting = deferred();
  let listens = 0;
  const { element, calls } = await setup({
    listen: () => ++listens === 1 ? "First question" : "",
    speak: () => waiting.promise,
  });
  element("guide-voice-session").click();
  await tick();
  element("guide-ask-next").click();
  assert.deepEqual(calls, ["start", ["listen", ""], ["ask", "First question", "fixture"], ["speak", "Top right."], "skip"]);
  waiting.resolve();
  await tick();
  assert.deepEqual(calls.slice(-3), ["skip", ["listen", ""], "end"]);
});

test("the spoken interruption listener is off by default", async () => {
  const { element, calls } = await setup();
  element("guide-voice-session").click();
  await tick();
  assert.equal(calls.includes("watch-phrase"), false);
});

test("an opted-in spoken skip interrupts readback and then opens the next question", async () => {
  const command = deferred();
  const output = deferred();
  let listens = 0;
  const { element, calls } = await setup({
    listen: () => ++listens === 1 ? "First question" : "",
    speak: () => output.promise,
    detectSkip: () => command.promise,
  });
  element("guide-spoken-skip").checked = true;
  element("guide-voice-session").click();
  await tick();
  assert.deepEqual(calls.slice(-2), [["speak", "Top right."], "watch-phrase"]);
  command.resolve(true);
  await tick();
  assert.equal(calls.at(-1), "skip");
  output.resolve();
  await tick();
  assert.deepEqual(calls.slice(-3), ["skip", ["listen", ""], "end"]);
});

test("a late detection after readback must not interrupt the next question", async () => {
  const command = deferred();
  const next = deferred();
  let listens = 0;
  const { element, calls } = await setup({
    listen: () => ++listens === 1 ? "First question" : next.promise,
    detectSkip: () => command.promise,
  });
  element("guide-spoken-skip").checked = true;
  element("guide-voice-session").click();
  await tick();
  assert.deepEqual(calls.at(-1), ["listen", ""]);
  command.resolve(true);
  await tick();
  assert.equal(calls.includes("skip"), false);
  next.resolve("");
  await tick();
});

test("Watch keeps the last answer visible for an unchanged sample", async () => {
  const callbacks = new Map();
  let tickId = 0;
  const timers = {
    setTimeout(cb, ms) { callbacks.set(++tickId, { cb, ms }); return tickId; },
    clearTimeout(id) { callbacks.delete(id); },
  };
  let samples = 0;
  const { element } = await setup({ timers, ask: () => ++samples === 1 ? { text: "Found it." } : { text: "", skipped: true } });
  const question = element("guide-question");
  question.value = "Tell me what changes.";
  question.listeners.input();
  await element("guide-watch").click();
  await tick();
  assert.equal(element("guide-result").textContent, "Found it.");
  [...callbacks.values()].find(t => t.ms === 10000).cb();
  await tick();
  assert.equal(element("guide-status").textContent, "Watch on · Sample unchanged");
  assert.equal(element("guide-result").hidden, false);
  assert.equal(element("guide-result").textContent, "Found it.");
});

test("Watch for condition keeps sampling after a nonmatch and stops once matched", async () => {
  const callbacks = new Map();
  let tickId = 0;
  const timers = {
    setTimeout(cb, ms) { callbacks.set(++tickId, { cb, ms }); return tickId; },
    clearTimeout(id) { callbacks.delete(id); },
  };
  let samples = 0;
  const { element, calls, track } = await setup({ timers, ask: () => ++samples === 1
    ? { text: "Still exporting.", matched: false }
    : { text: "The export says Complete.", matched: true } });
  const question = element("guide-question");
  question.value = "The export says Complete";
  question.listeners.input();
  await element("guide-watch-until").click();
  await tick();
  assert.equal(element("guide-status").textContent, "Watch on · No match in latest sample");
  assert.equal(element("guide-watch").textContent, "Stop Watch");
  const [timer, sample] = [...callbacks.entries()].find(([, t]) => t.ms === 10000);
  callbacks.delete(timer);
  sample.cb();
  await tick();
  assert.deepEqual(calls, [
    ["condition", question.value],
    ["watch-until", question.value, "fixture"],
    ["watch-until", question.value, "fixture"],
    "stop-watch",
  ]);
  assert.equal(element("guide-status").textContent, "Possible match in the sampled frame · Watch stopped");
  assert.equal(element("guide-result").textContent, "The export says Complete.");
  assert.equal(element("guide-watch").textContent, "Watch · 2 min");
  assert.equal(track.readyState, "live");
  assert.equal(callbacks.size, 0);
});
