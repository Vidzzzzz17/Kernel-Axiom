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
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base);
    await page.getByRole("button", { name: "Get started", exact: true }).click();
    await page.getByRole("combobox", { name: "Model provider" }).selectOption("cloud");
    await page.getByRole("button", { name: "Done", exact: true }).click();
    await page.getByRole("heading", { name: "What should we work on?" }).waitFor();
    const openPeek = page.getByRole("button", { name: "Open Axiom Peek", exact: true });
    await openPeek.click();
    const panel = page.getByRole("region", { name: "Axiom widgets" });
    await panel.getByRole("button", { name: "Voice", exact: true }).waitFor();
    await page.keyboard.press("Escape");
    await panel.waitFor({ state: "hidden" });
    const composer = page.getByRole("textbox", { name: "Message", exact: true });
    await composer.fill("existing draft");
    await page.getByRole("button", { name: "Explain", exact: true }).click();
    await page.waitForFunction(() =>
      document.querySelector("#composer")?.value.startsWith("Explain this"),
    );
    assert.match(await composer.inputValue(), /existing draft$/);
    await page
      .getByRole("textbox", { name: "Message", exact: true })
      .fill("Verify cloud availability");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    const regenerate = page.getByRole("button", { name: "Regenerate in new branch" });
    await regenerate.waitFor();
    const failure = page.getByText(/Cloud workspace is not configured/);
    await failure.waitFor();
    assert.equal(await failure.count(), 1);
    await regenerate.click();
    const snapshot = () =>
      page.evaluate(
        () =>
          new Promise((resolve, reject) => {
            const open = indexedDB.open("kernel-axiom");
            open.onerror = () => reject(open.error);
            open.onsuccess = () => {
              const db = open.result;
              const tx = db.transaction(["tasks", "messages"], "readonly");
              const tasks = tx.objectStore("tasks").getAll();
              const messages = tx.objectStore("messages").getAll();
              tx.oncomplete = () => {
                resolve({ tasks: tasks.result, messages: messages.result });
                db.close();
              };
              tx.onabort = () => {
                reject(tx.error);
                db.close();
              };
            };
          }),
      );
    // Poll awaited, committed transactions outside waitForFunction. A Promise
    // returned by its predicate is truthy before the IndexedDB request finishes.
    let records;
    const deadline = Date.now() + 20000;
    do {
      records = await snapshot();
      if (records.tasks.length === 2 && records.messages.length === 4) break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    } while (Date.now() < deadline);
    assert.equal(records.tasks.length, 2);
    assert.equal(records.messages.length, 4, JSON.stringify(records));
    for (const task of records.tasks) {
      const messages = records.messages.filter((m) => m.taskId === task.id);
      assert.equal(messages.length, 2);
      assert.deepEqual(messages.map((m) => m.role).sort(), ["assistant", "user"]);
      assert.match(
        messages.find((m) => m.role === "assistant").content,
        /Cloud workspace is not configured/,
      );
    }
    const branch = records.tasks.find((t) => t.parentTaskId);
    assert.ok(branch);
    assert.ok(records.tasks.some((t) => t.id === branch.parentTaskId));
    await page.getByText(/Cloud workspace is not configured/).waitFor();
    await page.getByRole("button", { name: "Regenerate in new branch" }).waitFor();
    fs.mkdirSync("test-results", { recursive: true });
    await page.screenshot({ path: "test-results/desktop.png", fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      true,
      "Mobile horizontal overflow",
    );
    await page.screenshot({ path: "test-results/mobile.png", fullPage: true });
    await openPeek.click();
    await panel.getByText("Needs attention", { exact: true }).waitFor();
    await page.waitForFunction(
      () => document.querySelector(".peek-open")?.getBoundingClientRect().width > 335,
    );
    await page.screenshot({ path: "test-results/peek-mobile.png", fullPage: true });
    await panel.getByRole("button", { name: "Chat", exact: true }).click();
    await panel.waitFor({ state: "hidden" });
    const button = (name) => page.getByRole("button", { name, exact: true });
    const day = page.getByRole("dialog", { name: "My Day" });
    await button("Save reply").click();
    await button("Unsave reply").waitFor();
    await button("Turn into tasks").click();
    const draft = day.getByLabel("Review tasks from this reply");
    assert.match(await draft.inputValue(), /Cloud workspace is not configured/);
    await draft.fill("Review launch\nCheck provider");
    await button("Important").click();
    await button("Add tasks").click();
    await button("Complete Review launch").click();
    await button("Complete Review launch").waitFor({ state: "hidden" });
    await button("Edit Check provider").click();
    await day.getByLabel("Edit task").fill("Verify provider");
    await button("Save changes").click();
    await button("Complete Verify provider").waitFor();
    assert.equal(await day.evaluate((el) => el.scrollWidth <= el.clientWidth), true);
    await page.screenshot({ path: "test-results/day.png", fullPage: true });
    await button("View reply").click();
    await day.waitFor({ state: "hidden" });
    await page.waitForFunction(() => document.activeElement?.id.startsWith("message-"));
    await composer.fill("/todo Plan tomorrow");
    await button("Send").click();
    await button("Tomorrow").click();
    await button("Add tasks").click();
    await button("Complete Plan tomorrow").waitFor();
    await page.reload();
    await button("Open My Day").click();
    await button("Complete Verify provider").waitFor();
    await button("Done").click();
    await button("Reopen Review launch").click();
    await button("Saved").click();
    await day.getByText(/Cloud workspace is not configured/).waitFor();
    await button("Find").click();
    await day.getByLabel("Search all messages").fill("Cloud workspace");
    await day.locator("mark").first().waitFor();
    await day.locator("mark").first().click();
    await day.waitFor({ state: "hidden" });
    await page.waitForFunction(() => document.activeElement?.id.startsWith("message-"));
    await button("Edit in new branch").click();
    await button("Edit in new branch").waitFor({ state: "hidden" });
    assert.equal(await composer.inputValue(), "Verify cloud availability");
    assert.equal((await snapshot()).messages.length, 4);
    await button("Follow this chat").click();
    const companion = page.getByRole("dialog", { name: "Axiom Companion" });
    await companion.getByLabel("What should I follow up on?").fill("Review launch readiness");
    await companion.getByLabel("Approach").selectOption("Reviewer");
    await button("Save check-in").click();
    await button("Prepare draft").waitFor();
    await page.reload();
    await button("Open daily brief").click();
    await companion.getByText("Review launch readiness", { exact: true }).waitFor();
    await button("Plan my day").click();
    const review = companion.getByLabel("Review your draft");
    assert.match(await review.inputValue(), /Verify provider/);
    assert.match(await review.inputValue(), /Review launch readiness/);
    await button("Back").click();
    await button("Pause check-in").click();
    await button("Resume check-in").click();
    await companion.getByText("Due now", { exact: true }).waitFor();
    assert.equal(await companion.evaluate((el) => el.scrollWidth <= el.clientWidth), true);
    await page.screenshot({ path: "test-results/companion.png", fullPage: true });
    await button("Done today").click();
    await button("Done today").waitFor({ state: "hidden" });
    await button("Prepare draft").click();
    assert.match(await review.inputValue(), /reviewer/);
    assert.doesNotMatch(await review.inputValue(), /Verify provider/);
    await button("Open in chat").click();
    await companion.waitFor({ state: "hidden" });
    await page.waitForFunction(() =>
      document.querySelector("#composer")?.value.includes("Review launch readiness"),
    );
    assert.equal((await snapshot()).messages.length, 4);
    await composer.fill("/brief");
    await button("Send").click();
    await button("Remove check-in").click();
    await button("Remove and keep chat").click();
    await button("Prepare draft").waitFor({ state: "hidden" });
    assert.equal((await snapshot()).tasks.length, 3);
    await page.reload();
    await composer.fill("/week");
    await button("Send").click();
    const agenda = day.getByRole("region", { name: "Weekly agenda" });
    await agenda.waitFor();
    await button("Move Verify provider to tomorrow").click();
    await button("Undo").click();
    await button("Complete Verify provider").waitFor();
    await button("Next week").click();
    await button("Back to today").click();
    await button("Add task").click();
    await day.getByLabel("Add to My Day").fill("Study sprint");
    await day.getByLabel("Repeat task").selectOption("Daily");
    await button("Add tasks").click();
    await button("Complete Study sprint").click();
    await button("Complete Study sprint").waitFor({ state: "hidden" });
    await agenda.locator("button[aria-pressed]").nth(1).click();
    await button("Complete Study sprint").waitFor();
    await button("Complete Plan tomorrow").waitFor();
    assert.equal(await day.evaluate((el) => el.scrollWidth <= el.clientWidth), true);
    await page.screenshot({ path: "test-results/week.png", fullPage: true });
    await page.reload();
    await button("Open My Day").click();
    await button("Done").click();
    await button("Reopen Study sprint").click();
    await button("Today").click();
    await button("Complete Study sprint").click();
    await button("Complete Study sprint").waitFor({ state: "hidden" });
    await button("Later").click();
    await button("Complete Study sprint").waitFor();
    assert.equal(await button("Complete Study sprint").count(), 1);
    assert.equal((await snapshot()).messages.length, 4);
    await page.reload();
    // Transport fixture only. Android verifies the real free model separately.
    const requests = [];
    await context.route("**/api/opensource/chat/completions", async (route) => {
      requests.push(route.request().postDataJSON());
      const frame = JSON.stringify({
        choices: [{ delta: { content: "- Review the test plan\n- Confirm the release" } }],
      });
      await route.fulfill({
        status: 200,
        contentType: "text/event-stream",
        body: "data: " + frame + "\n\ndata: [DONE]\n\n",
      });
    });
    // Both tabs watch the same database. Exactly one can claim a due occurrence.
    const second = await context.newPage();
    await second.goto(base);
    await second.getByRole("button", { name: "Open daily brief", exact: true }).waitFor();
    await page.bringToFront();
    await composer.fill("/routine Prepare a checklist");
    await button("Send").click();
    const routines = page.getByRole("dialog", { name: "Routines", exact: true });
    await routines.getByLabel("Routine name").fill("Sunday review");
    await routines.getByLabel("Run immediately").check();
    assert.equal(requests.length, 0);
    await button("Approve and run").click();
    await button("Open result for Sunday review").waitFor();
    await second.getByRole("button", { name: "1 new routine result · Open inbox" }).waitFor();
    await second.close();
    assert.equal(requests.length, 1);
    assert.equal(requests[0].messages.length, 1);
    assert.match(requests[0].messages[0].content, /^Local date: [0-9-]+\n\nPrepare a checklist$/);
    assert.equal(requests[0].tools, undefined);
    await page.reload();
    await button("1 new routine result · Open inbox").click();
    await button("Open result for Sunday review").click();
    await routines.getByText(/Review the test plan/).waitFor();
    assert.equal(await routines.evaluate((el) => el.scrollWidth <= el.clientWidth), true);
    await page.screenshot({ path: "test-results/routines.png", fullPage: true });
    await button("Back to routines").click();
    await button("Schedules").click();
    await button("Pause routine").click();
    await button("Schedule").waitFor();
    await button("Remove routine").click();
    await button("Delete with results").click();
    await button("Remove routine").waitFor({ state: "hidden" });
    assert.equal(requests.length, 1);
    assert.equal((await snapshot()).messages.length, 4);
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
