#!/usr/bin/env node
import { createReadStream, realpathSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { buildJourney, validateJourney } from './builder.js';

const PKG_PATH = fileURLToPath(new URL('../package.json', import.meta.url));
const SKILL_SRC_DIR = fileURLToPath(new URL('../skills/ui-journey-review', import.meta.url));
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
};

const HELP = `ui-journey-review — Review UI flows as an interactive pan-and-zoom canvas.

Usage:
  ui-journey-review build <journey.json> --output <dir>
  ui-journey-review validate <journey.json>
  ui-journey-review preview <journey.json> [--port 43192] [--host 127.0.0.1]
  ui-journey-review init [dir]
  ui-journey-review install-skill [--target agents|claude|cursor|all] [--global]

Options:
  -o, --output <dir>   Output directory for static export (required for build)
  -p, --port <number>  Port for preview server (default: 43192)
  -H, --host <host>    Bind address for preview server (default: 127.0.0.1)
  -t, --target <name>  Skill target for install-skill: agents, claude, cursor, all (default: agents)
  -g, --global         Install skill into home directory (for standalone cross-repo skill use, prefer \`npx skills add BIAsia/ui-journey-review\`)
  -v, --version        Print version number
  -h, --help           Show this help message
`;

async function getVersion() {
  const pkg = JSON.parse(await readFile(PKG_PATH, 'utf-8'));
  return pkg.version;
}

async function runValidate(fileArg) {
  if (!fileArg) throw new Error('Missing journey JSON path. Usage: ui-journey-review validate <journey.json>');
  const resolved = path.resolve(fileArg);
  const data = JSON.parse(await readFile(resolved, 'utf-8'));
  const files = await validateJourney(data, { baseDir: path.dirname(resolved), checkFiles: true });
  const branchCount = (data.branches || []).length;
  console.log(`Valid ${data.id}: ${files.size} verified captures, ${data.graph.nodes.length} main nodes, ${branchCount} branches`);
}

async function runBuild(fileArg, outputArg) {
  if (!fileArg) throw new Error('Missing journey JSON path. Usage: ui-journey-review build <journey.json> --output <dir>');
  if (!outputArg) throw new Error('Missing --output <dir>. Usage: ui-journey-review build <journey.json> --output <dir>');
  const result = await buildJourney({ input: fileArg, output: outputArg });
  console.log(`Built ${result.id}: ${result.screenshots} verified captures → ${result.indexPath}`);
}

async function runPreview(fileArg, { port, host }) {
  if (!fileArg) throw new Error('Missing journey JSON path. Usage: ui-journey-review preview <journey.json>');
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'ui-journey-review-'));
  const cleanup = async () => {
    await rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  };
  try {
    const result = await buildJourney({ input: fileArg, output: tmpDir });
    const server = http.createServer(async (req, res) => {
      try {
        const reqUrl = new URL(req.url || '/', `http://${host}`);
        const relPath = decodeURIComponent(reqUrl.pathname === '/' ? 'index.html' : reqUrl.pathname.replace(/^\/+/, ''));
        const filePath = path.resolve(tmpDir, relPath);
        const relCheck = path.relative(tmpDir, filePath);
        if (relCheck.startsWith('..') || path.isAbsolute(relCheck)) {
          res.writeHead(403).end('Forbidden');
          return;
        }
        const info = await stat(filePath).catch(() => null);
        if (!info || !info.isFile()) {
          res.writeHead(404).end('Not Found');
          return;
        }
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, { 'content-type': MIME[ext] || 'application/octet-stream' });
        createReadStream(filePath).pipe(res);
      } catch {
        res.writeHead(500).end('Internal Server Error');
      }
    });

    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, host, resolve);
    });
    const addr = server.address();
    const actualPort = typeof addr === 'object' && addr ? addr.port : port;
    console.log(`Previewing ${result.id} (${result.screenshots} captures) at http://${host}:${actualPort}`);
    console.log('Press Ctrl+C to stop.');

    const shutdown = () => {
      server.close(async () => {
        await cleanup();
        process.exit(0);
      });
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  } catch (err) {
    await cleanup();
    throw err;
  }
}

async function runInit(dirArg) {
  const targetDir = path.resolve(dirArg || 'journey-review');
  const assetsDir = path.join(targetDir, 'assets');
  const journeyPath = path.join(targetDir, 'journey.json');
  await mkdir(assetsDir, { recursive: true });
  const starter = {
    $schema: 'https://unpkg.com/ui-journey-review/src/schema.json',
    schemaVersion: 2,
    id: path.basename(targetDir).replace(/[^A-Za-z0-9_-]+/g, '-').toLowerCase() || 'my-journey',
    title: 'My Feature Review',
    subtitle: 'Illustrative flow outline — replace with real Light/Dark captures in assets/',
    platform: 'desktop-web',
    screens: {},
    graph: {
      width: 960,
      height: 320,
      nodes: [
        { id: 'entry', kind: 'text', title: 'Entry point', state: 'Where the user starts', x: 64, y: 112, width: 220 },
        { id: 'check', kind: 'decision', title: 'Valid input?', x: 384, y: 122, width: 160 },
        { id: 'done', kind: 'text', title: 'Completed', state: 'Verified end state', x: 644, y: 112, width: 220 },
      ],
      edges: [
        { from: 'entry', to: 'check', points: [[284, 160], [384, 160]], label: 'Submit', labelAt: [334, 140] },
        { from: 'check', to: 'done', points: [[544, 160], [644, 160]], label: 'Yes', labelAt: [594, 140] },
      ],
    },
  };
  await writeFile(journeyPath, JSON.stringify(starter, null, 2) + '\n', 'utf-8');
  console.log(`Initialized starter journey at ${journeyPath}`);
  console.log(`Run: npx ui-journey-review preview ${path.relative(process.cwd(), journeyPath) || journeyPath}`);
}

async function runInstallSkill({ target, global: isGlobal, cwd = process.cwd() }) {
  const TARGET_DIRS = {
    agents: '.agents/skills/ui-journey-review',
    claude: '.claude/skills/ui-journey-review',
    cursor: '.cursor/skills/ui-journey-review',
  };
  const selected = target === 'all' ? Object.keys(TARGET_DIRS) : [target];
  for (const name of selected) {
    if (!Object.hasOwn(TARGET_DIRS, name)) {
      throw new Error(`Unknown skill target "${name}". Use agents, claude, cursor, or all.`);
    }
  }
  const base = isGlobal ? os.homedir() : path.resolve(cwd);
  const installed = [];
  for (const name of selected) {
    const dest = path.join(base, TARGET_DIRS[name]);
    await mkdir(dest, { recursive: true });
    await cp(path.join(SKILL_SRC_DIR, 'SKILL.md'), path.join(dest, 'SKILL.md'));
    await cp(path.join(SKILL_SRC_DIR, 'references'), path.join(dest, 'references'), { recursive: true });
    const agentsDir = path.join(SKILL_SRC_DIR, 'agents');
    if (await stat(agentsDir).then(s => s.isDirectory()).catch(() => false)) {
      await cp(agentsDir, path.join(dest, 'agents'), { recursive: true });
    }
    installed.push(dest);
  }
  for (const dir of installed) {
    console.log(`Installed ui-journey-review skill → ${dir}`);
  }
}

export async function runCli(argv = process.argv.slice(2)) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      output: { type: 'string', short: 'o' },
      port: { type: 'string', short: 'p', default: '43192' },
      host: { type: 'string', short: 'H', default: '127.0.0.1' },
      target: { type: 'string', short: 't', default: 'agents' },
      global: { type: 'boolean', short: 'g', default: false },
      help: { type: 'boolean', short: 'h', default: false },
      version: { type: 'boolean', short: 'v', default: false },
    },
  });

  if (values.version) {
    console.log(await getVersion());
    return;
  }

  const [command, ...rest] = positionals;
  if (values.help || !command || command === 'help') {
    console.log(HELP);
    return;
  }

  if (command === 'validate') {
    await runValidate(rest[0]);
  } else if (command === 'build') {
    await runBuild(rest[0], values.output);
  } else if (command === 'preview') {
    const port = Number(values.port);
    if (!Number.isInteger(port) || port < 0 || port > 65535) {
      throw new Error(`Invalid port: ${values.port}`);
    }
    await runPreview(rest[0], { port, host: values.host });
  } else if (command === 'init') {
    await runInit(rest[0]);
  } else if (command === 'install-skill') {
    await runInstallSkill({ target: values.target, global: values.global, cwd: rest[0] || process.cwd() });
  } else {
    throw new Error(`Unknown command "${command}". Run "ui-journey-review --help" for usage.`);
  }
}

function isExecutedDirectly() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
  }
}

if (isExecutedDirectly()) {
  runCli().catch(err => {
    console.error(`Cannot run ui-journey-review: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
