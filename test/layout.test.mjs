import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildJourney, defineJourney, layoutJourney, validateJourney } from '../src/index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE_DIR = path.join(ROOT, 'site');

describe('layoutJourney & defineJourney auto-layout engine', () => {
  test('hydrates PNG dimensions & SHA-256 and produces valid non-overlapping layout', async () => {
    const spec = defineJourney({
      id: 'auto-layout-demo',
      title: 'Auto Layout Demo',
      subtitle: 'Mixed mobile + desktop with 2 branches',
      screens: {
        login: {
          title: 'Login',
          platform: 'mobile',
          variants: {
            light: { src: 'assets/ios-welcome-light.png' },
            dark: { src: 'assets/ios-welcome-dark.png' },
          },
        },
        oauth: {
          title: 'Auth error',
          platform: 'mobile',
          variants: {
            light: { src: 'assets/ios-auth-error-light.png' },
            dark: { src: 'assets/ios-auth-error-dark.png' },
          },
        },
        computers: {
          title: 'Computers',
          platform: 'desktop-web',
          variants: {
            light: { src: 'assets/el-computers-light.png' },
            dark: { src: 'assets/el-computers-dark.png' },
          },
        },
        modal: {
          title: 'Disconnect modal',
          platform: 'desktop-web',
          variants: {
            light: { src: 'assets/el-disconnect-modal-light.png' },
            dark: { src: 'assets/el-disconnect-modal-dark.png' },
          },
        },
      },
      nodes: [
        { id: 'start', kind: 'text', title: 'Start', state: 'Entry point', nextLabel: 'Open app' },
        { id: 'ios-login', kind: 'screen', screen: 'login', title: 'Sign in', state: 'iOS entry', nextLabel: 'Desktop sync' },
        { id: 'el-computers', kind: 'screen', screen: 'computers', title: 'Computers', state: 'Connected Mac' },
      ],
      branches: [
        {
          id: 'ios-auth',
          from: 'ios-login',
          title: 'OAuth branch',
          action: 'Explore OAuth',
          nodes: [
            { id: 'ios-oauth', kind: 'screen', screen: 'oauth', title: 'OAuth consent', state: 'System prompt' },
          ],
        },
        {
          id: 'el-modals',
          from: 'el-computers',
          title: 'Modals branch',
          action: 'Explore modals',
          nodes: [
            { id: 'el-disconnect', kind: 'screen', screen: 'modal', title: 'Disconnect', state: 'Confirmation' },
          ],
        },
      ],
    });

    const built = await layoutJourney(spec, {
      baseDir: SITE_DIR,
      defaultProvenance: {
        sourceRevision: 'test-rev',
        device: 'Test runner',
        runtime: 'Node test',
        locale: 'en',
        captureDate: '2026-12-13T16:00:00Z',
        fixture: false,
      },
    });

    // Hydrated dimensions & checksums
    assert.equal(built.screens.login.variants.light.width, 804);
    assert.equal(built.screens.login.variants.light.height, 1748);
    assert.equal(built.screens.login.variants.light.sha256.length, 64);
    assert.equal(built.screens.computers.variants.dark.width, 1600);

    // Non-overlapping branch bounds
    const [b1, b2] = built.branches;
    assert.ok(b1.bounds.x + b1.bounds.width < b2.bounds.x, 'adjacent branches never overlap horizontally');

    // Passes strict validator AND full static build
    const files = await validateJourney(built, { baseDir: SITE_DIR, checkFiles: true });
    assert.equal(files.size, 8);

    const tmp = await mkdtemp(path.join(os.tmpdir(), 'ujr-layout-'));
    try {
      const result = await buildJourney({ input: built, baseDir: SITE_DIR, output: tmp });
      assert.equal(result.screenshots, 8);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });
});
