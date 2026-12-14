import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { platform } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const MIN_NODE_MAJOR = 22;

function nodeAvailable() {
  const r = spawnSync('node', ['-p', 'process.versions.node'], { encoding: 'utf8' });
  return r.status === 0 && Number(r.stdout.trim().split('.')[0]) >= MIN_NODE_MAJOR;
}

function depsInstalled() {
  return (
    existsSync(path.join(root, 'node_modules', 'vite', 'bin', 'vite.js')) &&
    spawnSync('node', ['-e', "require('better-sqlite3')(':memory:').close()"], { cwd: root }).status === 0
  );
}

function runDevApp() {
  const dual = path.join(root, 'scripts', 'dev-dual.mjs');
  const dev = spawnSync('node', [dual], { stdio: 'inherit', cwd: root });
  process.exit(dev.status ?? 1);
}

const forceBootstrap = process.env.FORCE_BOOTSTRAP === '1';

if (!forceBootstrap && nodeAvailable() && depsInstalled()) {
  runDevApp();
}

if (platform() === 'win32') {
  const r = spawnSync(
    'powershell',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(root, 'scripts', 'ensure-node.ps1')],
    { stdio: 'inherit', cwd: root },
  );
  if (r.status !== 0) process.exit(r.status ?? 1);
  runDevApp();
}

const sh = spawnSync('bash', [path.join(root, 'scripts', 'run.sh'), 'dev'], {
  stdio: 'inherit',
  cwd: root,
});
process.exit(sh.status ?? 1);
