// Runs against the packaged Windows app in CI; native input targets a disposable fixture.
const { _electron: electron } = require('../.smoke-tools/node_modules/playwright');
const path = require('node:path');
const fs = require('node:fs');
const { spawn, execFileSync } = require('node:child_process');
const http = require('node:http');
const exe = process.env.AXIOM_SMOKE_EXE ? path.resolve(process.env.AXIOM_SMOKE_EXE) : path.resolve('release/win-unpacked/Kernel Axiom.exe');

(async () => {
  let app = await electron.launch({ executablePath: exe, timeout: 60000, args: ['--use-fake-device-for-media-stream'] });
  const installed = !!process.env.AXIOM_SMOKE_EXE;
  let dataDir;
  let page;
  let fixture;
  let localModel;
  let alternateModel;
  let command;
  const watchdog = setTimeout(() => { console.error('Packaged/installed smoke exceeded the 170 second deadline'); app.process().kill(); process.exit(1); }, 170000);
  try {
    page = await app.firstWindow();
    dataDir = await app.evaluate(({ app }) => app.getPath('userData'));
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
      panel.setDefaultTimeout(20000);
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
    command = await openOverlay();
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
    // Exercise the real app-window capture. Stub only the loopback model
    // to keep CI offline and deterministic, never the video frames.
    const requests = [];
    let visionAvailable = false;
    const stub = port => async (req, res) => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = JSON.parse(Buffer.concat(chunks).toString() || '{}');
      requests.push({ port, path: req.url, body });
      if (req.method !== 'POST') { res.writeHead(404).end(); return; }
      if (req.url === '/api/show') {
        if (port === 11434 && body.model === 'qwen3.5:2b') {
          res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"capabilities":["completion"]}'); return;
        }
        if (port === 11435 && body.model === 'qwen3.5:2b-q4_K_M') {
          res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(visionAvailable
            ? { capabilities: ['vision'] } : { capabilities: ['vision'], remote_model: 'cloud' })); return;
        }
        res.writeHead(404).end(); return;
      }
      if (req.url === '/api/chat' && port === 11435 && visionAvailable && body.model === 'qwen3.5:2b-q4_K_M') {
        res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
        const content = body.format?.properties?.matched
          ? '{"text":"Fixture condition visible","matched":true}'
          : body.format ? '{"text":"Fixture pointer","point":[520,410]}' : 'Fixture visual reply';
        res.end(JSON.stringify({ message: { content } }) + '\n{"done":true}\n');
        return;
      }
      res.writeHead(404).end();
    };
    localModel = http.createServer(stub(11434));
    alternateModel = http.createServer(stub(11435));
    await Promise.all([
      new Promise((resolve, reject) => localModel.once('error', reject).listen(11434, '127.0.0.1', resolve)),
      new Promise((resolve, reject) => alternateModel.once('error', reject).listen(11435, '127.0.0.1', resolve)),
    ]);
    command = await openOverlay();
    await command.getByRole('button', { name: 'Screen Guide', exact: true }).click();
    await command.getByRole('button', { name: 'Check local vision', exact: true }).click();
    await command.getByText('No compatible local vision alias was confirmed.', { exact: false }).waitFor();
    if (requests.length !== 6 || requests.some(row => row.path !== '/api/show' || Object.keys(row.body).join(',') !== 'model')) throw new Error('Unready vision check sent something other than metadata');
    if (await command.getByLabel('Shared window preview', { exact: true }).evaluate(video => !!video.srcObject)) throw new Error('Readiness check started screen capture');
    visionAvailable = true;
    requests.length = 0;
    await command.getByRole('button', { name: 'Check local vision', exact: true }).click();
    await command.getByText('Local vision capability advertised: qwen3.5:2b-q4_K_M (port 11435). Answer quality not tested.', { exact: true }).waitFor();
    if (requests.length !== 2 || requests[0].port !== 11434 || requests[1].port !== 11435 || requests.some(row => row.path !== '/api/show')) throw new Error('Local vision check did not skip wrong alias');
    requests.length = 0;
    if (await command.evaluate(async () => {
      try { await window.axiomOverlay.guide.voiceSessionStart(); return true; } catch { return false; }
    })) throw new Error('Voice session started without an explicit share');
    await command.getByLabel('Window to share').selectOption({ label: 'Axiom Automation Fixture' });
    await command.getByRole('button', { name: 'Share window', exact: true }).click();
    await command.getByText('Sharing: Axiom Automation Fixture', { exact: true }).waitFor();
    const poster = command.getByLabel('Shared window preview', { exact: true });
    await command.waitForFunction(() => document.querySelector('#guide-preview')?.videoWidth > 0);
    const voiceGrant = await command.evaluate(async () => {
      const guide = window.axiomOverlay.guide;
      const limits = await guide.voiceSessionStart(true);
      let blocked = false;
      try { await guide.voiceSessionStart(); } catch { blocked = true; }
      const listenedBeforeReadback = await guide.voiceListenForSkip();
      guide.voiceSessionEnd();
      return { ...limits, blocked, listenedBeforeReadback };
    });
    if (voiceGrant.turns !== 4 || voiceGrant.duration !== 90000 || !voiceGrant.blocked || voiceGrant.listenedBeforeReadback) {
      throw new Error('Voice session grant was not bounded');
    }
    console.log('Windows voice session grant and limits verified without opening the microphone.');
    if (requests.length) throw new Error('Screen Guide sent data before a question was asked');
    if (!await poster.evaluate(video => video.srcObject.getVideoTracks().length === 1 && video.srcObject.getAudioTracks().length === 0)) throw new Error('Sharing was not video-only');
    await command.getByRole('textbox', { name: 'Question about the window' }).fill('What is open?');
    await command.getByRole('button', { name: 'Ask about this frame', exact: true }).click();
    await command.getByText('Fixture visual reply', { exact: true }).waitFor();
    if (requests.map(row => row.port+row.path).join(',') !== '11434/api/show,11435/api/show,11435/api/chat') throw new Error('Unexpected local requests');
    const data = requests[2].body.messages.at(-1).images;
    if (data.length !== 1 || !data[0].startsWith('/9j/')) throw new Error('No real JPEG frame reached the model');
    const dimensions = await app.evaluate(({ nativeImage }, frame) => nativeImage.createFromBuffer(Buffer.from(frame, 'base64')).getSize(), data[0]);
    if (dimensions.width < 100 || dimensions.height < 100) throw new Error('Frame could not be decoded');
    const askFinished = () => command.getByText('Sharing on · Answer reflects the frame you asked about', { exact: true }).waitFor();
    const askText = command.getByRole('textbox', { name: 'Question about the window' });
    const askButton = command.getByRole('button', { name: 'Ask about this frame', exact: true });
    await askFinished();
    await askText.fill('Where is it?');
    await askButton.click();
    await askFinished();
    const followup = requests.filter(row => row.path === '/api/chat').at(-1).body.messages;
    if (followup[1]?.content !== 'What is open?' || followup[2]?.content !== 'Fixture visual reply' ||
        followup.at(-1).content !== 'Where is it?' || followup.flatMap(row => row.images || []).length !== 1) {
      throw new Error('Follow-up did not send bounded text and exactly one fresh frame');
    }
    await command.getByRole('button', { name: 'New topic', exact: true }).click();
    await command.getByText('New topic · The window is still shared locally.', { exact: true }).waitFor();
    await askText.fill('Start fresh');
    await askButton.click();
    await askFinished();
    if (requests.filter(row => row.path === '/api/chat').at(-1).body.messages.length !== 2) {
      throw new Error('New topic retained previous context');
    }
    console.log('Windows follow-ups and New topic verified with a stub local model.');
    await command.getByRole('button', { name: 'Watch · 2 min', exact: true }).click();
    await command.getByText('Watch on · Latest sampled frame', { exact: true }).waitFor();
    await command.getByRole('button', { name: 'Stop Watch', exact: true }).click();
    await command.getByText('Watch stopped. The window is still shared locally.', { exact: true }).waitFor();
    await command.getByRole('button', { name: 'Watch for condition', exact: true }).click();
    await command.getByText('Possible match in the sampled frame · Watch stopped', { exact: true }).waitFor();
    await command.getByText('Fixture condition visible', { exact: true }).waitFor();
    await command.getByRole('button', { name: 'Watch · 2 min', exact: true }).waitFor();
    await command.getByRole('button', { name: 'Point', exact: true }).click();
    await command.getByText('Fixture pointer', { exact: true }).waitFor();
    if (!(await command.locator('#guide-frame').isVisible())) throw new Error('Pointer was not shown on the captured frame');
    const actualSize = await poster.evaluate(video => ({ width: video.videoWidth, height: video.videoHeight }));
    const geometryScript = path.join(path.dirname(exe), 'resources/app.asar.unpacked/dist-electron/window-geometry.ps1');
    const geometry = JSON.parse(execFileSync('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive',
      '-ExecutionPolicy', 'Bypass', '-File', geometryScript, '-Handle', fixtureWindowId], { encoding: 'utf8', timeout: 7000 }));
    console.log('Desktop pointer fixture: ' + JSON.stringify({ actualSize, geometry }));
    const desktopPointer = command.getByRole('button', { name: 'Show on desktop', exact: true });
    await desktopPointer.waitFor({ timeout: 7000 });
    await desktopPointer.click();
    await command.getByText('Approximate pointer shown on the shared app', { exact: true }).waitFor({ timeout: 10000 });
    const marker = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some(w =>
      w.getTitle() === 'Axiom Desktop Pointer' && w.isVisible() && !w.isFocusable()));
    if (!marker) throw new Error('A separate non-focusable native desktop pointer was not shown');
    if (requests.filter(row => row.path === '/api/chat').length !== 6) throw new Error('Unexpected Ask/Watch/Point frame count');
    await poster.evaluate(video => { window.testCaptureTrack = video.srcObject.getVideoTracks()[0]; });
    await command.getByRole('button', { name: 'Stop sharing', exact: true }).click();
    if (await poster.evaluate(video => Boolean(video.srcObject) || window.testCaptureTrack.readyState !== 'ended')) throw new Error('Stop sharing did not end the track');
    await expectOverlayClose(command, () => command.getByRole('button', { name: 'Stop and close PC Command', exact: true }).click());
    console.log('Integrated session verified: selected-window video, Ask, watch sampling/stop, pointer preview, native desktop pointer, and sharing revocation.');
    command = await openOverlay();
    const unauthorized = await command.evaluate(async () => {
      try { const stream = await navigator.mediaDevices.getUserMedia({video:true,audio:false});stream.getTracks().forEach(t=>t.stop());return true; }
      catch { return false; }
    });
    if (unauthorized) throw new Error("Camera accessed without explicit selection");
    await command.getByRole('button', { name: 'Camera Guide', exact: true }).click();
    const beforeCheck = requests.length;
    await command.getByRole('button', { name: 'Check local vision', exact: true }).click();
    await command.getByText('Local vision capability advertised: qwen3.5:2b-q4_K_M (port 11435). Answer quality not tested.', { exact: true }).waitFor();
    if (requests.length !== beforeCheck + 2 || requests.slice(beforeCheck).some(row => row.path !== '/api/show')) throw new Error('Camera readiness check sent a frame');
    if (await command.getByLabel('Live local camera preview').evaluate(video => !!video.srcObject)) throw new Error('Readiness check started camera capture');
    const beforeCamera = requests.length;
    await command.getByRole('button', { name: 'Start camera', exact: true }).click();
    await command.getByText('Camera on · Preview local, nothing sent yet', { exact: true }).waitFor();
    const cameraPoster=command.getByLabel('Live local camera preview');
    await command.waitForFunction(() => document.querySelector('#camera-preview')?.videoWidth > 0);
    if (requests.length !== beforeCamera) throw new Error('Camera sent frames before Ask');
    if (!await cameraPoster.evaluate(video=>video.srcObject.getVideoTracks().length===1 && video.srcObject.getAudioTracks().length===0)) throw new Error('Camera did not isolate video only');
    await command.getByRole('textbox',{name:'Question about the camera'}).fill('Describe this camera frame');
    await command.getByRole('button',{name:'Ask about camera frame',exact:true}).click();
    await command.getByText('Camera on · Answer reflects one requested frame',{exact:true}).waitFor();
    if(requests.length!==beforeCamera+3 || requests.at(-1).body.messages.at(-1).images.length!==1 || !requests.at(-1).body.messages.at(-1).images[0].startsWith('/9j/')) throw new Error('Camera did not send exactly one fresh JPEG to local model');
    await cameraPoster.evaluate(video=>{window.testCameraTrack=video.srcObject.getVideoTracks()[0]});
    await command.getByRole('button',{name:'Stop camera',exact:true}).click();
    if(await cameraPoster.evaluate(video=>!!video.srcObject || window.testCameraTrack.readyState!=='ended')) throw new Error('Camera stop did not end video track');
    await expectOverlayClose(command, () => command.getByRole('button', { name: 'Stop and close PC Command', exact: true }).click());
    console.log('Camera Guide verified with Chromium fake video device and stub local model: denied before consent, no microphone, no premature requests, one JPEG on Ask, track ended on Stop.');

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
    const stale = snapshot.snapshotId;
    try { await act({action:'inspect',windowId:'1'}); } catch {}
    let staleRejected=false;
    try { await act({action:'type',snapshotId:stale,text:'Must not be typed'}); } catch { staleRejected=true; }
    if(!staleRejected)throw new Error('Failed new inspection retained an old input snapshot');
    snapshot=await inspect();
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
    if (installed) {
      // Test the installed application under the isolated CI runner's own user profile;
      // quit it normally, simulate a disconnected monitor, and launch again.
      await app.evaluate(({ app }) => app.quit()).catch(error => {
        if (!/closed|Target|Session/i.test(String(error))) throw error;
      });
      await new Promise((resolve, reject) => {
        if (app.process().exitCode !== null) return resolve();
        const timer = setTimeout(() => reject(new Error('Installed app would not quit')), 15000);
        app.process().once('exit', () => { clearTimeout(timer); resolve(); });
      });
      fs.writeFileSync(path.join(dataDir,'window-state.json'), JSON.stringify({x:90000,y:90000,width:2000,height:1200}));
      app = await electron.launch({ executablePath: exe, timeout: 60000 });
      page = await app.firstWindow();
      await page.getByRole('heading', { name: 'What should we work on?' }).waitFor();
      const reopened = await app.evaluate(({ BrowserWindow, screen, app }) => {
        const main = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().startsWith('app://kernel/'));
        if (!main) return null;
        const b = main.getBounds();
        const areas = screen.getAllDisplays().map(d => d.workArea);
        const visible = main.isVisible() && areas.some(a => b.x >= a.x && b.y >= a.y && b.x+b.width <= a.x+a.width+2 && b.y+b.height <= a.y+a.height+2);
        return { visible, location: app.getPath('exe') };
      });
      if (!reopened?.visible || path.normalize(reopened.location).toLowerCase() !== path.normalize(exe).toLowerCase()) {
        throw new Error('Installed app did not cold-relaunch visibly from the verified installation path: ' + JSON.stringify(reopened));
      }
      if ((await page.evaluate(() => window.kernel.computer.status())).enabled) throw new Error('PC access survived an app restart');
      await page.getByRole('button', { name: 'PC setup', exact: true }).click();
      const reopenedSetup = page.getByRole('dialog', { name: 'Set up your assistant' });
      await reopenedSetup.waitFor();
      if ((await reopenedSetup.getByRole('combobox', { name: 'Model provider' }).inputValue()) !== 'ollama') throw new Error('Installed profile did not retain its model across restart');
      console.log('INSTALLED EXE cold launch, quit, visible off-screen recovery, saved model persistence and PC permission reset verified.');
    }
  } catch (error) {
    fs.mkdirSync('release/smoke', { recursive: true });
    if (command && !command.isClosed()) console.error('Overlay: ' + (await command.locator('body').innerText({ timeout: 2000 }).catch(() => '')).slice(0, 1500));
    if (page) {
      console.error((await page.locator('body').innerText().catch(() => '')).slice(0, 3000));
      await page.screenshot({ path: 'release/smoke/failure.png' }).catch(() => undefined);
    }
    throw error;
  } finally {
    localModel?.close(); localModel?.closeAllConnections(); alternateModel?.close(); alternateModel?.closeAllConnections(); fixture?.kill();
    let timeout;
    try { await Promise.race([app.close(), new Promise(resolve => { timeout = setTimeout(() => { app.process().kill(); resolve(); }, 6000); })]); }
    finally { clearTimeout(timeout); clearTimeout(watchdog); }
  }
})().then(() => process.exit(0), error => { console.error(error); process.exit(1); });
