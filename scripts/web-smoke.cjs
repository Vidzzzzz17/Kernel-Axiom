// Exercise the real app and IndexedDB. Missing credentials must show a real error,
// never a fabricated AI response. Hosted-provider response tests require secrets.
const { chromium } = require("../.smoke-tools/node_modules/playwright");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const assert = require("node:assert/strict");
const server = spawn("bun", ["run", "dev", "--host", "127.0.0.1", "--port", "4173"], {
  stdio: "pipe",
  env: { ...process.env, KERNEL_ELECTRON: "" },
});
let browser;
let logs = "";
server.stdout.on("data", (d) => {
  logs = (logs + d).slice(-12000);
});
server.stderr.on("data", (d) => {
  logs = (logs + d).slice(-12000);
});
(async () => {
  try {
    const base = "http://127.0.0.1:4173";
    let ready = false;
    for (let i = 0; i < 120; i++) {
      try {
        ready = (await fetch(base, { signal: AbortSignal.timeout(1000) })).ok;
      } catch {
        /* server starting */
      }
      if (ready) break;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    assert.equal(ready, true, logs);
    browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base);
    await page.getByRole("button", { name: "Get started", exact: true }).click();
    await page.getByRole("combobox", { name: "Model provider" }).selectOption("cloud");
    await page.getByRole("button", { name: "Done", exact: true }).click();
    await page.getByRole("heading", { name: "What should we work on?" }).waitFor();
    await page
      .getByRole("textbox", { name: "Message", exact: true })
      .fill("Verify cloud availability");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await page.getByText(/Cloud workspace is not configured/).waitFor();
    await page.getByRole("button", { name: "Regenerate in new branch" }).click();
    await page.waitForFunction(
      () =>
        new Promise((resolve) => {
          const open = indexedDB.open("kernel-axiom");
          open.onsuccess = () => {
            const db = open.result;
            const count = db.transaction("messages").objectStore("messages").count();
            count.onsuccess = () => {
              resolve(count.result === 4);
              db.close();
            };
          };
        }),
    );
    await page.getByText(/Cloud workspace is not configured/).waitFor();
    await page.getByRole("button", { name: "Regenerate in new branch" }).waitFor();
    const counts = await page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const open = indexedDB.open("kernel-axiom");
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const db = open.result,
              tx = db.transaction(["tasks", "messages"], "readonly");
            const tasks = tx.objectStore("tasks").count(),
              messages = tx.objectStore("messages").count();
            tx.oncomplete = () => {
              resolve({ tasks: tasks.result, messages: messages.result });
              db.close();
            };
          };
        }),
    );
    assert.equal(counts.tasks, 2);
    assert.equal(counts.messages, 4);
    fs.mkdirSync("test-results", { recursive: true });
    await page.screenshot({ path: "test-results/desktop.png", fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      true,
      "Mobile horizontal overflow",
    );
    await page.screenshot({ path: "test-results/mobile.png", fullPage: true });
    await page.reload();
    await page.getByRole("heading", { name: "What should we work on?" }).waitFor();
    await page.getByRole("button", { name: "Open tasks", exact: true }).click();
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("tab", { name: "Cloud", exact: true }).click();
    await page.getByText(/Cloud workspace is not configured/).waitFor();
    assert.deepEqual(errors, []);
    console.log(
      "Web smoke passed: onboarding, honest configuration error, durable branching, mobile layout, cloud settings.",
    );
  } finally {
    await browser?.close();
    server.kill();
  }
})().catch((error) => {
  console.error(error);
  console.error(logs);
  process.exitCode = 1;
});
