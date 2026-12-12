/**
 * Start Vite first (stdio inherit), then the API — avoids concurrently startup overhead.
 * Local dev: no VITE_HMR_CLIENT_PORT (Vite auto-detects HMR); use `npm run dev:docker` in Kgent/Docker.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serverWatchArgv } from './server-watch-args.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Run Vite's JS entry directly: node_modules/.bin links may not exist (e.g. --no-bin-links on mounts without symlinks).
const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');

if (!existsSync(viteBin)) {
  console.error('[dev] vite not found — run npm install');
  process.exit(1);
}

console.log('[dev] Starting Vite, then API…');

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

const vite = spawn(process.execPath, [viteBin], {
  cwd: root,
  stdio: 'inherit',
  env: devEnv,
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
