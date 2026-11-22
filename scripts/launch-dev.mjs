import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { platform } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function nodeAvailable() {
  return spawnSync('node', ['-v'], { encoding: 'utf8' }).status === 0;
}

function depsInstalled() {
  return existsSync(path.join(root, 'node_modules', '.bin', 'vite'));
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
