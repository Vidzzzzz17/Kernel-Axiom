// Runs against the packaged Windows app in CI; native input targets a disposable fixture.
const { _electron: electron } = require('../.smoke-tools/node_modules/playwright');
const path = require('node:path');
const fs = require('node:fs');
const { spawn } = require('node:child_process');

(async () => {
  const app = await electron.launch({
    executablePath: path.resolve('release/win-unpacked/Kernel Axiom.exe'),
    timeout: 60000,
  });
  let page;
  let fixture;
  try {
    page = await app.firstWindow();
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') console.error(message.text()); });
    page.on('requestfailed', request => console.error('Request failed:', request.url(), request.failure()));
    await page.getByRole('button', { name: 'Get started', exact: true }).click();
    await page.getByRole('combobox', { name: 'Model provider' }).selectOption('demo');
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await page.getByRole('heading', { name: 'What should we work on?' }).waitFor();
    const openOverlay = async () => {
      const [panel] = await Promise.all([
        app.waitForEvent('window'),
        page.getByRole('button', { name: 'PC Command', exact: true }).click(),
      ]);
      await panel.getByRole('heading', { name: 'PC Command', exact: true }).waitFor();
      if (!await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some(w =>
        w.webContents.getURL().endsWith('/overlay.html') && w.isAlwaysOnTop()))) throw new Error('PC Command is not floating');
      return panel;
    };
    const expectOverlayClose = async (panel, trigger) => {
      const closed = panel.waitForEvent('close', { timeout: 5000 });
      await Promise.all([closed, trigger().catch(error => {
        // A real native window can close before Playwright receives the
        // input acknowledgement. The separate close event must still arrive.
        if (!/Target page, context or browser has been closed/.test(error.message)) throw error;
      })]);
    };
    let command = await openOverlay();
    await command.getByRole('textbox', { name: 'PC command draft' }).fill('Type hello in the fixture');
    if (!await command.getByRole('button', { name: 'Send', exact: true }).isDisabled()) throw new Error('PC Command bypassed native access');
    if (await command.evaluate(() => !!window.kernel || typeof window.require !== 'undefined')) throw new Error('PC Command has an unrestricted bridge');
    await command.keyboard.press('Escape');
    await expectOverlayClose(command, () => command.keyboard.press('Escape'));
    await page.getByRole('button', { name: 'PC setup', exact: true }).click();
    const modal = page.getByRole('dialog', { name: 'Set up your assistant' });
    await modal.waitFor();
    if (!await modal.getByRole('button', { name: 'Enable PC control' }).isDisabled()) throw new Error('Demo mode must not enable PC control');
    await modal.getByRole('combobox', { name: 'Model provider' }).selectOption('ollama');
    await modal.getByRole('button', { name: 'Save', exact: true }).click();
    await modal.getByText('Model saved.', { exact: true }).waitFor();
    await modal.getByRole('button', { name: 'Enable PC control' }).and(page.locator(':enabled')).waitFor();
    fs.mkdirSync('release/smoke', { recursive: true });
    await page.screenshot({ path: 'release/smoke/pc-setup.png' });
    await page.keyboard.press('Escape');
    await modal.waitFor({ state: 'detached' });
    await page.reload();
    await page.getByRole('heading', { name: 'What should we work on?' }).waitFor();
    await page.getByRole('button', { name: 'PC setup', exact: true }).click();
    await page.getByRole('dialog', { name: 'Set up your assistant' }).waitFor();
    if ((await modal.getByRole('combobox', { name: 'Model provider' }).inputValue()) !== 'ollama') throw new Error('Saved model was not restored');
    await page.keyboard.press('Escape');
    if (errors.length) throw new Error('Renderer errors: ' + errors.join('; '));
    // Native permission is stubbed only in this isolated test process. Production
    // still shows the native dialog and the agent separately tests each approval.
    await app.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false }); });
    // The fixture must create a visible window on the disposable CI desktop.
    // STARTF_USESHOWWINDOW/SW_HIDE would also hide its first WinForms window.
    fixture = spawn('powershell.exe', ['-NoLogo', '-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', path.resolve('scripts/desktop-fixture.ps1')], { windowsHide: false, stdio: ['ignore', 'pipe', 'pipe'] });
    fixture.stderr.on('data', data => console.error('Fixture:', data.toString()));
    const fixtureWindowId = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Fixture did not become ready within 30 seconds')), 30000);
      let output = '';
      fixture.stdout.on('data', data => {
        output += data.toString();
        const ready = output.match(/Fixture ready: (\d+)/);
        if (ready) { clearTimeout(timeout); resolve(ready[1]); }
      });
      fixture.once('error', error => { clearTimeout(timeout); reject(error); });
      fixture.once('exit', code => { clearTimeout(timeout); reject(new Error('Fixture exited before readiness: ' + code)); });
    });
    await page.getByRole('button', { name: 'PC setup', exact: true }).click();
    await page.getByRole('button', { name: 'Enable PC control' }).click();
    await page.getByRole("button", { name: "Disable PC control" }).waitFor();
    await page.getByRole("button", { name: "Close PC setup" }).click();
    await page.getByRole('button', { name: 'PC control on', exact: true }).waitFor();
    command = await openOverlay();
    await command.getByRole('textbox', { name: 'PC command draft' }).fill('Inspect the fixture');
    if (!await command.getByRole('button', { name: 'Send', exact: true }).isEnabled()) throw new Error('PC Command did not recognize the enabled session');
    await command.screenshot({ path: 'release/smoke/pc-command-overlay.png' });
    await expectOverlayClose(command, () => command.getByRole('button', { name: 'Stop PC', exact: true }).click());
    if ((await page.evaluate(() => window.kernel.computer.status())).enabled) throw new Error('PC Command stop did not revoke input');
    const enabled = await page.evaluate(() => window.kernel.computer.enable());
    if (!enabled.enabled) throw new Error('Native PC session did not enable');
    const act = action => page.evaluate(value => window.kernel.computer.execute(value), action);
    const listing = await act({ action: 'inspect', windowId: fixtureWindowId });
    const target = listing.windows.find(window => window.title === 'Axiom Automation Fixture');
    if (!target) throw new Error('Fixture was not found by native inspection: ' + JSON.stringify({ exitCode: fixture.exitCode, listing }));
    const inspect = () => act({ action: 'inspect', windowId: target.windowId });
    let snapshot = await inspect();
    const button = snapshot.controls.find(control => control.name === 'Fixture click');
    if (!button) throw new Error('Native accessibility controls were not returned');
    await act({ action: 'click', snapshotId: snapshot.snapshotId, x: button.x, y: button.y, button: 'left', count: 1 });
    snapshot = await inspect();
    if (!snapshot.controls.some(control => control.name === 'Click verified')) throw new Error('Native click was not delivered');
    // Legacy WinForms may expose a generic Pane; its native EDIT class still identifies the field.
    const input = snapshot.controls.find(control => control.type === 'ControlType.Edit' || /EDIT/i.test(control.className));
    if (!input) throw new Error('Fixture text field was not returned: ' + JSON.stringify(snapshot.controls));
    await act({ action: 'click', snapshotId: snapshot.snapshotId, x: input.x, y: input.y, button: 'left', count: 1 });
    snapshot = await inspect();
    await act({ action: 'type', snapshotId: snapshot.snapshotId, text: 'Hello from Axiom' });
    snapshot = await inspect();
    if (!snapshot.controls.some(control => control.name === 'Hello from Axiom')) throw new Error('Native typing was not delivered: ' + JSON.stringify(snapshot.controls));
    await act({ action: 'key', snapshotId: snapshot.snapshotId, keys: ['CTRL', 'A'] });
    snapshot = await inspect();
    if (!snapshot.controls.some(control => control.name === 'Shortcut verified')) throw new Error('Ctrl+A key events were not delivered: ' + JSON.stringify(snapshot.controls));
    await act({ action: 'type', snapshotId: snapshot.snapshotId, text: 'Unicode: नमस्ते' });
    snapshot = await inspect();
    if (!snapshot.controls.some(control => control.name === 'Unicode: नमस्ते')) throw new Error('Unicode typing or keyboard shortcut failed: ' + JSON.stringify(snapshot.controls));
    await page.evaluate(() => window.kernel.computer.stop());
    let rejected = false;
    try { await act({ action: 'type', snapshotId: snapshot.snapshotId, text: 'Must not run' }); } catch { rejected = true; }
    if (!rejected) throw new Error('Input was allowed after stop');
    if (errors.length) throw new Error('Renderer errors: ' + errors.join('; '));
    console.log('Packaged desktop smoke test passed: onboarding, branding, setup, persistence, native inspection, clicking, typing, Unicode, shortcuts and stop.');
  } catch (error) {
    fs.mkdirSync('release/smoke', { recursive: true });
    if (page) {
      console.error((await page.locator('body').innerText().catch(() => '')).slice(0, 3000));
      await page.screenshot({ path: 'release/smoke/failure.png' }).catch(() => undefined);
    }
    throw error;
  } finally { fixture?.kill(); await app.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
