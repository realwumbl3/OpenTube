import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { platform } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { serverWatchArgv, API_PORT } from './server-watch-args.mjs';
import { freePorts } from './free-ports.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function nodeAvailable() {
  return spawnSync('node', ['-v'], { encoding: 'utf8' }).status === 0;
}

function depsInstalled() {
  return existsSync(path.join(root, 'node_modules', 'express'));
}

async function runServer() {
  await freePorts([API_PORT], '[server]');
  const api = spawnSync('node', serverWatchArgv, { stdio: 'inherit', cwd: root });
  process.exit(api.status ?? 1);
}

const forceBootstrap = process.env.FORCE_BOOTSTRAP === '1';

if (!forceBootstrap && nodeAvailable() && depsInstalled()) {
  await runServer();
}

if (platform() === 'win32') {
  const r = spawnSync(
    'powershell',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(root, 'scripts', 'ensure-node.ps1')],
    { stdio: 'inherit', cwd: root },
  );
  if (r.status !== 0) process.exit(r.status ?? 1);
  await runServer();
}

const sh = spawnSync('bash', [path.join(root, 'scripts', 'run.sh'), 'server'], {
  stdio: 'inherit',
  cwd: root,
});
process.exit(sh.status ?? 1);
