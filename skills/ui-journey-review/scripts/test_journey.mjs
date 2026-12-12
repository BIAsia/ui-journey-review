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

async function openPage(path = '/', {width = 900, height = 700} = {}) {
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
  const page = {
    send, evaluate, waitFor, center, mouse,
    // A real mouse drag: press, cross the 4px threshold, then move and release.
    async drag(from, [dx, dy]) {
      const to = [from[0] + dx, from[1] + dy];
      await mouse('mousePressed', from);
      await mouse('mouseMoved', [from[0] + Math.sign(dx) * 6, from[1] + Math.sign(dy) * 6]);
      await mouse('mouseMoved', to);
      await mouse('mouseReleased', to);
    },
    async click(point) { await mouse('mousePressed', point); await mouse('mouseReleased', point); },
    async key(key, code = key, keyCode = 0) {
      const text = key === 'Enter' ? '\r' : undefined;
      for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', {type, key, code, windowsVirtualKeyCode:keyCode, ...(type === 'keyDown' && text ? {text} : {})});
    },
    pinch: (point, deltaY = -100) => mouse('mouseWheel', point, {button:'none', buttons:0, deltaX:0, deltaY, modifiers:2}),
    scroll: () => evaluate(`(() => { const v = document.querySelector('.journey-viewport'); return [Math.round(v.scrollLeft), Math.round(v.scrollTop)]; })()`),
    setScroll: (left, top) => evaluate(`document.querySelector('.journey-viewport').scrollTo(${left}, ${top})`),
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
  await send('Page.addScriptToEvaluateOnNewDocument', {source:INSTRUMENT});
  await page.load(path);
  return page;
}

// Each test gets a fresh tab at a canvas large enough to scroll both ways at 100%.
async function withPage(path, options, run) {
  if (typeof options === 'function') [options, run] = [{}, options];
  const page = await openPage(path, options);
  try { await run(page); } finally { await page.close(); }
}
// The zoom pill has no reset control, so pinch by exactly the factor back to 100%.
async function atFullSize(page) {
  const scale = await page.evaluate(`Number(/scale\\(([^)]+)\\)/.exec(document.querySelector('.journey-canvas').style.transform)[1])`);
  await page.pinch(await page.center('.journey-viewport'), Math.log(scale) / .008);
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
  test('pans from a screenshot without enlarging it, then a fresh click enlarges', () => withPage('/', async page => {
    await atFullSize(page);
    await page.setScroll(100, 100);
    assert.equal(await page.evaluate(`document.querySelector('#node-overview img').getAttribute('draggable')`), 'false');
    await page.drag(await page.center('#node-overview img'), [-60, -80]);
    assert.deepEqual(await page.scroll(), [160, 180]);
    assert.equal(await page.dialogOpen(), false);
    // Movement below the threshold is still a click.
    const point = await page.center('#node-overview img');
    await page.mouse('mousePressed', point);
    await page.mouse('mouseMoved', [point[0] + 2, point[1] + 1]);
    await page.mouse('mouseReleased', [point[0] + 2, point[1] + 1]);
    assert.equal(await page.dialogOpen(), true);
  }));

  test('keeps keyboard activation after a pan', () => withPage('/', async page => {
    await atFullSize(page);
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
    await atFullSize(page);
    const closers = {
      escape: () => page.key('Escape', 'Escape', 27),
      backdrop: () => page.click([5, 5]),
      back: () => page.evaluate('history.back()'),
    };
    const historyLength = await page.evaluate('history.length');
    let listeners;
    for (let round = 0; round < 2; round++) for (const [name, leave] of Object.entries(closers)) {
      await page.setScroll(120, 200);
      await page.click(await page.center('#node-overview img'));
      assert.equal(await page.dialogOpen(), true, name);
      assert.equal(await page.search(), '?detail=overview', name);
      await leave();
      await page.waitFor(`!document.querySelector('dialog').open && location.search === ''`, `${name} to leave the detail`);
      // A popstate may still be in flight; let it land before checking ownership.
      await sleep(50);
      assert.deepEqual(await page.scroll(), [120, 200], name);
      assert.equal(await page.evaluate(`document.activeElement === document.querySelector('#node-overview .screen-button')`), true, name);
      await page.drag(await page.center('#node-overview img'), [-20, -100]);
      assert.deepEqual(await page.scroll(), [140, 300], `${name}: drag after return`);
      assert.equal(await page.evaluate(`document.querySelector('.journey-viewport').classList.contains('is-panning')`), false, name);
      const before = await page.zoom();
      await page.pinch(await page.center('#node-zoomed img'));
      assert.notEqual(await page.zoom(), before, `${name}: zoom after return`);
      await atFullSize(page);
      if (round === 0 && name === 'escape') listeners = await page.evaluate('window.__listeners');
    }
    assert.equal(await page.evaluate('window.__listeners'), listeners, 'repeated cycles add no listeners');
    assert.ok(await page.evaluate('history.length') <= historyLength + 1);
    // Outlast the one-second guard: popstate must already have cleared it.
    await sleep(1100);
    assert.equal(await page.evaluate('window.__fallbacks'), 0);
  }));

  test('never pans on hover after a press released elsewhere', () => withPage('/', async page => {
    await atFullSize(page);
    await page.setScroll(100, 100);
    const image = await page.center('#node-overview img');
    // Released over the zoom controls, then hovering back over the canvas.
    await page.mouse('mousePressed', image);
    await page.mouse('mouseReleased', await page.center('.zoom-controls'));
    await page.mouse('mouseMoved', [image[0], image[1] - 150], {button:'none'});
    assert.deepEqual(await page.scroll(), [100, 100]);
    // Released outside the window: the next move reports no pressed button.
    await page.mouse('mousePressed', image);
    await page.mouse('mouseMoved', [image[0], image[1] - 150], {button:'none', buttons:0});
    await page.mouse('mouseMoved', [image[0], image[1] - 250], {button:'none', buttons:0});
    assert.deepEqual(await page.scroll(), [100, 100]);
    assert.equal(await page.evaluate(`document.querySelector('.journey-viewport').classList.contains('is-panning')`), false);
  }));

  test('keeps pinch zoom on the canvas, and on the screenshot while the detail is open', () => withPage('/', async page => {
    const before = await page.zoom();
    await page.pinch(await page.center('.journey-header h1'));
    const zoomed = await page.zoom();
    assert.notEqual(zoomed, before);
    await page.click(await page.center('#node-overview img'));
    const full = '.dialog-image img';
    const width = await page.evaluate(`document.querySelector('${full}').getBoundingClientRect().width`);
    await page.pinch(await page.center(full));
    assert.equal(await page.zoom(), zoomed);
    assert.ok(await page.evaluate(`document.querySelector('${full}').getBoundingClientRect().width`) > width);
    assert.equal(await page.evaluate('visualViewport.scale'), 1);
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
    // A native close queues its close event, which can arrive after the next
    // detail has opened; it must settle only the detail it closed.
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
    await page.click(await page.center('#node-zoomed img'));
    await page.click(await page.center('.dialog-actions button'));
    await page.waitFor(`!document.querySelector('dialog').open && location.search === ''`);
    await sleep(50);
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
    assert.deepEqual(await page.scroll(), [0, 0]);
    await page.click(await page.center('.zoom-step[aria-label="Zoom in"]'));
    assert.equal(await page.zoom(), '110%');
    await page.click(await page.center('.zoom-step[aria-label="Zoom out"]'));
    assert.equal(await page.zoom(), '100%');
    // Fit shows the whole 1600×1400 canvas, then follows the window until the reader zooms.
    await page.click(await page.center('.fit-control'));
    const fitted = await page.zoom();
    assert.ok(parseInt(fitted) < 60, fitted);
    await page.send('Emulation.setDeviceMetricsOverride', {width:1200, height:900, deviceScaleFactor:1, mobile:false});
    await page.waitFor(`document.querySelector('.zoom-value').textContent !== '${fitted}'`, 'the fitted canvas to follow the window');
    await page.click(await page.center('.zoom-step[aria-label="Zoom in"]'));
    const zoomed = await page.zoom();
    await page.send('Emulation.setDeviceMetricsOverride', {width:900, height:700, deviceScaleFactor:1, mobile:false});
    await sleep(200);
    assert.equal(await page.zoom(), zoomed);
    const pressed = () => page.evaluate(`[document.documentElement.dataset.theme, ...[...document.querySelectorAll('.theme-option')].map(button => button.getAttribute('aria-pressed'))].join(' ')`);
    assert.equal(await pressed(), 'light true false');
    await page.click(await page.center('.journey-header .theme-option:last-child'));
    assert.equal(await pressed(), 'dark false true');
    const chip = '#node-zoomed .branch-trigger';
    await page.evaluate(`document.querySelector('${chip}').scrollIntoView({block:'center', inline:'center'})`);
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
    // Fonts differ across platforms; a taller branch chip must not move Prev or Next either.
    await page.evaluate(`document.head.append(Object.assign(document.createElement('style'), {textContent:'.dialog-actions .branch-trigger { padding-block:14px; line-height:2; }'}))`);
    const nextAt = await page.center('.detail-step:last-child');
    await page.click(nextAt);
    assert.equal(await state(), '?detail=zoomed | Inspect the flow | false | false');
    // Branch actions appear between Prev and Next without moving Next under the pointer.
    assert.deepEqual(await page.center('.detail-step:last-child'), nextAt);
    // The branch screen comes next; reaching it expands its branch on the canvas,
    // and the Next button that just disabled itself hands focus to Prev.
    await page.evaluate(`document.querySelector('.detail-step:last-child').focus()`);
    await page.key('Enter', 'Enter', 13);
    assert.equal(await state(), '?detail=fit-result | Return to the overview | false | true');
    assert.equal(await page.evaluate(`document.activeElement === document.querySelector('.detail-step')`), true);
    assert.equal(await page.evaluate(`!!document.querySelector('#node-fit-result')`), true);
    assert.equal(await page.evaluate('history.length'), length);
    // Closing returns focus to the screenshot that opened the detail.
    await page.key('Escape', 'Escape', 27);
    await page.waitFor(`!document.querySelector('dialog').open && location.search === ''`, 'Escape to close the detail');
    assert.equal(await page.evaluate(`document.activeElement === document.querySelector('#node-overview .screen-button')`), true);
  }));

  test('copies a note command, or selects it when the clipboard refuses', () => withPage('/', async page => {
    const copy = '#node-explain .note-copy';
    await page.evaluate(`document.querySelector('#node-explain').scrollIntoView({block:'center', inline:'center'})`);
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
      await page.evaluate(`${link(label)}.scrollIntoView({block:'center', inline:'center'})`);
      await page.click(await page.evaluate(`(() => { const r = ${link(label)}.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`));
    };
    const inView = id => page.evaluate(`(() => { const r = document.querySelector('#node-${id}').getBoundingClientRect(), v = document.querySelector('.journey-viewport').getBoundingClientRect(); return r.left >= v.left && r.right <= v.right && r.top >= v.top && r.bottom <= v.bottom; })()`);
    assert.deepEqual(await page.evaluate(`[${link('Source')}.target, ${link('Source')}.rel]`), ['_blank', 'noopener noreferrer']);
    // Read at full size, then leave the spot through the link and come back with Back.
    await atFullSize(page);
    await page.evaluate(`${link('Locate')}.scrollIntoView({block:'center', inline:'center'})`);
    const before = await page.scroll();
    const readingZoom = await page.zoom();
    await clickLink('Locate');
    await page.waitFor(`location.search === '?node=zoomed'`);
    assert.equal(await inView('zoomed'), true, 'the linked node is in view');
    assert.equal(await page.evaluate(`document.activeElement.id`), 'node-zoomed', 'focus moves to the located node');
    await page.evaluate('history.back()');
    await page.waitFor(`location.search === ''`);
    await sleep(50);
    assert.deepEqual(await page.scroll(), before, 'Back returns to the reading position');
    assert.equal(await page.zoom(), readingZoom);
    // Following the link already in the URL relocates without another entry.
    await clickLink('Locate');
    await page.waitFor(`location.search === '?node=zoomed'`);
    const length = await page.evaluate('history.length');
    await page.setScroll(0, 0);
    await clickLink('Locate');
    assert.equal(await inView('zoomed'), true, 'the same link locates again');
    assert.equal(await page.evaluate('history.length'), length);
    await page.evaluate('history.back()');
    await page.waitFor(`location.search === ''`);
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
    // A view scrolled past the canvas edge survives Back.
    await page.evaluate(`history.replaceState(null, '', '?node=fit-result')`);
    await page.evaluate(`dispatchEvent(new PopStateEvent('popstate'))`);
    const edge = await page.scroll();
    await page.evaluate(`${locate}.click()`);
    await page.waitFor(`location.search === '?node=zoomed'`);
    await page.evaluate('history.back()');
    await page.waitFor(`location.search === '?node=fit-result'`);
    await sleep(50);
    assert.deepEqual(await page.scroll(), edge);
    // Two entries back over an open detail land on the first entry's view.
    await page.setScroll(30, 200);
    await sleep(250);
    const reading = await page.scroll();
    await page.evaluate(`${locate}.click()`);
    await page.waitFor(`location.search === '?node=zoomed'`);
    await page.click(await page.center('#node-zoomed img'));
    await page.waitFor(`document.querySelector('dialog').open`);
    await page.evaluate('history.go(-2)');
    await page.waitFor(`!document.querySelector('dialog').open && location.search === '?node=fit-result'`);
    await sleep(50);
    assert.deepEqual(await page.scroll(), reading);
  }));

  test('keeps a centred canvas centred and follows the reader across Forward', () => withPage('/', {width:1600, height:700}, async page => {
    const locate = `[...document.querySelectorAll('#node-explain .note-link')].find(a => a.textContent === 'Locate')`;
    const place = () => page.evaluate(`[document.querySelector('.journey-stage').offsetLeft, Math.round(document.querySelector('#node-overview').getBoundingClientRect().left)]`);
    await page.click(await page.center('.fit-control'));
    const fitted = await place();
    assert.ok(fitted[0] > 0, 'the fitted canvas is centred');
    await page.evaluate(`${locate}.click()`);
    await page.waitFor(`location.search === '?node=zoomed'`);
    await page.evaluate('history.back()');
    await page.waitFor(`location.search === ''`);
    await sleep(50);
    assert.deepEqual(await place(), fitted);
    // Move while on the entry, go Forward and Back: the latest view returns.
    await atFullSize(page);
    await page.setScroll(300, 250);
    await sleep(300);
    const latest = await page.scroll();
    await page.evaluate('history.forward()');
    await page.waitFor(`location.search === '?node=zoomed'`);
    await page.evaluate('history.back()');
    await page.waitFor(`location.search === ''`);
    await sleep(50);
    assert.deepEqual(await page.scroll(), latest);
  }));

  test('locates nodes without shifting a canvas that fits across, and collapsing restores the view', () => withPage('/?node=overview', {width:1700, height:1000}, async page => {
    const stageLeft = () => page.evaluate(`document.querySelector('.journey-stage').getBoundingClientRect().left`);
    const centred = await stageLeft();
    await page.evaluate(`history.replaceState(null, '', '?node=zoomed'); dispatchEvent(new PopStateEvent('popstate'))`);
    assert.equal(await stageLeft(), centred, 'the canvas does not jump between located nodes');
    const at = () => page.evaluate(`Math.round(document.querySelector('#node-zoomed').getBoundingClientRect().left)`);
    const before = await at();
    await page.evaluate(`document.querySelector('#node-zoomed .branch-trigger').click()`);
    await page.evaluate(`document.querySelector('#node-zoomed .branch-trigger').click()`);
    assert.equal(await at(), before);
  }));

  test('selects text in a note instead of panning', () => withPage('/', async page => {
    await atFullSize(page);
    await page.evaluate(`document.querySelector('#node-explain').scrollIntoView({block:'center', inline:'center'})`);
    const start = await page.scroll();
    const [x, y] = await page.evaluate(`(() => { const r = document.querySelector('#node-explain .note-body').getBoundingClientRect(); return [r.left + 2, r.top + r.height / 2]; })()`);
    await page.drag([x, y], [100, 0]);
    assert.deepEqual(await page.scroll(), start);
    assert.notEqual(await page.evaluate('getSelection().toString()'), '');
  }));

  test('shapes screenshot cards by platform with smooth corners where supported', () => withPage('/', async page => {
    const shape = selector => page.evaluate(`(() => { const style = getComputedStyle(document.querySelector('${selector}')); const corner = style.cornerTopLeftShape || style.cornerShape || 'round'; return [style.borderTopLeftRadius, corner === 'superellipse(1)' ? 'round' : corner]; })()`);
    const smooth = await page.evaluate(`CSS.supports('corner-shape: superellipse(1.5)')`);
    // Desktop web captures: 16px; mobile: 32px; native superellipse compensates both by 1.25×.
    assert.deepEqual(await shape('#node-overview .screen-button'), smooth ? ['20px', 'superellipse(1.5)'] : ['16px', 'round']);
    assert.deepEqual(await shape('#node-zoomed .screen-button'), smooth ? ['40px', 'superellipse(1.5)'] : ['32px', 'round']);
    // Pills stay round.
    assert.equal((await shape('.zoom-controls'))[1], 'round');
    // In the detail a desktop card keeps its radius; a mobile card scales it with the image.
    await page.click(await page.center('#node-overview img'));
    assert.equal((await shape('.dialog-image'))[0], smooth ? '20px' : '16px');
    await page.click(await page.center('.detail-step:last-child'));
    // The scale is measured once the next screenshot has loaded and laid out.
    await page.waitFor(`document.querySelector('.dialog-image img').complete && getComputedStyle(document.querySelector('dialog')).getPropertyValue('--detail-scale') !== ''`);
    await sleep(50);
    const scale = await page.evaluate(`Number(getComputedStyle(document.querySelector('dialog')).getPropertyValue('--detail-scale'))`);
    assert.equal(parseFloat((await shape('.dialog-image'))[0]).toFixed(1), (32 * scale * (smooth ? 1.25 : 1)).toFixed(1));
  }));

  test('zooms around the canvas centre for gestures without a pointer position', () => withPage('/', async page => {
    await atFullSize(page);
    await page.setScroll(300, 400);
    // iOS Safari gesture events report a scale but no clientX/clientY.
    const prevented = await page.evaluate(`[['gesturestart', 1], ['gesturechange', 1.5], ['gestureend', 1.5]].map(([type, scale]) => {
      const event = new Event(type, {bubbles:true, cancelable:true});
      Object.defineProperty(event, 'scale', {value:scale});
      document.body.dispatchEvent(event);
      return event.defaultPrevented;
    })`);
    assert.deepEqual(prevented, [true, true, true]);
    assert.notEqual(await page.zoom(), '100%');
    const [left, top] = await page.scroll();
    assert.ok(left > 300 && top > 400, `${left}, ${top}`);
  }));
});
