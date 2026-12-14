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
async function setup({ listen, ask, speak } = {}) {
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
    window, document, performance: { now: () => 1 },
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
