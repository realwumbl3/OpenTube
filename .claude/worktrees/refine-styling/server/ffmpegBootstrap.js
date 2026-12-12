import { spawnSync } from 'child_process'
import fs from 'fs'
import path from 'path'
import { root } from './store.js'
import { alog, alogErr } from './aggressiveLog.js'

const BIN_DIR = path.join(root, '.ffmpeg-bin')
const RELEASE_BASE =
  'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest'

function ffmpegExe(name) {
  return process.platform === 'win32' ? `${name}.exe` : name
}

function cachedBin(name) {
  return path.join(BIN_DIR, ffmpegExe(name))
}

function commandWorks(binPath) {
  try {
    const r = spawnSync(binPath, ['-version'], {
      encoding: 'utf8',
      timeout: 20000,
      windowsHide: true,
    })
    return r.status === 0
  } catch {
    return false
  }
}

function pathCommandWorks(name) {
  try {
    const r = spawnSync(name, ['-version'], {
      encoding: 'utf8',
      timeout: 20000,
      shell: process.platform === 'win32',
      windowsHide: true,
    })
    return r.status === 0
  } catch {
    return false
  }
}

function platformDownload() {
  const { platform, arch } = process
  if (platform === 'linux' && arch === 'x64') {
    return {
      file: 'ffmpeg-master-latest-linux64-gpl.tar.xz',
      kind: 'tar.xz',
    }
  }
  if (platform === 'linux' && arch === 'arm64') {
    return {
      file: 'ffmpeg-master-latest-linuxarm64-gpl.tar.xz',
      kind: 'tar.xz',
    }
  }
  if (platform === 'win32' && arch === 'x64') {
    return { file: 'ffmpeg-master-latest-win64-gpl.zip', kind: 'zip' }
  }
  if (platform === 'darwin' && arch === 'arm64') {
    return {
      file: 'ffmpeg-master-latest-macosarm64-gpl.tar.xz',
      kind: 'tar.xz',
    }
  }
  if (platform === 'darwin') {
    return {
      file: 'ffmpeg-master-latest-macos64-gpl.tar.xz',
      kind: 'tar.xz',
    }
  }
  return null
}

async function downloadToFile(url, dest) {
  const res = await fetch(url, { redirect: 'follow' })
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`)
  }
  const buf = Buffer.from(await res.arrayBuffer())
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.writeFileSync(dest, buf)
}

function findBinariesUnder(dir, names, found = {}) {
  if (!fs.existsSync(dir)) return found
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name)
    if (ent.isDirectory()) {
      findBinariesUnder(full, names, found)
    } else if (names.includes(ent.name) && !found[ent.name]) {
      found[ent.name] = full
    }
  }
  return found
}

function installFromPaths(sources) {
  fs.mkdirSync(BIN_DIR, { recursive: true })
  for (const name of ['ffmpeg', 'ffprobe']) {
    const src = sources[name]
    if (!src) continue
    const dest = cachedBin(name)
    fs.copyFileSync(src, dest)
    if (process.platform !== 'win32') {
      fs.chmodSync(dest, 0o755)
    }
  }
}

function extractArchive(archivePath, kind, extractRoot) {
  fs.mkdirSync(extractRoot, { recursive: true })
  if (kind === 'tar.xz') {
    const r = spawnSync('tar', ['-xJf', archivePath, '-C', extractRoot], {
      encoding: 'utf8',
      timeout: 600_000,
    })
    if (r.status !== 0) {
      throw new Error(r.stderr || r.stdout || 'tar extract failed')
    }
    return
  }
  if (kind === 'zip') {
    const r = spawnSync('unzip', ['-o', archivePath, '-d', extractRoot], {
      encoding: 'utf8',
      timeout: 600_000,
    })
    if (r.status !== 0) {
      throw new Error(r.stderr || r.stdout || 'unzip failed')
    }
    return
  }
  throw new Error(`Unsupported archive kind: ${kind}`)
}

async function downloadAndInstall() {
  const spec = platformDownload()
  if (!spec) {
    throw new Error(
      `No prebuilt FFmpeg download for ${process.platform}/${process.arch}`,
    )
  }
  const url = `${RELEASE_BASE}/${spec.file}`
  const cacheDir = path.join(BIN_DIR, '_cache')
  fs.mkdirSync(cacheDir, { recursive: true })
  const archivePath = path.join(cacheDir, spec.file)
  console.log('[ffmpeg] Downloading static build…', url)
  await downloadToFile(url, archivePath)
  const extractRoot = path.join(cacheDir, 'extract')
  fs.rmSync(extractRoot, { recursive: true, force: true })
  extractArchive(archivePath, spec.kind, extractRoot)
  const found = findBinariesUnder(extractRoot, ['ffmpeg', 'ffprobe'])
  if (!found.ffmpeg || !found.ffprobe) {
    throw new Error('Archive did not contain ffmpeg and ffprobe binaries')
  }
  installFromPaths(found)
  console.log('[ffmpeg] Installed to', BIN_DIR)
}

function resolveCached() {
  const ffmpeg = cachedBin('ffmpeg')
  const ffprobe = cachedBin('ffprobe')
  if (commandWorks(ffmpeg) && commandWorks(ffprobe)) {
    return { ffmpeg, ffprobe, source: 'bundled' }
  }
  return null
}

/**
 * Ensures ffmpeg/ffprobe are available. Uses PATH when present; otherwise downloads
 * BtbN static builds into project `.ffmpeg-bin/` (once per machine).
 */
export async function ensureFfmpegTools() {
    alog('ffmpeg', 'ensureFfmpegTools start', { platform: process.platform, binDir: BIN_DIR })
    if (pathCommandWorks('ffmpeg') && pathCommandWorks('ffprobe')) {
      console.log('[ffmpeg] Using ffmpeg and ffprobe from PATH')
      alog('ffmpeg', 'using PATH binaries', { ffmpeg: 'ffmpeg', ffprobe: 'ffprobe' })
      return { ffmpeg: 'ffmpeg', ffprobe: 'ffprobe', source: 'path' }
    }
  
    const cached = resolveCached()
    if (cached) {
      console.log('[ffmpeg] Using bundled binaries in .ffmpeg-bin')
      alog('ffmpeg', 'using bundled cache', cached)
      return cached
    }
  
    try {
      alog('ffmpeg', 'downloading static build…', { releaseBase: RELEASE_BASE })
      await downloadAndInstall()
    } catch (err) {
      alogErr('ffmpeg', 'auto-download failed', err)
      console.error(
        '[ffmpeg] Auto-download failed:',
        err?.message || err,
      )
    console.error(
      '[ffmpeg] Install ffmpeg on PATH or retry after fixing network/disk.',
    )
    return { ffmpeg: 'ffmpeg', ffprobe: 'ffprobe', source: 'missing' }
  }

  const after = resolveCached()
  if (after) return after

  console.error('[ffmpeg] Download finished but binaries are not runnable')
  return { ffmpeg: 'ffmpeg', ffprobe: 'ffprobe', source: 'missing' }
}
