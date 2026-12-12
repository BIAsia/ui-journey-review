// Viewer interaction coverage in a real headless Chrome, with no packages:
// node:test drives the DevTools protocol over Node's built-in WebSocket.
// Run from the repository root: node --test skills/ui-journey-review/scripts/test_journey.mjs
// Requires Node 22+ and Chrome or Chromium (set CHROME_PATH if it is not found).
// Without a browser the suite is skipped locally and fails under CI.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, cpSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const scripts = fileURLToPath(new URL('.', import.meta.url));
const example = join(scripts, '../assets/examples/viewer-walkthrough');
const chromePath = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  ...['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'].map(name =>
    spawnSync('which', [name], {encoding:'utf8'}).stdout?.trim()),
].find(path => path && existsSync(path));
if (!chromePath && process.env.CI) throw new Error('Chrome is required for the viewer tests in CI; set CHROME_PATH');
const skip = chromePath ? false : 'Chrome or Chromium not found; set CHROME_PATH to run viewer tests';

// Instrumentation installed before journey.js runs. The one-second guard for a
// dropped Back is the only timer of that length, so counting its runs proves
// whether popstate, not the guard, released the canvas.
const INSTRUMENT = `
  window.__fallbacks = 0; window.__backs = 0; window.__listeners = 0;
  const schedule = window.setTimeout.bind(window);
  window.setTimeout = (callback, delay, ...rest) =>
    schedule(delay >= 1000 ? () => { window.__fallbacks++; callback(...rest); } : callback, delay, ...rest);
  const back = History.prototype.back;
  History.prototype.back = function () { window.__backs++; if (!window.__dropBack) back.call(this); };
  const add = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (...args) { window.__listeners++; return add.apply(this, args); };
`;

let work, server, origin, chrome, cdp;

class Connection {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.next = 0;
    this.pending = new Map();
    this.ready = new Promise((resolve, reject) => { this.ws.onopen = resolve; this.ws.onerror = reject; });
    this.ws.onmessage = ({data}) => {
      const message = JSON.parse(data);
      const waiter = this.pending.get(message.id);
      if (!waiter) return;
      this.pending.delete(message.id);
      if (message.error) waiter.reject(new Error(message.error.message)); else waiter.resolve(message.result);
    };
  }
  send(method, params = {}, sessionId) {
    const id = ++this.next;
    this.ws.send(JSON.stringify({id, method, params, sessionId}));
    return new Promise((resolve, reject) => this.pending.set(id, {resolve, reject}));
  }
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function openPage(path = '/', {width = 900, height = 700, reducedMotion = false} = {}) {
  const {targetId} = await cdp.send('Target.createTarget', {url:'about:blank'});
  const {sessionId} = await cdp.send('Target.attachToTarget', {targetId, flatten:true});
  const send = (method, params) => cdp.send(method, params, sessionId);
  const evaluate = async expression => {
    const {result, exceptionDetails} = await send('Runtime.evaluate', {expression, awaitPromise:true, returnByValue:true});
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
    return result.value;
  };
  const waitFor = async (expression, message = expression, timeout = 3000) => {
    const end = Date.now() + timeout;
    while (!(await evaluate(expression))) {
      if (Date.now() > end) throw new Error(`Timed out waiting for ${message}`);
      await sleep(20);
    }
  };
  const center = async selector => evaluate(`(() => {
    const rect = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
    return [rect.left + rect.width / 2, rect.top + rect.height / 2];
  })()`);
  const mouse = (type, [x, y], {button = 'left', buttons = type === 'mouseReleased' ? 0 : 1, ...rest} = {}) =>
    send('Input.dispatchMouseEvent', {type, x, y, button, buttons, clickCount:type === 'mouseMoved' ? 0 : 1, ...rest});
  const camera = () => evaluate(`(() => {
    const m = new DOMMatrixReadOnly(getComputedStyle(document.querySelector('.journey-canvas')).transform);
    return {x: m.e, y: m.f, scale: m.a};
  })()`);
  const waitForSettle = async (timeout = 1800) => {
    const end = Date.now() + timeout;
    let prev = await camera();
    let stable = 0;
    while (Date.now() < end) {
      await sleep(25);
      const cur = await camera();
      if (Math.abs(cur.x - prev.x) < 0.05 && Math.abs(cur.y - prev.y) < 0.05 && Math.abs(cur.scale - prev.scale) < 0.0005) {
        if (++stable >= 2) return cur;
      } else stable = 0;
      prev = cur;
    }
    return prev;
  };
  const wheelPan = (point, deltaX, deltaY, modifiers = 0) =>
    mouse('mouseWheel', point, {button:'none', buttons:0, deltaX, deltaY, modifiers});
  const bringIntoView = async selector => {
    const delta = await evaluate(`(() => {
      const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
      const v = document.querySelector('.journey-viewport').getBoundingClientRect();
      return [Math.round((r.left + r.width / 2) - (v.left + v.width / 2)), Math.round((r.top + r.height / 2) - (v.top + v.height / 2))];
    })()`);
    const vpCenter = await center('.journey-viewport');
    if (Math.abs(delta[0]) > 2 || Math.abs(delta[1]) > 2) await wheelPan(vpCenter, delta[0], delta[1]);
  };
  const page = {
    send, evaluate, waitFor, center, mouse, camera, waitForSettle, wheelPan, bringIntoView,
    // A precise mouse drag: press, cross the 4px threshold, move to target, release.
    async drag(from, [dx, dy], options = {}) {
      const to = [from[0] + dx, from[1] + dy];
      await mouse('mousePressed', from, options);
      await mouse('mouseMoved', [from[0] + Math.sign(dx) * 6, from[1] + Math.sign(dy) * 6], options);
      await mouse('mouseMoved', to, options);
      await mouse('mouseReleased', to, {button:options.button || 'left', buttons:0});
    },
    // A realistic timed flick gesture that builds release velocity.
    async flick(from, [dx, dy], steps = 5, stepMs = 14) {
      await mouse('mousePressed', from);
      for (let i = 1; i <= steps; i++) {
        await sleep(stepMs);
        await mouse('mouseMoved', [from[0] + (dx * i) / steps, from[1] + (dy * i) / steps]);
      }
      await mouse('mouseReleased', [from[0] + dx, from[1] + dy], {buttons:0});
    },
    async click(point) { await mouse('mousePressed', point); await mouse('mouseReleased', point, {buttons:0}); },
    async key(key, code = key, keyCode = 0, {modifiers = 0} = {}) {
      const text = key === 'Enter' ? '\r' : undefined;
      for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', {type, key, code, windowsVirtualKeyCode:keyCode, modifiers, ...(type === 'keyDown' && text ? {text} : {})});
    },
    pinch: (point, deltaY = -100) => mouse('mouseWheel', point, {button:'none', buttons:0, deltaX:0, deltaY, modifiers:2}),
    search: () => evaluate('location.search'),
    dialogOpen: () => evaluate(`document.querySelector('dialog').open`),
    zoom: () => evaluate(`document.querySelector('.zoom-value').textContent`),
    async load(url) {
      await send('Page.navigate', {url:origin + url});
      await waitFor(`document.readyState === 'complete' && !!document.querySelector('.screen-button img') && [...document.images].every(image => image.complete)`, 'the journey to load');
    },
    close: () => cdp.send('Target.closeTarget', {targetId}),
  };
  await send('Page.enable');
  // The viewer's only remote requests are web fonts; keep the suite offline and deterministic.
  await send('Network.enable');
  const fonts = ['fonts.googleapis.com', 'fonts.gstatic.com'];
  await send('Network.setBlockedURLs', {urlPatterns:fonts.map(host => ({urlPattern:`*://${host}/*`, block:true}))})
    .catch(() => send('Network.setBlockedURLs', {urls:fonts.map(host => `*://${host}/*`)}));
  await send('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor:1, mobile:false});
  if (reducedMotion) {
    await send('Emulation.setEmulatedMedia', {features:[{name:'prefers-reduced-motion', value:'reduce'}]});
  }
  await send('Page.addScriptToEvaluateOnNewDocument', {source:INSTRUMENT});
  await page.load(path);
  return page;
}

// Each test gets a fresh tab at a canvas large enough to explore at 100%.
async function withPage(path, options, run) {
  if (typeof options === 'function') [options, run] = [{}, options];
  const page = await openPage(path, options);
  try { await run(page); } finally { await page.close(); }
}
async function atFullSize(page) {
  await page.evaluate(`document.querySelector('.journey-viewport').focus()`);
  await page.key('1', 'Digit1', 49);
  await page.waitForSettle();
  assert.equal(await page.zoom(), '100%');
}

before(async () => {
  if (skip) return;
  work = mkdtempSync(join(tmpdir(), 'journey-viewer-'));
  const source = join(work, 'source');
  cpSync(example, source, {recursive:true});
  const journey = JSON.parse(readFileSync(join(source, 'journey.json'), 'utf8'));
  journey.graph.width = 1600; journey.graph.height = 1400;
  // A note with every part: prose, a labelled command, and each kind of link.
  journey.graph.nodes.push({id:'explain', kind:'note', title:'How it works', x:60, y:620, width:420,
    body:['Notes explain the flow.'], code:[{label:'Terminal', text:'python3 build.py journey.json'}],
    links:[{label:'Locate', href:'?node=zoomed'}, {label:'Detail', href:'?detail=overview'}, {label:'Source', href:'https://example.com/repo'}]});
  // One capture declared mobile, to cover both card shapes.
  journey.screens.zoom.platform = 'mobile';
  writeFileSync(join(source, 'journey.json'), JSON.stringify(journey));
  const site = join(work, 'site');
  const built = spawnSync('python3', [join(scripts, 'build.py'), join(source, 'journey.json'), '--output', site], {encoding:'utf8'});
  assert.equal(built.status, 0, built.stderr);
  const types = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.png':'image/png', '.json':'application/json'};
  server = createServer((request, response) => {
    const path = normalize(decodeURIComponent(new URL(request.url, 'http://localhost').pathname)).replace(/^(\.\.[/\\])+/, '');
    const file = join(site, path.endsWith('/') ? `${path}index.html` : path);
    if (!file.startsWith(site) || !existsSync(file)) { response.writeHead(404).end(); return; }
    response.writeHead(200, {'content-type':types[extname(file)] || 'application/octet-stream'}).end(readFileSync(file));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  chrome = spawn(chromePath, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${join(work, 'profile')}`,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu', ...(process.env.CI ? ['--no-sandbox'] : []), 'about:blank'],
  {stdio:['ignore', 'ignore', 'pipe']});
  const endpoint = await new Promise((resolve, reject) => {
    let log = '';
    const timer = setTimeout(() => reject(new Error(`Chrome did not start:\n${log}`)), 15000);
    chrome.stderr.on('data', chunk => {
      log += chunk;
      const match = log.match(/DevTools listening on (ws:\/\/\S+)/);
      if (match) { clearTimeout(timer); resolve(match[1]); }
    });
    chrome.on('exit', code => reject(new Error(`Chrome exited (${code}):\n${log}`)));
  });
  cdp = new Connection(endpoint);
  await cdp.ready;
});

after(async () => {
  cdp?.ws.close();
  if (chrome && chrome.exitCode === null) {
    const exited = new Promise(resolve => chrome.once('exit', resolve));
    chrome.kill();
    await exited;
  }
  server?.close();
  // Chrome's helper processes can still be writing the profile as it exits.
  try { if (work) rmSync(work, {recursive:true, force:true, maxRetries:10, retryDelay:200}); }
  catch (error) { console.warn(`Could not remove ${work}: ${error.message}`); }
});

describe('journey viewer interactions', {skip}, () => {
  test('uses a zero-scrollbar GPU matrix camera and pans freely even when fitted', () => withPage('/', async page => {
    const arch = await page.evaluate(`(() => {
      const vp = document.querySelector('.journey-viewport');
      const canvas = document.querySelector('.journey-canvas');
      return {
        overflow: getComputedStyle(vp).overflow,
        touchAction: getComputedStyle(vp).touchAction,
        hasStage: !!document.querySelector('.journey-stage'),
        transform: canvas.style.transform,
      };
    })()`);
    assert.equal(arch.overflow, 'hidden');
    assert.equal(arch.touchAction, 'none');
    assert.equal(arch.hasStage, false);
    assert.match(arch.transform, /^matrix\(/);
    // Fit to screen, then drag freely in any direction.
    await page.click(await page.center('.fit-control'));
    await page.waitForSettle();
    const before = await page.camera();
    await page.drag(await page.center('#node-overview img'), [110, 75]);
    const after = await page.camera();
    assert.ok(Math.abs((after.x - before.x) - 110) <= 1, `dx: ${after.x - before.x}`);
    assert.ok(Math.abs((after.y - before.y) - 75) <= 1, `dy: ${after.y - before.y}`);
  }));

  test('pans from a screenshot without enlarging it, then a fresh click enlarges', () => withPage('/', async page => {
    const before = await page.camera();
    assert.equal(await page.evaluate(`document.querySelector('#node-overview img').getAttribute('draggable')`), 'false');
    await page.drag(await page.center('#node-overview img'), [-60, -80]);
    const after = await page.camera();
    assert.ok(Math.abs((after.x - before.x) - (-60)) <= 1);
    assert.ok(Math.abs((after.y - before.y) - (-80)) <= 1);
    assert.equal(await page.dialogOpen(), false);
    // Movement below the threshold is still a click.
    const point = await page.center('#node-overview img');
    await page.mouse('mousePressed', point);
    await page.mouse('mouseMoved', [point[0] + 2, point[1] + 1]);
    await page.mouse('mouseReleased', [point[0] + 2, point[1] + 1], {buttons:0});
    assert.equal(await page.dialogOpen(), true);
  }));

  test('glides with inertial deceleration on a flick and catches mid-flight on press', () => withPage('/', async page => {
    const start = await page.camera();
    await page.flick(await page.center('#node-overview img'), [-120, -60], 5, 14);
    const rightAfterRelease = await page.camera();
    const settled = await page.waitForSettle();
    assert.ok(rightAfterRelease.x < start.x - 100, 'moved during drag');
    assert.ok(settled.x < rightAfterRelease.x - 40, `glided with inertia (${rightAfterRelease.x} -> ${settled.x})`);
    assert.ok(settled.y < rightAfterRelease.y - 20, `glided vertically (${rightAfterRelease.y} -> ${settled.y})`);
    // Catch mid-flight: a pointerdown during inertia halts motion immediately.
    await page.flick([450, 350], [160, 0], 5, 14);
    await sleep(25);
    const beforeCatch = await page.camera();
    await page.mouse('mousePressed', [450, 350]);
    const atCatch = await page.camera();
    await page.mouse('mouseReleased', [450, 350], {buttons:0});
    await sleep(150);
    const afterWait = await page.camera();
    assert.ok(atCatch.x >= beforeCatch.x - 1, 'glide was moving forward before catch');
    assert.ok(Math.abs(afterWait.x - atCatch.x) <= 1, `caught glide dead still (${atCatch.x} -> ${afterWait.x})`);
    assert.equal(await page.dialogOpen(), false, 'catching a glide never opens a screenshot');
  }));

  test('applies rubber-band resistance past soft bounds and springs back on release', () => withPage('/', async page => {
    const from = [200, 300];
    await page.mouse('mousePressed', from);
    await page.mouse('mouseMoved', [210, 300]);
    await page.mouse('mouseMoved', [1800, 300]);
    const stretched = await page.camera();
    assert.ok(stretched.x > 675, `stretched past soft bound (${stretched.x})`);
    assert.ok(stretched.x < 1200, `rubber-band damped raw pull (${stretched.x})`);
    await page.mouse('mouseReleased', [1800, 300], {buttons:0});
    const settled = await page.waitForSettle();
    assert.ok(settled.x < stretched.x - 50, `sprang back from ${stretched.x} to ${settled.x}`);
    assert.ok(Math.abs(settled.x - 675) <= 2, `settled neatly at soft edge (${settled.x})`);
  }));

  test('supports two-finger touch pinch-zoom + pan and 2-to-1 finger handoff', () => withPage('/', async page => {
    const before = await page.camera();
    await page.evaluate(`(() => {
      const vp = document.querySelector('.journey-viewport');
      const fire = (type, id, x, y) => vp.dispatchEvent(new PointerEvent(type, {
        bubbles:true, cancelable:true, pointerId:id, pointerType:'touch', clientX:x, clientY:y, isPrimary:id === 1, buttons:type === 'pointerup' ? 0 : 1,
      }));
      fire('pointerdown', 1, 350, 350);
      fire('pointerdown', 2, 550, 350);
      fire('pointermove', 1, 250, 380);
      fire('pointermove', 2, 650, 380);
    })()`);
    const duringPinch = await page.camera();
    assert.ok(Math.abs(duringPinch.scale - before.scale * 2) < 0.05, `pinch doubled scale (${before.scale} -> ${duringPinch.scale})`);
    await page.evaluate(`(() => {
      const vp = document.querySelector('.journey-viewport');
      const fire = (type, id, x, y) => vp.dispatchEvent(new PointerEvent(type, {
        bubbles:true, cancelable:true, pointerId:id, pointerType:'touch', clientX:x, clientY:y, buttons:type === 'pointerup' ? 0 : 1,
      }));
      window.dispatchEvent(new PointerEvent('pointerup', {bubbles:true, pointerId:2, pointerType:'touch', clientX:650, clientY:380, buttons:0}));
      fire('pointermove', 1, 310, 420);
      window.dispatchEvent(new PointerEvent('pointerup', {bubbles:true, pointerId:1, pointerType:'touch', clientX:310, clientY:420, buttons:0}));
    })()`);
    const afterHandoff = await page.camera();
    assert.ok(Math.abs(afterHandoff.scale - duringPinch.scale) < 0.01);
    assert.ok(Math.abs((afterHandoff.x - duringPinch.x) - 60) <= 2);
    assert.ok(Math.abs((afterHandoff.y - duringPinch.y) - 40) <= 2);
  }));

  test('pans in 2D with wheel/trackpad and locks focal point during cursor zoom', () => withPage('/', async page => {
    const before = await page.camera();
    await page.wheelPan([450, 350], 70, 50);
    const panned = await page.camera();
    assert.ok(Math.abs((panned.x - before.x) - (-70)) <= 1);
    assert.ok(Math.abs((panned.y - before.y) - (-50)) <= 1);
    await page.wheelPan([450, 350], 0, 80, 8);
    const shiftPanned = await page.camera();
    assert.ok(Math.abs((shiftPanned.x - panned.x) - (-80)) <= 1);
    assert.ok(Math.abs(shiftPanned.y - panned.y) <= 1);
    const cursor = [600, 320];
    const vpRect = await page.evaluate(`(() => { const r = document.querySelector('.journey-viewport').getBoundingClientRect(); return [r.left, r.top]; })()`);
    const worldBefore = [(cursor[0] - vpRect[0] - shiftPanned.x) / shiftPanned.scale, (cursor[1] - vpRect[1] - shiftPanned.y) / shiftPanned.scale];
    await page.pinch(cursor, -120);
    const zoomed = await page.waitForSettle();
    assert.ok(zoomed.scale > shiftPanned.scale + 0.15);
    const screenAfter = [worldBefore[0] * zoomed.scale + zoomed.x + vpRect[0], worldBefore[1] * zoomed.scale + zoomed.y + vpRect[1]];
    assert.ok(Math.abs(screenAfter[0] - cursor[0]) < 1.5);
    assert.ok(Math.abs(screenAfter[1] - cursor[1]) < 1.5);
  }));

  test('supports middle-mouse and Space+drag panning even over notes and controls', () => withPage('/', async page => {
    await page.bringIntoView('#node-explain');
    const noteBody = await page.center('#node-explain .note-body');
    const before = await page.camera();
    await page.drag(noteBody, [-70, -40], {button:'middle', buttons:4});
    const afterMid = await page.camera();
    assert.ok(Math.abs((afterMid.x - before.x) - (-70)) <= 2);
    const noteBody2 = await page.center('#node-explain .note-body');
    await page.send('Input.dispatchKeyEvent', {type:'keyDown', key:' ', code:'Space', windowsVirtualKeyCode:32});
    await page.drag(noteBody2, [50, 30]);
    await page.send('Input.dispatchKeyEvent', {type:'keyUp', key:' ', code:'Space', windowsVirtualKeyCode:32});
    const afterSpace = await page.camera();
    assert.ok(Math.abs((afterSpace.x - afterMid.x) - 50) <= 2);
  }));

  test('supports keyboard spatial navigation and respects prefers-reduced-motion', () => withPage('/', {reducedMotion:true}, async page => {
    await page.evaluate(`document.querySelector('.journey-viewport').focus()`);
    const at100 = await page.camera();
    assert.equal(await page.zoom(), '100%');
    await page.key('ArrowRight', 'ArrowRight', 39);
    const panned = await page.camera();
    assert.ok(panned.x < at100.x - 100);
    await page.key('+', 'Equal', 187);
    assert.ok((await page.camera()).scale > 1.2);
    await page.key('0', 'Digit0', 48);
    assert.ok((await page.camera()).scale < 0.6);
    await page.key('1', 'Digit1', 49);
    assert.equal(await page.zoom(), '100%');
  }));

  test('keeps keyboard activation after a pan', () => withPage('/', async page => {
    await page.drag(await page.center('#node-overview img'), [-40, -40]);
    await page.evaluate(`document.querySelector('#node-overview .screen-button').focus()`);
    await page.key('Enter', 'Enter', 13);
    assert.equal(await page.dialogOpen(), true);
  }));

  test('fits a deep-linked screen to a narrow window instead of forcing 100%', () => withPage('/?node=zoomed', {width:390, height:700}, async page => {
    const [width, height] = await page.evaluate(`(() => {
      const rect = document.querySelector('#node-zoomed').getBoundingClientRect();
      return [rect.width, rect.height];
    })()`);
    const available = await page.evaluate(`[document.querySelector('.journey-viewport').clientWidth, document.querySelector('.journey-viewport').clientHeight]`);
    assert.ok(width <= available[0] - 48 + 0.5, `${width} fits ${available[0]}`);
    assert.ok(height <= available[1] - 48 + 0.5, `${height} fits ${available[1]}`);
  }));

  test('returns from the detail through every path to a live canvas', () => withPage('/', async page => {
    const closers = {
      escape: () => page.key('Escape', 'Escape', 27),
      backdrop: () => page.click([5, 5]),
      back: () => page.evaluate('history.back()'),
    };
    const historyLength = await page.evaluate('history.length');
    let listeners;
    for (let round = 0; round < 2; round++) for (const [name, leave] of Object.entries(closers)) {
      await page.bringIntoView('#node-overview');
      await page.drag([450, 350], [-25, -20]);
      const covered = await page.camera();
      await page.click(await page.center('#node-overview img'));
      assert.equal(await page.dialogOpen(), true, name);
      assert.equal(await page.search(), '?detail=overview', name);
      await leave();
      await page.waitFor(`!document.querySelector('dialog').open && location.search === ''`, `${name} to leave the detail`);
      await sleep(50);
      const restored = await page.camera();
      assert.ok(Math.abs(restored.x - covered.x) <= 1 && Math.abs(restored.y - covered.y) <= 1, `${name}: restored camera`);
      assert.equal(await page.evaluate(`document.activeElement === document.querySelector('#node-overview .screen-button')`), true, name);
      await page.drag(await page.center('#node-overview img'), [-20, -40]);
      const afterDrag = await page.camera();
      assert.ok(Math.abs((afterDrag.x - restored.x) - (-20)) <= 1 && Math.abs((afterDrag.y - restored.y) - (-40)) <= 1, `${name}: drag after return`);
      assert.equal(await page.evaluate(`document.querySelector('.journey-viewport').classList.contains('is-panning')`), false, name);
      const before = await page.zoom();
      await page.pinch(await page.center('#node-overview img'));
      await page.waitForSettle();
      assert.notEqual(await page.zoom(), before, `${name}: zoom after return`);
      await atFullSize(page);
      if (round === 0 && name === 'escape') listeners = await page.evaluate('window.__listeners');
    }
    assert.equal(await page.evaluate('window.__listeners'), listeners, 'repeated cycles add no listeners');
    assert.ok(await page.evaluate('history.length') <= historyLength + 1);
    await sleep(1100);
    assert.equal(await page.evaluate('window.__fallbacks'), 0);
  }));

  test('never pans on hover after a press released elsewhere', () => withPage('/', async page => {
    const before = await page.camera();
    const image = await page.center('#node-overview img');
    await page.mouse('mousePressed', image);
    await page.mouse('mouseReleased', await page.center('.zoom-controls'), {buttons:0});
    await page.mouse('mouseMoved', [image[0], image[1] - 150], {button:'none', buttons:0});
    assert.deepEqual(await page.camera(), before);
    await page.mouse('mousePressed', image);
    await page.mouse('mouseMoved', [image[0], image[1] - 150], {button:'none', buttons:0});
    await page.mouse('mouseMoved', [image[0], image[1] - 250], {button:'none', buttons:0});
    assert.deepEqual(await page.camera(), before);
    assert.equal(await page.evaluate(`document.querySelector('.journey-viewport').classList.contains('is-panning')`), false);
  }));

  test('keeps pinch zoom on the canvas, and magnifies + pans the screenshot while the detail is open', () => withPage('/', async page => {
    const before = await page.zoom();
    await page.pinch(await page.center('.journey-header h1'));
    await page.waitForSettle();
    const zoomed = await page.zoom();
    assert.notEqual(zoomed, before);
    await page.bringIntoView('#node-overview');
    await page.click(await page.center('#node-overview img'));
    const full = '.dialog-image img';
    const width = await page.evaluate(`document.querySelector('${full}').getBoundingClientRect().width`);
    await page.pinch(await page.center(full));
    assert.equal(await page.zoom(), zoomed);
    assert.ok(await page.evaluate(`document.querySelector('${full}').getBoundingClientRect().width`) > width);
    assert.equal(await page.evaluate('visualViewport.scale'), 1);
    const scrollBefore = await page.evaluate(`(() => { const f = document.querySelector('.dialog-image'); return [f.scrollLeft, f.scrollTop]; })()`);
    await page.drag(await page.center(full), [-60, -40]);
    const scrollAfter = await page.evaluate(`(() => { const f = document.querySelector('.dialog-image'); return [f.scrollLeft, f.scrollTop]; })()`);
    assert.ok(scrollAfter[0] > scrollBefore[0] || scrollAfter[1] > scrollBefore[1], 'detail drag panned zoomed screenshot');
    await page.click([5, 5]);
    assert.equal(await page.evaluate(`document.querySelector('${full}').getAttribute('style')`), null);
  }));

  test('opens a deep-linked detail and closes it in place', () => withPage('/?detail=start', async page => {
    assert.equal(await page.dialogOpen(), true, 'aliases resolve to their screen');
    const historyLength = await page.evaluate('history.length');
    await page.key('Escape', 'Escape', 27);
    await page.waitFor(`location.search === ''`);
    assert.equal(await page.evaluate('history.length'), historyLength);
    assert.equal(await page.evaluate('window.__backs'), 0);
  }));

  test('opens the screenshot clicked right after a close', () => withPage('/', async page => {
    await page.evaluate(`(() => {
      const button = document.querySelector('#node-overview .screen-button');
      button.click();
      document.querySelector('dialog').click();
      button.click();
    })()`);
    await page.waitFor(`document.querySelector('dialog').open && location.search === '?detail=overview'`, 'the reopened detail');
    await sleep(100);
    assert.equal(await page.search(), '?detail=overview', 'a late close event leaves the reopened detail alone');
    assert.equal(await page.dialogOpen(), true);
    assert.equal(await page.evaluate(`document.querySelector('#screen-dialog-title').textContent`), 'Open the journey');
    await page.evaluate(`document.querySelector('dialog').close(); document.querySelector('#node-zoomed .screen-button').click()`);
    await page.waitFor(`document.querySelector('dialog').open && location.search === '?detail=zoomed'`, 'the next detail');
    await sleep(100);
    assert.equal(await page.search(), '?detail=zoomed');
    assert.equal(await page.dialogOpen(), true);
    assert.equal(await page.evaluate(`document.querySelector('#screen-dialog-title').textContent`), 'Inspect the flow');
    await page.evaluate('history.back()');
    await page.waitFor(`!document.querySelector('dialog').open && location.search === ''`);
    await sleep(1100);
    assert.equal(await page.evaluate('window.__fallbacks'), 0);
  }));

  test('keeps the detail open when the second click of a double-click lands on the backdrop', () => withPage('/', async page => {
    await page.evaluate(`document.querySelector('#node-overview .screen-button').click()`);
    await page.evaluate(`document.querySelector('dialog').dispatchEvent(new MouseEvent('click', {bubbles:true, detail:2, clientX:-10, clientY:-10}))`);
    assert.equal(await page.dialogOpen(), true);
  }));

  test('lets a branch action inside the detail own the view and focus', () => withPage('/', async page => {
    await page.bringIntoView('#node-zoomed');
    await page.click(await page.center('#node-zoomed img'));
    await page.click(await page.center('.dialog-actions button'));
    await page.waitFor(`!document.querySelector('dialog').open && location.search === ''`);
    await page.waitForSettle();
    assert.equal(await page.evaluate('document.activeElement.id'), 'node-fit-result');
    await sleep(1100);
    assert.equal(await page.evaluate('window.__fallbacks'), 0);
  }));

  test('closes a detail restored by a reload in place instead of leaving the page', () => withPage('/', async page => {
    await page.click(await page.center('#node-overview img'));
    await page.send('Page.reload');
    await page.waitFor(`document.readyState === 'complete' && document.querySelector('dialog')?.open`, 'the restored detail');
    await page.evaluate('window.__sameDocument = true');
    await page.click([5, 5]);
    await page.waitFor(`location.search === ''`);
    await sleep(100);
    assert.equal(await page.evaluate('window.__sameDocument === true && window.__backs === 0'), true);
  }));

  test('drops a detail id that names no screenshot', () => withPage('/?node=zoomed&detail=missing', async page => {
    assert.equal(await page.dialogOpen(), false);
    assert.equal(await page.search(), '?node=zoomed');
  }));

  test('reopens after a dropped Back traversal instead of blocking the canvas', () => withPage('/', async page => {
    await page.evaluate(`(() => {
      const button = document.querySelector('#node-overview .screen-button');
      button.click();
      window.__dropBack = true;
      document.querySelector('dialog').click();
      button.click();
    })()`);
    assert.equal(await page.dialogOpen(), false);
    await page.waitFor(`document.querySelector('dialog').open`, 'the guard to reopen', 2500);
    assert.equal(await page.evaluate('window.__fallbacks'), 1);
  }));

  test('drives the floating controls, the theme switch and a branch chip', () => withPage('/', async page => {
    // The font stylesheet stays blocked, so the suite never depends on the network.
    assert.equal(await page.evaluate(`!!document.querySelector('link[href^="https://fonts.googleapis.com/"]') && [...document.fonts].some(face => face.family.includes('Mona Sans'))`), false);
    // The canvas opens at 100% from its top-left corner rather than fitted.
    assert.equal(await page.zoom(), '100%');
    const initial = await page.camera();
    assert.deepEqual([Math.round(initial.x), Math.round(initial.y)], [0, 0]);
    await page.click(await page.center('.zoom-step[aria-label="Zoom in"]'));
    await page.waitForSettle();
    assert.equal(await page.zoom(), '125%');
    await page.click(await page.center('.zoom-step[aria-label="Zoom out"]'));
    await page.waitForSettle();
    assert.equal(await page.zoom(), '100%');
    // Fit shows the whole 1600×1400 canvas, then follows the window until the reader zooms.
    await page.click(await page.center('.fit-control'));
    await page.waitForSettle();
    const fitted = await page.zoom();
    assert.ok(parseInt(fitted) < 60, fitted);
    await page.send('Emulation.setDeviceMetricsOverride', {width:1200, height:900, deviceScaleFactor:1, mobile:false});
    await page.waitFor(`document.querySelector('.zoom-value').textContent !== '${fitted}'`, 'the fitted canvas to follow the window');
    await page.click(await page.center('.zoom-step[aria-label="Zoom in"]'));
    await page.waitForSettle();
    const zoomed = await page.zoom();
    await page.send('Emulation.setDeviceMetricsOverride', {width:900, height:700, deviceScaleFactor:1, mobile:false});
    await sleep(200);
    assert.equal(await page.zoom(), zoomed);
    const pressed = () => page.evaluate(`[document.documentElement.dataset.theme, ...[...document.querySelectorAll('.theme-option')].map(button => button.getAttribute('aria-pressed'))].join(' ')`);
    assert.equal(await pressed(), 'light true false');
    await page.click(await page.center('.journey-header .theme-option:last-child'));
    await page.waitFor(`document.documentElement.dataset.theme === 'dark'`, 'dark theme transition');
    assert.equal(await pressed(), 'dark false true');
    const chip = '#node-zoomed .branch-trigger';
    await page.bringIntoView(chip);
    await page.click(await page.center(chip));
    assert.equal(await page.evaluate(`document.querySelector('${chip}').getAttribute('aria-expanded')`), 'true');
    await page.evaluate(`localStorage.removeItem('journey-theme')`);
  }));

  test('steps through every screen from the detail within one history entry', () => withPage('/', async page => {
    await page.click(await page.center('#node-overview img'));
    const length = await page.evaluate('history.length');
    const state = () => page.evaluate(`[location.search, document.querySelector('.outline-item[aria-current]').textContent, ...document.querySelectorAll('.detail-step')].map(item => typeof item === 'string' ? item : String(item.disabled)).join(' | ')`);
    assert.equal(await page.evaluate(`[...document.querySelectorAll('.outline-item')].map(item => item.textContent).join(', ')`), 'Open the journey, Inspect the flow, Return to the overview');
    assert.equal(await state(), '?detail=overview | Open the journey | true | false');
    await page.evaluate(`document.head.append(Object.assign(document.createElement('style'), {textContent:'.dialog-actions .branch-trigger { padding-block:14px; line-height:2; }'}))`);
    const nextAt = await page.center('.detail-step:last-child');
    await page.click(nextAt);
    assert.equal(await state(), '?detail=zoomed | Inspect the flow | false | false');
    assert.deepEqual(await page.center('.detail-step:last-child'), nextAt);
    await page.evaluate(`document.querySelector('.detail-step:last-child').focus()`);
    await page.key('Enter', 'Enter', 13);
    assert.equal(await state(), '?detail=fit-result | Return to the overview | false | true');
    assert.equal(await page.evaluate(`document.activeElement === document.querySelector('.detail-step')`), true);
    assert.equal(await page.evaluate(`!!document.querySelector('#node-fit-result')`), true);
    assert.equal(await page.evaluate('history.length'), length);
    await page.key('Escape', 'Escape', 27);
    await page.waitFor(`!document.querySelector('dialog').open && location.search === ''`, 'Escape to close the detail');
    assert.equal(await page.evaluate(`document.activeElement === document.querySelector('#node-overview .screen-button')`), true);
  }));

  test('copies a note command, or selects it when the clipboard refuses', () => withPage('/', async page => {
    const copy = '#node-explain .note-copy';
    await page.bringIntoView('#node-explain');
    await page.evaluate(`navigator.clipboard.writeText = text => { window.__copied = text; return Promise.resolve(); }`);
    await page.click(await page.center(copy));
    await page.waitFor(`document.querySelector('${copy}').textContent === 'Copied'`);
    assert.equal(await page.evaluate('window.__copied'), 'python3 build.py journey.json');
    assert.equal(await page.evaluate(`document.querySelector('${copy}').getAttribute('aria-label')`), 'Copy Terminal');
    await page.evaluate(`navigator.clipboard.writeText = () => Promise.reject(new Error('denied'))`);
    await page.click(await page.center(copy));
    await page.waitFor(`document.querySelector('${copy}').textContent === 'Selected'`);
    assert.equal(await page.evaluate('getSelection().toString()'), 'python3 build.py journey.json');
    assert.equal(await page.dialogOpen(), false);
  }));

  test('follows note links in place through the URL owners', () => withPage('/', async page => {
    await page.evaluate('window.__sameDocument = true');
    const historyLength = await page.evaluate('history.length');
    const link = label => `[...document.querySelectorAll('#node-explain .note-link')].find(a => a.textContent === '${label}')`;
    const clickLink = async label => {
      await page.bringIntoView('#node-explain');
      await page.click(await page.evaluate(`(() => { const r = ${link(label)}.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`));
    };
    const inView = id => page.evaluate(`(() => { const r = document.querySelector('#node-${id}').getBoundingClientRect(), v = document.querySelector('.journey-viewport').getBoundingClientRect(); return r.left >= v.left - 1 && r.right <= v.right + 1 && r.top >= v.top - 1 && r.bottom <= v.bottom + 1; })()`);
    assert.deepEqual(await page.evaluate(`[${link('Source')}.target, ${link('Source')}.rel]`), ['_blank', 'noopener noreferrer']);
    await page.bringIntoView('#node-explain');
    const before = await page.camera();
    const readingZoom = await page.zoom();
    await clickLink('Locate');
    await page.waitFor(`location.search === '?node=zoomed'`);
    await page.waitForSettle();
    assert.equal(await inView('zoomed'), true, 'the linked node is in view');
    assert.equal(await page.evaluate(`document.activeElement.id`), 'node-zoomed', 'focus moves to the located node');
    await page.evaluate('history.back()');
    await page.waitFor(`location.search === ''`);
    const backCam = await page.waitForSettle();
    assert.ok(Math.abs(backCam.x - before.x) <= 1 && Math.abs(backCam.y - before.y) <= 1, 'Back returns to the reading position');
    assert.equal(await page.zoom(), readingZoom);
    // Following the link already in the URL relocates without another entry.
    await clickLink('Locate');
    await page.waitFor(`location.search === '?node=zoomed'`);
    await page.waitForSettle();
    const length = await page.evaluate('history.length');
    await page.wheelPan([450, 350], -300, -200);
    await clickLink('Locate');
    await page.waitForSettle();
    assert.equal(await inView('zoomed'), true, 'the same link locates again');
    assert.equal(await page.evaluate('history.length'), length);
    await page.evaluate('history.back()');
    await page.waitFor(`location.search === ''`);
    await page.waitForSettle();
    // A ?detail= link opens the screenshot and gives focus back to the link.
    await clickLink('Detail');
    await page.waitFor(`document.querySelector('dialog').open && location.search === '?detail=overview'`);
    await page.key('Escape', 'Escape', 27);
    await page.waitFor(`!document.querySelector('dialog').open && location.search === ''`);
    await sleep(50);
    assert.equal(await page.evaluate(`document.activeElement === ${link('Detail')}`), true);
    assert.equal(await page.evaluate('window.__sameDocument === true'), true, 'no link reloaded the page');
    assert.ok(await page.evaluate('history.length') <= historyLength + 2);
    await sleep(1100);
    assert.equal(await page.evaluate('window.__fallbacks'), 0);
  }));

  test('returns to the saved view past the canvas edge and across an open detail', () => withPage('/?node=overview', async page => {
    const locate = `[...document.querySelectorAll('#node-explain .note-link')].find(a => a.textContent === 'Locate')`;
    await page.evaluate(`history.replaceState(null, '', '?node=fit-result')`);
    await page.evaluate(`dispatchEvent(new PopStateEvent('popstate'))`);
    const edge = await page.waitForSettle();
    await page.evaluate(`${locate}.click()`);
    await page.waitFor(`location.search === '?node=zoomed'`);
    await page.waitForSettle();
    await page.evaluate('history.back()');
    await page.waitFor(`location.search === '?node=fit-result'`);
    const backEdge = await page.waitForSettle();
    assert.ok(Math.abs(backEdge.x - edge.x) <= 1 && Math.abs(backEdge.y - edge.y) <= 1);
    // Two entries back over an open detail land on the first entry's view.
    await page.wheelPan([450, 350], 80, 120);
    await sleep(250);
    const reading = await page.camera();
    await page.evaluate(`${locate}.click()`);
    await page.waitFor(`location.search === '?node=zoomed'`);
    await page.waitForSettle();
    await page.click(await page.center('#node-zoomed img'));
    await page.waitFor(`document.querySelector('dialog').open`);
    await page.evaluate('history.go(-2)');
    await page.waitFor(`!document.querySelector('dialog').open && location.search === '?node=fit-result'`);
    const backReading = await page.waitForSettle();
    assert.ok(Math.abs(backReading.x - reading.x) <= 1 && Math.abs(backReading.y - reading.y) <= 1);
  }));

  test('keeps a centred canvas centred and follows the reader across Forward', () => withPage('/', {width:1600, height:700}, async page => {
    const locate = `[...document.querySelectorAll('#node-explain .note-link')].find(a => a.textContent === 'Locate')`;
    const place = () => page.evaluate(`[Math.round(document.querySelector('.journey-canvas').getBoundingClientRect().left), Math.round(document.querySelector('#node-overview').getBoundingClientRect().left)]`);
    await page.click(await page.center('.fit-control'));
    await page.waitForSettle();
    const fitted = await place();
    assert.ok(fitted[0] > 0, 'the fitted canvas is centred');
    await page.evaluate(`${locate}.click()`);
    await page.waitFor(`location.search === '?node=zoomed'`);
    await page.waitForSettle();
    await page.evaluate('history.back()');
    await page.waitFor(`location.search === ''`);
    await page.waitForSettle();
    assert.deepEqual(await place(), fitted);
    // Move while on the entry, go Forward and Back: the latest view returns.
    await atFullSize(page);
    await page.wheelPan([800, 350], 180, 140);
    await sleep(300);
    const latest = await page.camera();
    await page.evaluate('history.forward()');
    await page.waitFor(`location.search === '?node=zoomed'`);
    await page.waitForSettle();
    await page.evaluate('history.back()');
    await page.waitFor(`location.search === ''`);
    const backLatest = await page.waitForSettle();
    assert.ok(Math.abs(backLatest.x - latest.x) <= 1 && Math.abs(backLatest.y - latest.y) <= 1);
  }));

  test('locates nodes without shifting a canvas that fits across, and collapsing restores the view', () => withPage('/?node=overview', {width:1700, height:1000}, async page => {
    const canvasLeft = () => page.evaluate(`Math.round(document.querySelector('.journey-canvas').getBoundingClientRect().left)`);
    const centred = await canvasLeft();
    await page.evaluate(`history.replaceState(null, '', '?node=zoomed'); dispatchEvent(new PopStateEvent('popstate'))`);
    await page.waitForSettle();
    assert.equal(await canvasLeft(), centred, 'the canvas does not jump between located nodes');
    const at = () => page.evaluate(`Math.round(document.querySelector('#node-zoomed').getBoundingClientRect().left)`);
    const before = await at();
    await page.evaluate(`document.querySelector('#node-zoomed .branch-trigger').click()`);
    await page.waitForSettle();
    await page.evaluate(`document.querySelector('#node-zoomed .branch-trigger').click()`);
    await page.waitForSettle();
    assert.equal(await at(), before);
  }));

  test('selects text in a note instead of panning', () => withPage('/', async page => {
    await page.bringIntoView('#node-explain');
    const start = await page.camera();
    const [x, y] = await page.evaluate(`(() => { const r = document.querySelector('#node-explain .note-body').getBoundingClientRect(); return [r.left + 2, r.top + r.height / 2]; })()`);
    await page.drag([x, y], [100, 0]);
    assert.deepEqual(await page.camera(), start);
    assert.notEqual(await page.evaluate('getSelection().toString()'), '');
  }));

  test('shapes screenshot cards by platform with smooth corners where supported', () => withPage('/', async page => {
    const shape = selector => page.evaluate(`(() => { const style = getComputedStyle(document.querySelector('${selector}')); const corner = style.cornerTopLeftShape || style.cornerShape || 'round'; return [style.borderTopLeftRadius, corner === 'superellipse(1)' ? 'round' : corner]; })()`);
    const smooth = await page.evaluate(`CSS.supports('corner-shape: superellipse(1.5)')`);
    assert.deepEqual(await shape('#node-overview .screen-button'), smooth ? ['20px', 'superellipse(1.5)'] : ['16px', 'round']);
    assert.deepEqual(await shape('#node-zoomed .screen-button'), smooth ? ['40px', 'superellipse(1.5)'] : ['32px', 'round']);
    assert.equal((await shape('.zoom-controls'))[1], 'round');
    await page.click(await page.center('#node-overview img'));
    assert.equal((await shape('.dialog-image'))[0], smooth ? '20px' : '16px');
    await page.click(await page.center('.detail-step:last-child'));
    await page.waitFor(`document.querySelector('.dialog-image img').complete && getComputedStyle(document.querySelector('dialog')).getPropertyValue('--detail-scale') !== ''`);
    await sleep(50);
    const scale = await page.evaluate(`Number(getComputedStyle(document.querySelector('dialog')).getPropertyValue('--detail-scale'))`);
    assert.equal(parseFloat((await shape('.dialog-image'))[0]).toFixed(1), (32 * scale * (smooth ? 1.25 : 1)).toFixed(1));
  }));

  test('scrubs through screens with the rotary focus wheel, morphs via FLIP, and unifies detail bar buttons', () => withPage('/', {width:1200, height:800}, async page => {
    // Opening from a canvas card launches a WAAPI FLIP animation on .dialog-image.
    await page.click(await page.center('#node-overview img'));
    assert.equal(await page.dialogOpen(), true);
    const hasOpenAnim = await page.evaluate(`document.querySelector('.dialog-image').getAnimations().length > 0`);
    assert.equal(hasOpenAnim, true, 'detail open plays shared-element FLIP animation');
    // Unified bottom bar button geometry: ghost Prev/Next match branch chip radius and height.
    const btnGeom = await page.evaluate(`(() => {
      const step = getComputedStyle(document.querySelector('.detail-step'));
      const chip = getComputedStyle(document.querySelector('#node-zoomed .branch-trigger'));
      return {
        stepRadius: step.borderTopLeftRadius,
        chipRadius: chip.borderTopLeftRadius,
        stepHeight: document.querySelector('.detail-step').getBoundingClientRect().height,
      };
    })()`);
    assert.equal(btnGeom.stepRadius, btnGeom.chipRadius, 'ghost button radius matches chip radius');
    assert.equal(Math.round(btnGeom.stepHeight), 36, 'detail step keeps 36px row height');
    // Left outline renders as a 3D rotary wheel centred on the active item.
    const wheelTransforms = await page.evaluate(`[...document.querySelectorAll('.outline-entry')].map(el => ({
      transform: el.style.transform,
      opacity: Number(el.style.opacity),
    }))`);
    assert.match(wheelTransforms[0].transform, /rotateX\(0(\.00)?deg\)/);
    assert.equal(wheelTransforms[0].opacity, 1);
    assert.match(wheelTransforms[1].transform, /rotateX\(-/);
    assert.ok(wheelTransforms[1].opacity < 1);
    // Wheel-scrolling over the left outline rapidly scrubs to the next screen.
    const wheelCenter = await page.center('.detail-outline');
    await page.wheelPan(wheelCenter, 0, 56);
    await page.waitFor(`location.search === '?detail=zoomed'`, 'wheel scroll to switch screen');
    await sleep(180);
    // ArrowDown steps further to the branch screen; ArrowUp returns.
    await page.key('ArrowDown', 'ArrowDown', 40);
    await page.waitFor(`location.search === '?detail=fit-result'`, 'ArrowDown to advance');
    await page.key('ArrowUp', 'ArrowUp', 38);
    await page.waitFor(`location.search === '?detail=zoomed'`, 'ArrowUp to step back');
    // Closing spawns a transient reverse-FLIP ghost that cleans itself up automatically.
    await page.key('Escape', 'Escape', 27);
    await page.waitFor(`!document.querySelector('dialog').open && location.search === ''`);
    await page.waitFor(`!document.querySelector('.flip-ghost') && !document.querySelector('.flip-veil')`, 'reverse-FLIP ghost cleanup');
  }));

  test('provides live minimap scrubbing, Cmd+K quick-jump palette, flow edge tracing, and detail swipe-to-dismiss', () => withPage('/', {width:1200, height:800}, async page => {
    // Non-blocking font stylesheet and high fetchpriority on above-the-fold screen.
    const loadHints = await page.evaluate(`({
      fontMedia: document.querySelector('link[href^="https://fonts.googleapis.com/"]')?.media,
      heroPriority: document.querySelector('#node-overview img')?.getAttribute('fetchpriority'),
    })`);
    assert.equal(loadHints.fontMedia, 'print');
    assert.equal(loadHints.heroPriority, 'high');
    // Minimap is visible for a 1600x1400 canvas in a 1200x800 viewport, scrubs camera, and toggles with M.
    assert.equal(await page.evaluate(`document.querySelector('.canvas-minimap').classList.contains('is-hidden')`), false);
    const beforeMap = await page.camera();
    const mapRect = await page.evaluate(`(() => { const r = document.querySelector('.canvas-minimap canvas').getBoundingClientRect(); return {left:r.left, top:r.top, width:r.width, height:r.height}; })()`);
    await page.click([mapRect.left + mapRect.width * 0.85, mapRect.top + mapRect.height * 0.85]);
    const afterMap = await page.camera();
    assert.ok(afterMap.x < beforeMap.x - 50 || afterMap.y < beforeMap.y - 50, 'minimap click navigated camera');
    await page.evaluate(`document.querySelector('.journey-viewport').focus()`);
    await page.key('m', 'KeyM', 77);
    assert.equal(await page.evaluate(`document.querySelector('.canvas-minimap').classList.contains('is-hidden')`), true);
    await page.key('m', 'KeyM', 77);
    // Flow edge tracing highlights connected edges when hovering a node.
    await page.bringIntoView('#node-overview');
    await page.mouse('mouseMoved', await page.center('#node-overview img'), {button:'none', buttons:0});
    assert.equal(await page.evaluate(`document.querySelector('.connections').classList.contains('has-trace') && !!document.querySelector('.connection[data-trace="out"]')`), true);
    // Quick-Jump Command Palette opens with '/', fuzzy-finds a collapsed branch screen, and flies there.
    await page.evaluate(`document.querySelector('.journey-viewport').focus()`);
    await page.key('/', 'Slash', 191);
    assert.equal(await page.evaluate(`!document.querySelector('.palette-backdrop').hidden`), true);
    await page.evaluate(`(() => { const i = document.querySelector('.palette-input'); i.value = 'Return'; i.dispatchEvent(new Event('input', {bubbles:true})); })()`);
    await page.key('Enter', 'Enter', 13);
    await page.waitForSettle();
    assert.equal(await page.evaluate(`document.querySelector('.palette-backdrop').hidden`), true);
    assert.equal(await page.evaluate(`!!document.querySelector('#node-fit-result')`), true, 'palette auto-expanded branch and jumped to screen');
    // Detail swipe-down-to-dismiss cleanly closes the enlarged screenshot.
    await page.bringIntoView('#node-overview');
    await page.click(await page.center('#node-overview img'));
    assert.equal(await page.dialogOpen(), true);
    await sleep(450);
    await page.drag(await page.center('.dialog-image img'), [0, 140]);
    await page.waitFor(`!document.querySelector('dialog').open && location.search === ''`, 'swipe-down to dismiss detail');
  }));

  test('zooms around the canvas centre for gestures without a pointer position', () => withPage('/', async page => {
    const before = await page.camera();
    const vpCenter = await page.evaluate(`(() => { const v = document.querySelector('.journey-viewport'); return [v.clientWidth / 2, v.clientHeight / 2]; })()`);
    const worldCenterBefore = [(vpCenter[0] - before.x) / before.scale, (vpCenter[1] - before.y) / before.scale];
    const prevented = await page.evaluate(`[['gesturestart', 1], ['gesturechange', 1.5], ['gestureend', 1.5]].map(([type, scale]) => {
      const event = new Event(type, {bubbles:true, cancelable:true});
      Object.defineProperty(event, 'scale', {value:scale});
      document.body.dispatchEvent(event);
      return event.defaultPrevented;
    })`);
    assert.deepEqual(prevented, [true, true, true]);
    assert.equal(await page.zoom(), '150%');
    const after = await page.camera();
    const worldCenterAfter = [(vpCenter[0] - after.x) / after.scale, (vpCenter[1] - after.y) / after.scale];
    assert.ok(Math.abs(worldCenterAfter[0] - worldCenterBefore[0]) < 1, 'centre X stayed anchored');
    assert.ok(Math.abs(worldCenterAfter[1] - worldCenterBefore[1]) < 1, 'centre Y stayed anchored');
  }));
});
