import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const PROJECT = 'demo-crickauction-e2e';
const AUTH_URL = 'http://127.0.0.1:9099';
const WORKER_URL = 'http://127.0.0.1:8787';
const APP_URL = 'http://127.0.0.1:5173';
const STATE_DIR = path.resolve('e2e/.tmp/wrangler-state');

async function waitForUrl(url, timeoutMs = 30_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok || res.status < 500) return;
    } catch { /* retry */ }
    await new Promise(r => setTimeout(r, 400));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function killTree(child) {
  if (!child || child.killed) return;
  try {
    if (process.platform === 'win32') {
      execSync(`taskkill /pid ${child.pid} /T /F`, { stdio: 'ignore' });
    } else {
      child.kill('SIGTERM');
    }
  } catch { /* already exited */ }
}

fs.rmSync(STATE_DIR, { recursive: true, force: true });
fs.mkdirSync(STATE_DIR, { recursive: true });

// Seed isolated local D1 database with schema.sql before starting worker.
execSync(
  `npx wrangler d1 execute crickauction-db --local --persist-to "${STATE_DIR}" --file cloudflare/schema.sql -c cloudflare/wrangler.toml`,
  { stdio: 'inherit' }
);

const authProc = spawn(
  process.platform === 'win32' ? 'firebase.cmd' : 'firebase',
  ['emulators:start', '--only', 'auth', '--project', PROJECT, '--config', 'firebase.e2e.json'],
  { stdio: 'inherit', shell: process.platform === 'win32' }
);

const workerProc = spawn(
  process.platform === 'win32' ? 'npx.cmd' : 'npx',
  [
    'wrangler', 'dev',
    '-c', 'cloudflare/wrangler.toml',
    '--local',
    '--persist-to', STATE_DIR,
    '--ip', '127.0.0.1',
    '--port', '8787',
    '--var', `FIREBASE_PROJECT_ID:${PROJECT}`,
    '--var', 'FIREBASE_AUTH_EMULATOR_HOST:127.0.0.1:9099',
  ],
  { stdio: 'inherit', shell: process.platform === 'win32' }
);

const viteProc = spawn(
  process.platform === 'win32' ? 'npx.cmd' : 'npx',
  ['vite', '--host', '127.0.0.1', '--port', '5173', '--strictPort'],
  {
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: {
      ...process.env,
      VITE_DIRECTORY_API_URL: WORKER_URL,
      VITE_FIREBASE_AUTH_EMULATOR_URL: AUTH_URL,
      VITE_FIREBASE_PROJECT_ID: PROJECT,
      VITE_FIREBASE_API_KEY: 'fake-e2e-key',
    },
  }
);

const specs = process.argv.slice(2).length
  ? process.argv.slice(2)
  : ['e2e/multiplayer-recovery.spec.js', 'e2e/auction-ui.spec.js'];

try {
  await Promise.all([
    waitForUrl(`${AUTH_URL}/emulator/v1/projects/${PROJECT}/config`),
    waitForUrl(`${WORKER_URL}/health`),
    waitForUrl(APP_URL),
  ]);

  const code = await new Promise((resolve) => {
    const pw = spawn(
      process.platform === 'win32' ? 'npx.cmd' : 'npx',
      ['playwright', 'test', ...specs],
      {
        stdio: 'inherit',
        shell: process.platform === 'win32',
        env: {
          ...process.env,
          E2E_APP_URL: APP_URL,
          E2E_AUTH_EMULATOR_URL: AUTH_URL,
          E2E_WORKER_URL: WORKER_URL,
          E2E_PROJECT_ID: PROJECT,
        },
      }
    );
    pw.on('exit', resolve);
  });
  process.exitCode = code ?? 1;
} finally {
  killTree(viteProc);
  killTree(workerProc);
  killTree(authProc);
  fs.rmSync(STATE_DIR, { recursive: true, force: true });
}

