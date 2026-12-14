import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildJourney, defineJourney, layoutJourney, validateJourney } from '../src/index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE_ASSETS = path.join(ROOT, 'site/assets');
const WALKTHROUGH_ASSETS = path.join(ROOT, 'skills/ui-journey-review/assets/examples/viewer-walkthrough/assets');

describe('layoutJourney & defineJourney auto-layout engine', () => {
  test('hydrates PNG dimensions & SHA-256 and produces valid non-overlapping layout', async () => {
    const work = await mkdtemp(path.join(os.tmpdir(), 'ujr-layout-src-'));
    try {
      const assetsDir = path.join(work, 'assets');
      await mkdir(assetsDir, { recursive: true });
      for (const name of ['ios-welcome-light.webp', 'ios-welcome-dark.webp', 'ios-auth-error-light.webp', 'ios-auth-error-dark.webp']) {
        await copyFile(path.join(SITE_ASSETS, name), path.join(assetsDir, name));
      }
      for (const name of ['outline-light.png', 'outline-dark.png', 'zoom-light.png', 'zoom-dark.png']) {
        await copyFile(path.join(WALKTHROUGH_ASSETS, name), path.join(assetsDir, name));
      }

      const spec = defineJourney({
        id: 'auto-layout-demo',
        title: 'Auto Layout Demo',
        subtitle: 'Mixed mobile + desktop with 2 branches',
        screens: {
          login: {
            title: 'Login',
            platform: 'mobile',
            variants: {
              light: { src: 'assets/ios-welcome-light.webp' },
              dark: { src: 'assets/ios-welcome-dark.webp' },
            },
          },
          authError: {
            title: 'Auth error',
            platform: 'mobile',
            variants: {
              light: { src: 'assets/ios-auth-error-light.webp' },
              dark: { src: 'assets/ios-auth-error-dark.webp' },
            },
          },
          overview: {
            title: 'Desktop overview',
            platform: 'desktop-web',
            variants: {
              light: { src: 'assets/outline-light.png' },
              dark: { src: 'assets/outline-dark.png' },
            },
          },
          detail: {
            title: 'Desktop zoom',
            platform: 'desktop-web',
            variants: {
              light: { src: 'assets/zoom-light.png' },
              dark: { src: 'assets/zoom-dark.png' },
            },
          },
        },
        nodes: [
          { id: 'start', kind: 'text', title: 'Start', state: 'Entry point', nextLabel: 'Open app' },
          { id: 'ios-welcome', kind: 'screen', screen: 'login', title: 'Sign in', state: 'iOS entry', nextLabel: 'Open desktop' },
          { id: 'web-overview', kind: 'screen', screen: 'overview', title: 'Overview', state: 'Desktop view' },
        ],
        branches: [
          {
            id: 'ios-auth',
            from: 'ios-welcome',
            title: 'Auth branch',
            action: 'Explore auth states',
            nodes: [
              { id: 'ios-auth-err', kind: 'screen', screen: 'authError', title: 'Sign-in error', state: 'Callback toast' },
            ],
          },
          {
            id: 'web-detail',
            from: 'web-overview',
            title: 'Detail branch',
            action: 'Explore detail',
            nodes: [
              { id: 'web-zoom', kind: 'screen', screen: 'detail', title: 'Zoom view', state: 'Enlarged state' },
            ],
          },
        ],
      });

      const built = await layoutJourney(spec, {
        baseDir: work,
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
      assert.ok(built.screens.overview.variants.dark.width > built.screens.overview.variants.dark.height);

      // Non-overlapping branch bounds
      const [b1, b2] = built.branches;
      assert.ok(b1.bounds.x + b1.bounds.width < b2.bounds.x, 'adjacent branches never overlap horizontally');

      // Passes strict validator AND full static build
      const files = await validateJourney(built, { baseDir: work, checkFiles: true });
      assert.equal(files.size, 8);

      const outDir = path.join(work, 'out');
      const result = await buildJourney({ input: built, baseDir: work, output: outDir });
      assert.equal(result.screenshots, 8);
    } finally {
      await rm(work, { recursive: true, force: true });
    }
  });
});
