#!/usr/bin/env node
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VIEWER_DIR = path.join(ROOT, 'src', 'viewer');
const SKILL_DIR = path.join(ROOT, 'skills', 'ui-journey-review', 'scripts');

export async function syncRuntime({ check = false } = {}) {
  const viewerCss = await readFile(path.join(VIEWER_DIR, 'viewer.css'), 'utf-8');
  const runtimeJs = await readFile(path.join(VIEWER_DIR, 'runtime.js'), 'utf-8');

  // 1) Embedded Shadow DOM CSS module (strips document-level @standalone blocks)
  const embeddedCss = viewerCss
    .replace(/\/\* @standalone-start \*\/[\s\S]*?\/\* @standalone-end \*\/\r?\n?/g, '')
    .trim() + '\n';
  const stylesModule = `// Generated from src/viewer/viewer.css via scripts/sync-runtime.mjs — do not edit directly.\nexport const VIEWER_CSS = ${JSON.stringify(embeddedCss)};\n`;

  // 2) Standalone CSS for skill + static HTML export (removes @standalone markers only)
  const standaloneCss = viewerCss
    .replace(/\/\* @standalone-(?:start|end) \*\/\r?\n?/g, '');

  // 3) Classic IIFE standalone runtime for file://-compatible static exports
  if (!runtimeJs.includes('export function mountJourney(')) {
    throw new Error('src/viewer/runtime.js must export mountJourney');
  }
  const body = runtimeJs.replace('export function mountJourney(', 'function mountJourney(');
  const standaloneJs =
    '// Generated from src/viewer/runtime.js via scripts/sync-runtime.mjs — do not edit directly.\n' +
    '(() => {\n' +
    body +
    '\n  mountJourney(document.getElementById(\'journey\'), window.JOURNEY, { standalone: true });\n' +
    '})();\n';

  const targets = [
    [path.join(VIEWER_DIR, 'styles.js'), stylesModule],
    [path.join(SKILL_DIR, 'journey.css'), standaloneCss],
    [path.join(SKILL_DIR, 'journey.js'), standaloneJs],
  ];

  if (check) {
    for (const [targetPath, expected] of targets) {
      const actual = await readFile(targetPath, 'utf-8').catch(() => null);
      if (actual !== expected) {
        throw new Error(`Out of sync: ${path.relative(ROOT, targetPath)}. Run "npm run sync".`);
      }
    }
    const fontA = await readFile(path.join(VIEWER_DIR, 'mona-sans.woff2'));
    const fontB = await readFile(path.join(SKILL_DIR, 'mona-sans.woff2')).catch(() => Buffer.alloc(0));
    if (!fontA.equals(fontB)) {
      throw new Error('Out of sync: skills/ui-journey-review/scripts/mona-sans.woff2. Run "npm run sync".');
    }
    return;
  }

  for (const [targetPath, content] of targets) {
    await writeFile(targetPath, content, 'utf-8');
  }
  await copyFile(path.join(VIEWER_DIR, 'mona-sans.woff2'), path.join(SKILL_DIR, 'mona-sans.woff2'));
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const check = process.argv.includes('--check');
  syncRuntime({ check })
    .then(() => console.log(check ? 'Runtime files are in sync.' : 'Synced viewer runtime to src/viewer/styles.js and skills/ui-journey-review/scripts/.'))
    .catch(err => {
      console.error(err.message);
      process.exit(1);
    });
}
