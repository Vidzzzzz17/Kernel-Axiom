import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { NativeComputerWorker } from "./native-computer-worker.ts";

const fixture = `
const readline = require("node:readline");
let count = 0;
readline.createInterface({input:process.stdin}).on("line", line => {
  const {id, request} = JSON.parse(line);
  count++;
  if (request.action === "wait") return;
  if (request.action === "exit") process.exit(1);
  if (request.action === "bad") { console.log(JSON.stringify({id:"wrong",payload:"{}"})); return; }
  if (request.action === "oversize") { console.log("x".repeat(2000001)); return; }
  if (request.action === "error") { console.log(JSON.stringify({id,error:"native failure"})); return; }
  const response = JSON.stringify({id,payload:JSON.stringify({count,text:request.text})});
  process.stdout.write(response.slice(0, 5));
  setTimeout(() => process.stdout.write(response.slice(5) + "\\n"), 5);
});
`;
function make(timeout = 3000, idle = 30000) {
  let launches = 0;
  const worker = new NativeComputerWorker(() => {
    launches++;
    return spawn(process.execPath, ["-e", fixture], { stdio: "pipe" });
  }, timeout, idle);
  return {worker, launches: () => launches};
}
test("sequential warm requests reuse a single process and preserve literal text", async () => {
  const {worker, launches} = make();
  try {
    const text = "नमस्ते $HOME $(calc) `quotes`\nnext line";
    assert.deepEqual(await worker.execute({action:"type",text}), {count:1,text});
    assert.deepEqual(await worker.execute({action:"inspect"}), {count:2});
    assert.equal(launches(),1);
    assert.equal(worker.busy,false);
  } finally { worker.stop(); }
});
test("Stop kills an active process and blocks concurrent or queued actions", async () => {
  const {worker, launches} = make();
  try {
    const active = worker.execute({action:"wait"});
    await assert.rejects(worker.execute({action:"type"}), /another computer/i);
    worker.stop();
    await assert.rejects(worker.execute({action:"type"}), /another computer/i);
    await assert.rejects(active, /stopped/i);
    assert.equal(worker.busy,false);
    assert.equal(launches(),1);
    assert.deepEqual(await worker.execute({action:"inspect"}), {count:1});
    assert.equal(launches(),2);
  } finally { worker.stop(); }
});
for (const [action, pattern] of [["bad", /invalid response/i], ["oversize", /invalid response/i], ["error", /native failure/i], ["exit", /closed/i]] as const) {
  test("fails closed after " + action + " response without automatic retry", async () => {
    const {worker, launches} = make();
    try {
      await assert.rejects(worker.execute({action}), pattern);
      assert.equal(launches(),1);
      assert.equal(worker.busy,false);
      assert.deepEqual(await worker.execute({action:"inspect"}), {count:1});
      assert.equal(launches(),2);
    } finally { worker.stop(); }
  });
}
test("timeout kills worker without replaying an action", async () => {
  const {worker, launches} = make(250);
  try {
    await assert.rejects(worker.execute({action:"wait"}), /timed out/i);
    assert.equal(worker.busy,false);
    assert.equal(launches(),1);
  } finally { worker.stop(); }
});
test("idle worker closes and next explicit request gets a fresh process", async () => {
  const {worker, launches} = make(3000, 20);
  try {
    assert.deepEqual(await worker.execute({action:"inspect"}), {count:1});
    // Wait until expiry + close. Allow slow CI up to 3 seconds.
    await new Promise(resolve => setTimeout(resolve, 50));
    for (let i=0; i<300 && worker.busy; i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.deepEqual(await worker.execute({action:"inspect"}), {count:1});
    assert.equal(launches(),2);
  } finally { worker.stop(); }
});
