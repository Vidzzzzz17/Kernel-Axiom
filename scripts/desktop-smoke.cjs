// Runs against the packaged Windows app in CI; native input targets a disposable fixture.
const { _electron: electron } = require('../.smoke-tools/node_modules/playwright');
const path = require('node:path');
const fs = require('node:fs');
const { spawn } = require('node:child_process');

(async () => {
  const app = await electron.launch({
    executablePath: path.resolve(process.env.AXIOM_SMOKE_EXE || 'release/win-unpacked/Kernel Axiom.exe'),
    ...(process.env.AXIOM_SMOKE_PROFILE ? {args:['--user-data-dir='+process.env.AXIOM_SMOKE_PROFILE],env:{...process.env,APPDATA:process.env.AXIOM_SMOKE_PROFILE,LOCALAPPDATA:process.env.AXIOM_SMOKE_PROFILE}} : {}),
    timeout: 60000,
  });
  let page;
  let fixture;
  try {
    if(process.env.AXIOM_EXPECT_VERSION && await app.evaluate(({app})=>app.getVersion()) !== process.env.AXIOM_EXPECT_VERSION) throw Error('Installed app version mismatch');
    page = await app.firstWindow();
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') console.error(message.text()); });
    page.on('requestfailed', request => console.error('Request failed:', request.url(), request.failure()));
    const setupButton = (name) => page.getByRole('button', { name, exact: true });
    await page.locator('#composer').waitFor();
    if (await page.getByLabel('Model provider').count()) throw Error('Unexpected model wizard');
    if ((await page.evaluate(()=>window.kernel.computer.status())).enabled) throw Error('PC was enabled automatically');
    await setupButton('Help me plan my day').click();
    await page.waitForFunction(()=>document.querySelector('#composer')?.value==='Help me plan my day');
    await setupButton('Chat connection').click();
    await setupButton('Other models').click();
    await page.getByLabel('Model provider').selectOption('demo');
    await setupButton('Save').click();
    await setupButton('Back to chat').click();
    if (await page.locator('#composer').inputValue() !== 'Help me plan my day') throw Error('Lost unsent draft');
    // No network or desktop actions: stop two demo tasks and switch between their drafts.
    const composer = page.locator('#composer');
    const newTask = setupButton('New task');
    for (const title of ['First draft fixture', 'Second draft fixture']) {
      await composer.fill(title);
      await composer.press('Enter');
      await setupButton('Stop').click();
      await setupButton('Send').waitFor();
      await composer.fill('Private note for ' + title);
      await newTask.click();
      await setupButton('Help me plan my day').waitFor();
      if (await composer.inputValue()) throw Error('Task draft appeared on home');
    }
    for (const title of ['First draft fixture', 'Second draft fixture']) {
      await page.locator('aside').getByRole('button', {name:title,exact:true}).click();
      await page.waitForFunction(t => document.querySelector('#composer')?.value === 'Private note for ' + t, title);
    }
    await newTask.click();
    await page.getByRole('heading', { name: 'What can I help you get done?' }).waitFor();
    await page.getByRole('button',{name:'Hide sidebar',exact:true}).click();
    await page.getByRole('button',{name:'Show sidebar',exact:true}).waitFor();
    await page.getByRole('button',{name:'Show sidebar',exact:true}).click();
    await page.getByText('Ask first · PC off',{exact:true}).waitFor();
    await page.getByRole('region',{name:'Recent tasks'}).waitFor();
    await page.getByRole('button',{name:'Review permissions'}).click();
    await page.getByRole('dialog',{name:'PC control'}).waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('dialog',{name:'PC control'}).waitFor({state:'detached'});
    fs.mkdirSync('release/smoke',{recursive:true});
    await page.screenshot({path:'release/smoke/aside-inspired-home.png'});
    await page.getByRole('button', { name: 'PC setup', exact: true }).click();
    const modal = page.getByRole('dialog', { name: 'PC control' });
    await modal.waitFor();
    await modal.getByText('Off',{exact:true}).waitFor();
    if(await modal.getByLabel('Model provider').count())throw Error('Advanced settings should start closed');
    if (!await modal.getByRole('button', { name: 'Check and enable PC control' }).isDisabled()) throw new Error('Demo mode must not enable PC control');
    await setupButton('Other models').click();
    await modal.getByLabel('Model provider').selectOption('ollama');
    await modal.getByRole('button', { name: 'Save', exact: true }).click();
    await modal.getByText('Model saved.', { exact: true }).waitFor();
    if (!await modal.getByRole('button', { name: 'Check and enable PC control' }).isEnabled()) throw new Error('Desktop bridge is not available');
    fs.mkdirSync('release/smoke', { recursive: true });
    await page.screenshot({ path: 'release/smoke/pc-setup.png' });
    await page.keyboard.press('Escape');
    await modal.waitFor({ state: 'detached' });
    await page.reload();
    await page.getByRole('heading', { name: 'What can I help you get done?' }).waitFor();
    await page.getByRole('button', { name: 'PC setup', exact: true }).click();
    await page.getByRole('dialog', { name: 'PC control' }).waitFor();
    await setupButton('Other models').click();
    if (await page.getByLabel('Model provider').inputValue() !== 'ollama') throw new Error('Saved model was not restored');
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
    const guideReady=app.waitForEvent("window",{timeout:12000});
    await page.getByRole("button",{name:"Screen guide",exact:true}).click();
    const guide=await guideReady;
    guide.setDefaultTimeout(12000);
    try {
      await guide.getByLabel("Window to guide").selectOption({label:"Axiom Automation Fixture"});
      await guide.getByLabel("Find a control").fill("Where is the Fixture click button?");
      await app.evaluate(({BrowserWindow,screen})=>{
        const panel=BrowserWindow.getAllWindows().find(w=>w.getTitle().includes("Screen guide"));
        if(!panel)throw Error("Guide window missing");
        const area=screen.getPrimaryDisplay().workArea;
        panel.setPosition(area.x+area.width-panel.getBounds().width,area.y);
      });
      await guide.getByRole("button",{name:"Find",exact:true}).click();
      await guide.getByText(/Highlighted\.|No visible match\.|The target moved|refresh the list/).waitFor();
      if(!(await guide.getByText("Highlighted.",{exact:false}).isVisible())){
        await guide.getByLabel("Find a control").fill("Fixture");
        await guide.getByRole("button",{name:"Find",exact:true}).click();
        await guide.getByText(/Select a match|Highlighted\.|No visible match\.|The target moved|refresh the list/).waitFor();
        throw Error("Unable to point to fixture by label and role");
      }
      await guide.getByText("Highlighted.",{exact:false}).waitFor();
      const shown=await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().some(w=>w.getTitle()==="Axiom highlight"&&w.isVisible()&&!w.isFocusable()));
      if(!shown || await page.evaluate(async()=>(await window.kernel.computer.status()).enabled))throw Error("Guide must point without enabling input");
      await guide.getByLabel("Find a control").fill("No subject here");
      await guide.getByRole("button",{name:"Find",exact:true}).click();
      await guide.getByText("No visible match.",{exact:false}).waitFor();
      if(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().some(w=>w.getTitle()==="Axiom highlight")))throw Error("Changing search left a stale pointer");
      await guide.getByLabel("Close guide").click();
      console.log("PASS: local guide found a live fixture control, showed and cleared a non-focusable highlight with PC input disabled.");
    }catch(error){
      console.error("Guide state:",await guide.locator("body").innerText().catch(()=>"unavailable"));
      throw error;
    }
    const overlayReady = app.waitForEvent("window", { timeout: 10000 });
    const enabled = await page.evaluate(() => window.kernel.computer.enable());
    if (!enabled.enabled) throw new Error('Native PC session did not enable');
    const overlay = await overlayReady;
    await overlay.getByText("Kernel Axiom · PC control active", { exact: true }).waitFor();
    await page.evaluate(() => { window.__overlaySteerPromise = new Promise(resolve => window.kernel.computer.onSteer(resolve)); });
    await overlay.getByLabel("Steering instruction").fill("Check the current window before continuing.");
    await overlay.getByRole("button", { name: "Send", exact: true }).click();
    const steeringNote = await page.evaluate(() => window.__overlaySteerPromise);
    if (steeringNote !== "Check the current window before continuing.") throw new Error("Overlay steering was not delivered to the app renderer");
    const nativeLatencies=[];
    const act = async action => { const at=Date.now(); const result=await page.evaluate(value => window.kernel.computer.execute(value), action); nativeLatencies.push({action:action.action,ms:Date.now()-at}); return result; };
    const listing = await act({ action: 'inspect', windowId: fixtureWindowId });
    const target = listing.windows.find(window => window.title === 'Axiom Automation Fixture');
    if (!target) throw new Error('Fixture was not found by native inspection: ' + JSON.stringify({ exitCode: fixture.exitCode, listing }));
    const inspect = () => act({ action: 'inspect', windowId: target.windowId });
    let snapshot = await inspect();
    const button = snapshot.controls.find(control => control.name === 'Fixture click');
    if (!button) throw new Error('Native accessibility controls were not returned');
    if(snapshot.controls.some(control=>control.name==="Click verified"))throw Error("Guide activated the target");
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
    await overlay.getByRole("button", { name: "Stop", exact: true }).click();
    await page.waitForFunction(async () => !(await window.kernel.computer.status()).enabled);
    let rejected = false;
    try { await act({ action: 'type', snapshotId: snapshot.snapshotId, text: 'Must not run' }); } catch { rejected = true; }
    if (!rejected) throw new Error('Input was allowed after stop');
    if (errors.length) throw new Error('Renderer errors: ' + errors.join('; '));
    console.log('Native action round trips (ms):', JSON.stringify(nativeLatencies));
    console.log('Packaged desktop smoke test passed: onboarding, branding, setup, persistence, overlay visibility, text steering, independent stop, native inspection, clicking, typing, Unicode and shortcuts.');
  } catch (error) {
    fs.mkdirSync('release/smoke', { recursive: true });
    if (page) {
      console.error((await page.locator('body').innerText().catch(() => '')).slice(0, 3000));
      await page.screenshot({ path: 'release/smoke/failure.png' }).catch(() => undefined);
    }
    throw error;
  } finally { fixture?.kill(); await app.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
