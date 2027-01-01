import test from "node:test";
import assert from "node:assert/strict";
import { ComputerSession, mapVisualClickToWindow, validateComputerAction, validateSteeringNote } from "./computer-policy.ts";
const id = "12345678-1234-1234-1234-123456789abc";
test("validates short, printable overlay steering notes", () => {
  assert.equal(validateSteeringNote("  check the current page  "), "check the current page");
  assert.equal(validateSteeringNote(""), null);
  assert.equal(validateSteeringNote("  "), null);
  assert.equal(validateSteeringNote("x".repeat(501)), null);
  assert.equal(validateSteeringNote("hello" + String.fromCharCode(10) + "world"), null);
  assert.equal(validateSteeringNote({ text: "not a string" }), null);
});
test("rejects malformed and executable input", () => {
  for (const action of [null, { action: "shell", command: "calc" }, { action: "inspect", windowId: "1; calc" }, { action: "click", snapshotId: id, x: NaN, y: 1, count: 1, button: "left" }, { action: "type", snapshotId: id, text: "x".repeat(1001) }, { action: "type", snapshotId: id, text: "\u0000" }, { action: "key", snapshotId: id, keys: ["CTRL", "{ENTER}"] }, { action: "key", snapshotId: id, keys: ["CTRL"] }, { action: "scroll", snapshotId: id, amount: 11 }]) assert.throws(() => validateComputerAction(action));
});
test("visual inspection is explicit opt-in and rejects malformed flags", () => {
  assert.deepEqual(validateComputerAction({ action: "inspect", visual: true }), { action: "inspect", visual: true });
  assert.deepEqual(validateComputerAction({ action: "inspect" }), { action: "inspect" });
  assert.throws(() => validateComputerAction({ action: "inspect", visual: "yes" }));
});
test("rejects visual clicks with missing targets or low confidence", () => {
  assert.throws(() => validateComputerAction({ action: "visual_click", snapshotId: id, x: 10, y: 10, targetDescription: "Save", confidence: "low" }));
  assert.throws(() => validateComputerAction({ action: "visual_click", snapshotId: id, x: 10, y: 10, targetDescription: "", confidence: "high" }));
  assert.throws(() => validateComputerAction({ action: "visual_click", snapshotId: id, x: 10, y: 10, targetDescription: "x".repeat(161), confidence: "high" }));
});
test("maps screenshot coordinates to physical window coordinates and enforces image bounds", () => {
  const action = validateComputerAction({ action: "visual_click", snapshotId: id, x: 640, y: 450, targetDescription: "Save button", confidence: "high" });
  assert.deepEqual(mapVisualClickToWindow(action as Extract<typeof action, { action: "visual_click" }>, {
    left: 100, top: 200, right: 1380, bottom: 1100, visualFrame: { width: 1280, height: 900 },
  }), { action: "click", snapshotId: id, x: 740, y: 650, button: "left", count: 1, requireVisualMatch: true, visualTarget: "Save button", visualConfidence: "high" });
  assert.throws(() => mapVisualClickToWindow({ action: "visual_click", snapshotId: id, x: 1280, y: 10, targetDescription: "outside", confidence: "high" }, {
    left: 0, top: 0, right: 1280, bottom: 900, visualFrame: { width: 1280, height: 900 },
  }));
  assert.throws(() => mapVisualClickToWindow({ action: "visual_click", snapshotId: id, x: 10, y: 10, targetDescription: "target", confidence: "high" }, { left: 0, top: 0, right: 10, bottom: 10 }));
});
test("preserves literal user text without turning it into shell source", () => {
  const text = "नमस्ते $HOME $(calc) `quotes`\nhello";
  assert.deepEqual(validateComputerAction({ action: "type", snapshotId: id, text, command: "ignored" }), { action: "type", snapshotId: id, text });
  assert.deepEqual(validateComputerAction({ action: "key", snapshotId: id, keys: ["CTRL", "A"] }), { action: "key", snapshotId: id, keys: ["CTRL", "A"] });
});
test("snapshots are single use and only valid for the observed target", () => {
  const session = new ComputerSession();
  assert.throws(() => session.observe(id, {}));
  session.enable();
  session.observe(id, { windowId: "123" }, 100);
  assert.deepEqual(session.consume(id, 101), { windowId: "123" });
  assert.throws(() => session.consume(id, 102));
});
test("stop, re-enable, mismatched IDs and expiration invalidate snapshots", () => {
  const session = new ComputerSession();
  session.enable(); session.observe(id, {}, 100);
  assert.throws(() => session.consume(id, 120101));
  session.observe(id, {}); session.stop(); session.enable();
  assert.throws(() => session.consume(id));
  session.observe(id, {});
  assert.throws(() => session.consume("different"));
  assert.throws(() => session.consume(id));
});

import { guideMatches, sameGuideControl } from "./guide-match.ts";
test("guide ranks named controls and excludes hidden, disabled and out-of-window results", () => {
  const bounds = {left:-640,top:0,right:0,bottom:480};
  const button = {name:"Save",type:"ControlType.Button",automationId:"save",x:-80,y:50,enabled:true};
  const controls = [{...button,name:"Save as"},button,{...button,enabled:false},{...button,x:0},{...button,name:""}];
  assert.deepEqual(guideMatches("Where is the save button?",controls,bounds).map(m=>m.control.name),["Save","Save as"]);
  assert.equal(guideMatches("Where is the Save button?",[{...button,type:"ControlType.Pane"}],bounds).length,1);
  assert.equal(guideMatches("unrelated",controls,bounds).length,0);
  assert.equal(guideMatches("",controls,bounds).length,0);
  assert.equal(sameGuideControl(button,{...button,x:-79}),false);
  assert.equal(sameGuideControl(button,{...button,automationId:"cancel"}),false);
  assert.equal(sameGuideControl(button,button),true);
});
