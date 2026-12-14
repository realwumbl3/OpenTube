/**
 * API + Vite for Kgent/Docker: published port 3000, HMR WebSocket on host, polling for mounted volumes.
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

const viteDevPort = process.env.VITE_DEV_PORT || '3000';
const dockerEnv = {
  ...process.env,
  AGGRESSIVE_LOG: process.env.AGGRESSIVE_LOG ?? '1',
  VITE_AGGRESSIVE_LOG: process.env.VITE_AGGRESSIVE_LOG ?? '1',
  VITE_DEV_PORT: viteDevPort,
  VITE_HMR_CLIENT_PORT: process.env.VITE_HMR_CLIENT_PORT || viteDevPort,
  VITE_HMR_HOST: process.env.VITE_HMR_HOST || '127.0.0.1',
  VITE_USE_POLLING: process.env.VITE_USE_POLLING || '1',
  PUBLIC_WEB_ORIGIN:
    process.env.PUBLIC_WEB_ORIGIN || `http://127.0.0.1:${viteDevPort}`,
};

if (!existsSync(viteBin)) {
  console.error('[dev:docker] vite not found — run npm install');
  process.exit(1);
}

console.log(
  '[dev:docker] Vite + API (port %s, HMR ws %s:%s, polling=%s)…',
  dockerEnv.VITE_DEV_PORT,
  dockerEnv.VITE_HMR_HOST,
  dockerEnv.VITE_HMR_CLIENT_PORT,
  dockerEnv.VITE_USE_POLLING,
);

// Kill anything already on the Vite / API ports (e.g. a previous run) so we can remount.
await freePorts([Number(viteDevPort), API_PORT], '[dev:docker]');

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

const vite = spawn(viteBin, [], {
  cwd: root,
  stdio: 'inherit',
  env: dockerEnv,
  shell: isWin,
});
children.push(vite);

const api = spawn('node', serverWatchArgv, {
  cwd: root,
  stdio: 'inherit',
  env: dockerEnv,
});
children.push(api);

vite.on('exit', (code, signal) => {
  if (!exiting) shutdown(code ?? (signal ? 1 : 0));
});
api.on('exit', (code, signal) => {
  if (!exiting) shutdown(code ?? (signal ? 1 : 0));
});
