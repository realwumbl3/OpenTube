/**
 * Start Vite first (stdio inherit), then the API — avoids concurrently startup overhead.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { platform } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isWin = platform() === 'win32';
const viteBin = path.join(root, 'node_modules', '.bin', isWin ? 'vite.cmd' : 'vite');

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

const vite = spawn(viteBin, [], {
  cwd: root,
  stdio: 'inherit',
  env: process.env,
  shell: isWin,
});
children.push(vite);

const api = spawn('node', ['server/index.js'], {
  cwd: root,
  stdio: 'inherit',
  env: process.env,
});
children.push(api);

vite.on('exit', (code, signal) => {
  if (!exiting) shutdown(code ?? (signal ? 1 : 0));
});
api.on('exit', (code, signal) => {
  if (!exiting) shutdown(code ?? (signal ? 1 : 0));
});
