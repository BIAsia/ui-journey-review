// Capture every viewer state the intro site shows, from the real viewer, in both themes.
// Run from the repository root: node site/capture.mjs
// Requires Node 22+ and Chrome or Chromium (CHROME_PATH). No packages.
//
// Fixtures are the bundled examples, built with the current build.py / journey.js /
// journey.css into a temporary folder, plus two derived from them: the walkthrough
// with a hotspot on its branch, and the walkthrough with unreadable data. Each state
// is reached through input the viewer handles (mouse clicks and hover sent through
// the DevTools protocol, blocked image requests, deep links), never by editing the
// DOM. All captures are taken first; only then are site/assets/ and
// site/journey.json `screens` replaced together, so an interrupted run changes nothing.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = fileURLToPath(new URL('.', import.meta.url));
const root = join(site, '..');
const skill = join(root, 'skills/ui-journey-review');
const examples = join(skill, 'assets/examples');
const chromePath = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  ...['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'].map(name =>
    spawnSync('which', [name], {encoding:'utf8'}).stdout?.trim()),
].find(path => path && existsSync(path));
if (!chromePath) throw new Error('Chrome or Chromium is required; set CHROME_PATH');

// Each viewport declares the card shape its captures take on the canvas.
const DESKTOP = {width:1200, height:760, scale:1, platform:'desktop-web', device:'Desktop browser, 1200 x 760 CSS pixels'};
const NARROW = {width:390, height:844, scale:2, platform:'mobile', device:'Narrow browser window, 390 x 844 CSS pixels at 2x'};

// Each state: the fixture page, the viewport, and the real input that reaches it.
const STATES = [
  {key:'canvas-fit', title:'Walkthrough at its opening view (100%, top-left)', page:'/walk/', viewport:DESKTOP},
  {key:'detail-actions', title:'Screenshot detail with a branch action', page:'/walk/', viewport:DESKTOP,
    run: async p => { await p.clickOn('#node-zoomed .screen-button'); await p.waitFor(`document.querySelector('dialog').open`); }},
  {key:'detail-first', title:'Screenshot detail at the first screen', page:'/walk/', viewport:DESKTOP,
    run: async p => { await p.clickOn('#node-overview .screen-button'); await p.waitFor(`document.querySelector('dialog').open`); }},
  {key:'detail-last', title:'Screenshot detail at the last screen', page:'/walk/', viewport:DESKTOP,
    run: async p => {
      await p.clickOn('#node-zoomed .screen-button'); await p.waitFor(`document.querySelector('dialog').open`);
      await p.clickOn('.detail-step:last-child'); await p.waitFor(`location.search === '?detail=fit-result'`);
      await p.hover('.detail-stage');
    }},
  {key:'narrow-detail', title:'Screenshot detail in a narrow window', page:'/walk/', viewport:NARROW,
    run: async p => {
      // The canvas opens at its top-left; bring the screenshot into the window as a reader would.
      await p.evaluate(`document.querySelector('#node-zoomed .screen-button').scrollIntoView({block:'center', inline:'center'})`);
      await p.clickOn('#node-zoomed .screen-button'); await p.waitFor(`document.querySelector('dialog').open`);
    }},
  {key:'outline-fit', title:'Illustrative outline: decision, text nodes and a failure edge', page:'/outline/', viewport:DESKTOP},
  {key:'branch-expanded', title:'Optional branch expanded', page:'/walk/', viewport:DESKTOP,
    run: async p => { await p.clickOn('#node-zoomed .branch-trigger'); await p.waitFor(`document.activeElement?.id === 'node-fit-result'`); }},
  {key:'screen-hover', title:'Pointer over a screenshot', page:'/walk/', viewport:DESKTOP,
    run: p => p.hover('#node-overview .screen-button')},
  {key:'screen-failed', title:'Screenshot that failed to load', page:'/walk/', viewport:DESKTOP, block:['*/assets/zoom-*'],
    run: p => p.waitFor(`!!document.querySelector('#node-zoomed .screen-button[data-failed]')`)},
  {key:'hotspot-hover', title:'Pointer over a screenshot hotspot', page:'/hotspot/', viewport:DESKTOP,
    run: p => p.hover('#node-zoomed .screen-hotspot')},
  {key:'zoom-min', title:'Zoomed out to the 5% limit', page:'/walk/', viewport:DESKTOP,
    run: async p => { for (let i = 0; i < 30; i++) await p.clickOn('[aria-label="Zoom out"]'); }},
  {key:'zoom-max', title:'Zoomed in to the 150% limit', page:'/walk/', viewport:DESKTOP,
    run: async p => { for (let i = 0; i < 30; i++) await p.clickOn('[aria-label="Zoom in"]'); }},
  {key:'narrow-more', title:'Narrow window with the More menu open', page:'/walk/', viewport:NARROW,
    run: async p => {
      await p.evaluate(`document.querySelector('#node-zoomed .branch-trigger').scrollIntoView({block:'center', inline:'center'})`);
      await p.clickOn('#node-zoomed .branch-trigger');
      await p.clickOn('.header-overflow summary');
      await p.waitFor(`document.querySelector('.header-overflow').open`);
    }},
  {key:'narrow-node', title:'Deep link ?node= in a narrow window', page:'/walk/?node=zoomed', viewport:NARROW},
  {key:'unavailable', title:'Journey data that cannot be read', page:'/broken/', viewport:DESKTOP, ready:'.journey-failure'},
];

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const pngSize = bytes => [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
function localISO(date = new Date()) {
  const offset = -date.getTimezoneOffset(), sign = offset >= 0 ? '+' : '-', pad = n => String(Math.abs(n)).padStart(2, '0');
  const local = new Date(date.getTime() + offset * 60000).toISOString().slice(0, 19);
  return `${local}${sign}${pad(Math.trunc(offset / 60))}:${pad(offset % 60)}`;
}

// The revision is a fingerprint of the runtime and fixture inputs, so it also names uncommitted work.
const inputs = ['scripts/build.py', 'scripts/journey.js', 'scripts/journey.css',
  'assets/examples/viewer-walkthrough/journey.json', 'assets/examples/flow-outline/journey.json'];
const sourceRevision = 'sha256:' + sha(Buffer.concat(inputs.map(path => readFileSync(join(skill, path)))));

const work = mkdtempSync(join(tmpdir(), 'journey-site-capture-'));
function buildFixture(name, source, edit) {
  const copy = join(work, 'src', name);
  cpSync(source, copy, {recursive:true});
  if (edit) {
    const file = join(copy, 'journey.json');
    writeFileSync(file, JSON.stringify(edit(JSON.parse(readFileSync(file, 'utf8')))));
  }
  const built = spawnSync('python3', [join(skill, 'scripts/build.py'), join(copy, 'journey.json'), '--output', join(work, 'www', name)], {encoding:'utf8'});
  if (built.status !== 0) throw new Error(built.stderr);
}

let chrome, ws, server;
try {
  buildFixture('walk', join(examples, 'viewer-walkthrough'));
  buildFixture('outline', join(examples, 'flow-outline'));
  // Broken data: the real export with its data replaced by an empty graph.
  buildFixture('broken', join(examples, 'viewer-walkthrough'));
  writeFileSync(join(work, 'www/broken/journey-data.js'), 'window.JOURNEY = {"schemaVersion":2,"graph":{"nodes":[]}};\n');

  const types = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.png':'image/png', '.json':'application/json'};
  server = createServer((request, response) => {
    const path = normalize(decodeURIComponent(new URL(request.url, 'http://localhost').pathname)).replace(/^(\.\.[/\\])+/, '');
    const file = join(work, 'www', path.endsWith('/') ? `${path}index.html` : path);
    if (!file.startsWith(join(work, 'www')) || !existsSync(file)) { response.writeHead(404).end(); return; }
    response.writeHead(200, {'content-type':types[extname(file)] || 'application/octet-stream'}).end(readFileSync(file));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;

  chrome = spawn(chromePath, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${join(work, 'profile')}`,
    '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', 'about:blank'], {stdio:['ignore', 'ignore', 'pipe']});
  const endpoint = await new Promise((resolve, reject) => {
    let log = '';
    const timer = setTimeout(() => reject(new Error(`Chrome did not start:\n${log}`)), 15000);
    chrome.stderr.on('data', chunk => { log += chunk; const m = log.match(/DevTools listening on (ws:\/\/\S+)/); if (m) { clearTimeout(timer); resolve(m[1]); } });
  });
  ws = new WebSocket(endpoint);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let next = 0; const pending = new Map();
  ws.onmessage = ({data}) => {
    const message = JSON.parse(data), waiter = pending.get(message.id);
    if (!waiter) return;
    pending.delete(message.id);
    message.error ? waiter[1](new Error(message.error.message)) : waiter[0](message.result);
  };
  const cdp = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++next; pending.set(id, [resolve, reject]); ws.send(JSON.stringify({id, method, params, sessionId}));
  });
  const runtime = (await cdp('Browser.getVersion')).product.replace('HeadlessChrome', 'Chrome (headless)');

  async function openPage(url, viewport, theme, block = []) {
    const {targetId} = await cdp('Target.createTarget', {url:'about:blank'});
    const {sessionId} = await cdp('Target.attachToTarget', {targetId, flatten:true});
    const send = (method, params) => cdp(method, params, sessionId);
    const evaluate = async expression => {
      const {result, exceptionDetails} = await send('Runtime.evaluate', {expression, awaitPromise:true, returnByValue:true});
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
      return result.value;
    };
    const waitFor = async (expression, timeout = 5000) => {
      const end = Date.now() + timeout;
      while (!(await evaluate(expression))) { if (Date.now() > end) throw new Error(`Timed out: ${expression}`); await sleep(30); }
    };
    const center = selector => evaluate(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    const mouse = (type, [x, y], extra = {}) => send('Input.dispatchMouseEvent', {type, x, y, button:'left', buttons:type === 'mouseReleased' ? 0 : 1, clickCount:1, ...extra});
    await send('Page.enable');
    await send('Network.enable');
    if (block.length) await send('Network.setBlockedURLs', {urlPatterns:block.map(urlPattern => ({urlPattern, block:true}))})
      .catch(() => send('Network.setBlockedURLs', {urls:block}));
    await send('Emulation.setDeviceMetricsOverride', {width:viewport.width, height:viewport.height, deviceScaleFactor:viewport.scale, mobile:false});
    await send('Page.addScriptToEvaluateOnNewDocument', {source:`try { localStorage.setItem('journey-theme', '${theme}'); } catch {}`});
    await send('Page.navigate', {url});
    return {send, evaluate, waitFor, center, close:() => cdp('Target.closeTarget', {targetId}),
      async clickOn(selector) { const at = await center(selector); await mouse('mousePressed', at); await mouse('mouseReleased', at); },
      async hover(selector) { await mouse('mouseMoved', await center(selector), {button:'none', buttons:0, clickCount:0}); await sleep(250); }};
  }
  // Page loads wait on the typefaces from Google Fonts, which can be slow; allow for it.
  const loaded = (ready = '.journey-header') => `document.readyState === 'complete' && !!document.querySelector('${ready}') && [...document.images].every(i => i.complete)`;

  // The hotspot covers the real Fit control inside the zoomed screenshot.
  const probe = await openPage(`${origin}/outline/`, DESKTOP, 'light');
  await probe.waitFor(loaded(), 30000); await probe.evaluate('document.fonts.ready.then(() => true)');
  const fitBox = await probe.evaluate(`(() => { const r = document.querySelector('.fit-control').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()`);
  await probe.close();
  const pct = (value, total) => Math.round(value / total * 1000) / 10;
  const hotspot = [pct(fitBox[0] - 6, 1200), pct(fitBox[1] - 6, 760), pct(fitBox[2] + 12, 1200), pct(fitBox[3] + 12, 760)];
  buildFixture('hotspot', join(examples, 'viewer-walkthrough'), journey => {
    journey.branches[0].hotspot = hotspot;
    return journey;
  });

  const journeyPath = join(site, 'journey.json');
  const journey = JSON.parse(readFileSync(journeyPath, 'utf8'));
  const screens = {}, shots = new Map();
  for (const state of STATES) {
    screens[state.key] = {title:state.title, platform:state.viewport.platform, variants:{}};
    for (const theme of ['light', 'dark']) {
      const page = await openPage(origin + state.page, state.viewport, theme, state.block);
      await page.waitFor(loaded(state.ready), 30000);
      await page.evaluate('document.fonts.ready.then(() => true)');
      await sleep(150);
      if (state.run) await state.run(page);
      await sleep(250);
      const {data} = await page.send('Page.captureScreenshot', {format:'png'});
      await page.close();
      const bytes = Buffer.from(data, 'base64');
      const src = `assets/${state.key}-${theme}.png`;
      shots.set(src, bytes);
      const [width, height] = pngSize(bytes);
      screens[state.key].variants[theme] = {src, width, height, sha256:sha(bytes), provenance:{
        sourceRevision, device:state.viewport.device, runtime, locale:'en', captureDate:localISO(), fixture:true, theme,
        capture:'Actual viewer capture of a bundled example fixture; shows viewer behavior, not a product acceptance result'}};
      console.log(`captured ${src} (${width}x${height})`);
    }
  }
  // Replace the captures as one set: drop images no state produces any more.
  mkdirSync(join(site, 'assets'), {recursive:true});
  for (const name of readdirSync(join(site, 'assets'))) if (!shots.has(`assets/${name}`)) rmSync(join(site, 'assets', name));
  for (const [src, bytes] of shots) writeFileSync(join(site, src), bytes);
  journey.screens = screens;
  writeFileSync(journeyPath, JSON.stringify(journey, null, 2) + '\n');
  writeFileSync(join(site, 'capture-manifest.json'), JSON.stringify({
    description:'Source fingerprint for the intro site captures: SHA-256 over the raw bytes of the inputs in order, without separators. Paths are relative to skills/ui-journey-review.',
    inputs:inputs.map(path => ({path, sha256:sha(readFileSync(join(skill, path)))})), sourceRevision, hotspot,
    scope:'Viewer rendering of the bundled example fixtures only.'}, null, 2) + '\n');
} finally {
  ws?.close();
  if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; }
  server?.close();
  try { rmSync(work, {recursive:true, force:true, maxRetries:10, retryDelay:200}); } catch {}
}
