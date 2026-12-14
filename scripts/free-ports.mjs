/**
 * Free TCP ports before (re)starting the dev stack: any process already listening on one of
 * the given ports is killed, so a second `npm run dev` replaces the running instance instead
 * of failing with EADDRINUSE / Vite's strictPort error.
 *
 * If the listener's parent is a `node --watch` supervisor (our API), the supervisor is killed
 * too — otherwise it would sit idle and respawn the old server on the next file change.
 *
 * Set KEEP_EXISTING=1 to skip this and leave running processes alone.
 */
import { execFileSync } from 'node:child_process';
import net from 'node:net';
import { platform } from 'node:os';

const isWin = platform() === 'win32';
const protectedPids = new Set([process.pid, process.ppid]);

function run(cmd, args) {
  try {
    return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch (err) {
    // lsof/fuser exit 1 when nothing matches; stdout may still hold data.
    return typeof err?.stdout === 'string' ? err.stdout : '';
  }
}

function toPids(text) {
  return [...new Set((text.match(/\d+/g) || []).map(Number))].filter((p) => p > 0);
}

function listenersOnPort(port) {
  if (isWin) {
    const out = run('netstat', ['-ano', '-p', 'tcp']);
    const pids = [];
    for (const line of out.split(/\r?\n/)) {
      const cols = line.trim().split(/\s+/);
      // Proto  Local  Foreign  State  PID
      if (cols.length < 5 || !/^LISTEN/i.test(cols[3])) continue;
      if (cols[1].endsWith(`:${port}`)) pids.push(Number(cols[4]));
    }
    return [...new Set(pids)].filter((p) => p > 0);
  }
  let pids = toPids(run('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t']));
  if (!pids.length) pids = toPids(run('fuser', [`${port}/tcp`]).replace(/^.*:/, ''));
  if (!pids.length) {
    const ss = run('ss', ['-ltnpH', `sport = :${port}`]);
    pids = [...new Set([...ss.matchAll(/pid=(\d+)/g)].map((m) => Number(m[1])))];
  }
  return pids;
}

function parentInfo(pid) {
  if (isWin) {
    const out = run('powershell', [
      '-NoProfile',
      '-Command',
      `$p = Get-CimInstance Win32_Process -Filter "ProcessId=${pid}"; if ($p) { $q = Get-CimInstance Win32_Process -Filter ("ProcessId=" + $p.ParentProcessId); if ($q) { "$($q.ProcessId)|$($q.CommandLine)" } }`,
    ]).trim();
    const i = out.indexOf('|');
    return i > 0 ? { pid: Number(out.slice(0, i)), cmd: out.slice(i + 1) } : null;
  }
  const ppid = Number(run('ps', ['-o', 'ppid=', '-p', String(pid)]).trim());
  if (!ppid || ppid <= 1) return null;
  return { pid: ppid, cmd: run('ps', ['-o', 'args=', '-p', String(ppid)]).trim() };
}

function describe(pid) {
  if (isWin) {
    return run('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH']).split(',')[0]?.replace(/"/g, '').trim();
  }
  return run('ps', ['-o', 'args=', '-p', String(pid)]).trim();
}

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function kill(pid, force) {
  if (protectedPids.has(pid)) return;
  if (isWin) {
    run('taskkill', ['/PID', String(pid), '/T', '/F']);
    return;
  }
  try {
    process.kill(pid, force ? 'SIGKILL' : 'SIGTERM');
  } catch {
    /* already gone */
  }
}

function portFree(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once('error', () => resolve(false));
    srv.once('listening', () => srv.close(() => resolve(true)));
    srv.listen(port, '0.0.0.0');
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * @param {number[]} ports
 * @param {string} [tag] log prefix
 */
export async function freePorts(ports, tag = '[dev]') {
  if (process.env.KEEP_EXISTING === '1') return;

  const targets = new Set();
  for (const port of ports) {
    for (const pid of listenersOnPort(port)) {
      if (protectedPids.has(pid)) continue;
      console.log(`${tag} Port ${port} in use by PID ${pid} (${describe(pid) || 'unknown'}) — stopping it`);
      targets.add(pid);
      const parent = parentInfo(pid);
      if (parent && !protectedPids.has(parent.pid) && /node(\.exe)?"?\s.*--watch\b/i.test(parent.cmd)) {
        console.log(`${tag}   …and its watcher PID ${parent.pid}`);
        targets.add(parent.pid);
      }
    }
  }
  if (!targets.size) return;

  for (const pid of targets) kill(pid, false);

  // Give processes up to ~3s to exit gracefully, then force.
  for (let i = 0; i < 30 && [...targets].some(alive); i++) await sleep(100);
  for (const pid of targets) if (alive(pid)) kill(pid, true);

  // Wait for the OS to release the sockets.
  for (const port of ports) {
    let free = false;
    for (let i = 0; i < 50 && !(free = await portFree(port)); i++) await sleep(100);
    if (!free) console.warn(`${tag} Port ${port} still busy after kill attempt — startup may fail`);
  }
  console.log(`${tag} Previous instance stopped — restarting`);
}
