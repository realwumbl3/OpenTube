/**
 * Start Vite first (stdio inherit), then the API — avoids concurrently startup overhead.
 * Local dev: no VITE_HMR_CLIENT_PORT (Vite auto-detects HMR); use `npm run dev:docker` in Kgent/Docker.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { platform } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serverWatchArgv, API_PORT } from './server-watch-args.mjs';
import { freePorts } from './free-ports.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isWin = platform() === 'win32';
const viteBin = path.join(root, 'node_modules', '.bin', isWin ? 'vite.cmd' : 'vite');

if (!existsSync(viteBin)) {
  console.error('[dev] vite not found — run npm install');
  process.exit(1);
}

console.log('[dev] Starting Vite, then API…');

// Kill anything already on the Vite / API ports (e.g. a previous run) so we can remount.
await freePorts([Number(process.env.VITE_DEV_PORT) || 3000, API_PORT], '[dev]');

const children = [];
let exiting = false;

function shutdown(code = 0) {
  if (exiting) return;
  exiting = true;
  for (const child of children) {
    if (child && !child.killed) child.kill('SIGTERM');
  }
  setTimeout(() => process.exit(code), 100).unref();
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

const devEnv = {
  ...process.env,
  AGGRESSIVE_LOG: process.env.AGGRESSIVE_LOG ?? '1',
  VITE_AGGRESSIVE_LOG: process.env.VITE_AGGRESSIVE_LOG ?? '1',
};

const vite = spawn(viteBin, [], {
  cwd: root,
  stdio: 'inherit',
  env: devEnv,
  shell: isWin,
});
children.push(vite);

const api = spawn('node', serverWatchArgv, {
  cwd: root,
  stdio: 'inherit',
  env: devEnv,
});
children.push(api);

vite.on('exit', (code, signal) => {
  if (!exiting) shutdown(code ?? (signal ? 1 : 0));
});
api.on('exit', (code, signal) => {
  if (!exiting) shutdown(code ?? (signal ? 1 : 0));
});
