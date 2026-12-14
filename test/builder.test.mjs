import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildJourney, inspectImage, readImageDimensions, validateJourney } from '../src/index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WALKTHROUGH = path.join(ROOT, 'skills/ui-journey-review/assets/examples/viewer-walkthrough/journey.json');
const OUTLINE = path.join(ROOT, 'skills/ui-journey-review/assets/examples/flow-outline/journey.json');
const INTRO_SITE = path.join(ROOT, 'site/journey.json');

describe('Node builder & validator parity', () => {
  test('builds viewer-walkthrough, flow-outline, and 46-capture intro site cleanly', async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), 'ujr-build-test-'));
    try {
      const r1 = await buildJourney({ input: WALKTHROUGH, output: path.join(tmp, 'walkthrough') });
      assert.equal(r1.screenshots, 4);
      const html = await readFile(r1.indexPath, 'utf-8');
      assert.match(html, /rel="preload"[^>]+href="mona-sans\.woff2\?v=[^"]+"[^>]+as="font"/);
      assert.match(html, /journey-loader/);
      assert.doesNotMatch(html, /fonts\.googleapis\.com/);

      const runtimeData = await readFile(path.join(r1.outputDir, 'journey-data.js'), 'utf-8');
      assert.doesNotMatch(runtimeData, /"provenance"/);
      assert.doesNotMatch(runtimeData, /"sha256"/);
      assert.match(runtimeData, /"lqip":-?\d+/);
      assert.match(html, /data-theme-init=/);

      const r2 = await buildJourney({ input: OUTLINE, output: path.join(tmp, 'outline') });
      assert.equal(r2.screenshots, 0);

      const r3 = await buildJourney({ input: INTRO_SITE, output: path.join(tmp, 'site') });
      assert.equal(r3.screenshots, 46);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });

  test('rejects invalid paths, checksum tampering, missing dark variant, and note kind', async () => {
    const baseDir = path.dirname(WALKTHROUGH);
    const valid = JSON.parse(await readFile(WALKTHROUGH, 'utf-8'));

    const firstScreen = Object.keys(valid.screens)[0];

    const traversal = structuredClone(valid);
    traversal.screens[firstScreen].variants.light.src = '../outside.png';
    await assert.rejects(() => validateJourney(traversal, { baseDir }), /assets\//);

    const badSha = structuredClone(valid);
    badSha.screens[firstScreen].variants.dark.sha256 = '0'.repeat(64);
    await assert.rejects(() => validateJourney(badSha, { baseDir }), /checksum mismatch/);

    const missingDark = structuredClone(valid);
    delete missingDark.screens[firstScreen].variants.dark;
    await assert.rejects(() => validateJourney(missingDark, { baseDir }), /light and dark captures are required/);

    const noteNode = structuredClone(valid);
    noteNode.graph.nodes.push({ id: 'n1', kind: 'note', title: 'Old note', x: 0, y: 0 });
    await assert.rejects(() => validateJourney(noteNode, { baseDir }), /invalid kind/);

    const badBranch = structuredClone(valid);
    badBranch.graph.nodes.push({ id: 'dec', kind: 'decision', title: 'Check?', x: 100, y: 100 });
    badBranch.branches[0].from = 'dec';
    await assert.rejects(() => validateJourney(badBranch, { baseDir }), /branch must start on a main screen/);
  });

  test('rejects exporting inside the framework source directory', async () => {
    await assert.rejects(
      () => buildJourney({ input: OUTLINE, output: path.join(ROOT, 'src/unsafe-out') }),
      /Export outside the framework source directory/,
    );
  });

  test('inspectImage & readImageDimensions parse PNG, JPEG, and WebP headers natively', async () => {
    const pngPath = path.join(path.dirname(WALKTHROUGH), 'assets/outline-light.png');
    const pngInfo = await inspectImage(pngPath);
    assert.equal(pngInfo.format, 'png');
    assert.ok(pngInfo.width > 0 && pngInfo.height > 0);
    assert.equal(pngInfo.sha256.length, 64);

    const webpPath = path.join(ROOT, 'site/assets/ios-welcome-light.webp');
    const webpInfo = await inspectImage(webpPath);
    assert.equal(webpInfo.format, 'webp');
    assert.equal(webpInfo.width, 804);
    assert.equal(webpInfo.height, 1748);
    assert.equal(webpInfo.sha256.length, 64);

    // Minimal synthetic JPEG with SOF0 marker (width=320, height=240)
    const jpeg = Buffer.from([
      0xff, 0xd8, // SOI
      0xff, 0xc0, 0x00, 0x11, 0x08,
      0x00, 0xf0, // height = 240
      0x01, 0x40, // width = 320
      0x03, 0x01, 0x11, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01,
      0xff, 0xd9,
    ]);
    assert.deepEqual(readImageDimensions(jpeg), { width: 320, height: 240, format: 'jpeg' });

    // Minimal synthetic WebP VP8X (width=640, height=480 -> stored minus 1)
    const webp = Buffer.alloc(30);
    webp.write('RIFF', 0, 'ascii');
    webp.write('WEBP', 8, 'ascii');
    webp.write('VP8X', 12, 'ascii');
    const wMinus1 = 639;
    const hMinus1 = 479;
    webp[24] = wMinus1 & 0xff; webp[25] = (wMinus1 >> 8) & 0xff; webp[26] = (wMinus1 >> 16) & 0xff;
    webp[27] = hMinus1 & 0xff; webp[28] = (hMinus1 >> 8) & 0xff; webp[29] = (hMinus1 >> 16) & 0xff;
    assert.deepEqual(readImageDimensions(webp), { width: 640, height: 480, format: 'webp' });
  });

  test('rejects symlinks that escape baseDir', async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), 'ujr-symlink-'));
    try {
      const outside = path.join(tmp, 'outside');
      const proj = path.join(tmp, 'proj');
      await mkdir(outside, { recursive: true });
      await mkdir(path.join(proj, 'assets'), { recursive: true });
      const secret = path.join(outside, 'secret.png');
      await copyFile(path.join(path.dirname(WALKTHROUGH), 'assets/outline-light.png'), secret);
      await symlink(secret, path.join(proj, 'assets/evil.png'));
      const info = await inspectImage(secret);
      const variant = theme => ({
        src: 'assets/evil.png',
        width: info.width,
        height: info.height,
        sha256: info.sha256,
        provenance: {
          sourceRevision: 'r1', device: 'd', runtime: 'r', locale: 'en',
          captureDate: '2026-12-13', fixture: true, theme,
        },
      });
      const data = {
        schemaVersion: 2,
        id: 'symlink-test',
        title: 'Symlink Test',
        screens: { s1: { title: 'S1', variants: { light: variant('light'), dark: variant('dark') } } },
        graph: { width: 400, height: 400, nodes: [{ id: 'n1', kind: 'screen', screen: 's1', title: 'N1', x: 10, y: 10 }], edges: [] },
      };
      await assert.rejects(() => validateJourney(data, { baseDir: proj }), /missing or external capture/);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });

  test('escapes XSS characters in journey title cleanly', async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), 'ujr-xss-'));
    try {
      const journey = {
        schemaVersion: 2,
        id: 'xss',
        title: '<script>alert(1)</script>',
        screens: {},
        graph: { width: 320, height: 160, nodes: [{ id: 'a', kind: 'text', title: 'Safe', x: 20, y: 20 }], edges: [] },
      };
      const file = path.join(tmp, 'journey.json');
      await writeFile(file, JSON.stringify(journey));
      const res = await buildJourney({ input: file, output: path.join(tmp, 'out') });
      const html = await readFile(res.indexPath, 'utf-8');
      assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });
});
