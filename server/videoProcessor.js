import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import {
  storageDir,
  upsertVariant,
  setVideoReady,
  setVideoFailed,
  setPreviewStripPath,
  getVideoById,
  root,
} from './store.js'
import { alog, alogErr, isAggressiveLog } from './aggressiveLog.js'

let ffmpegBin = 'ffmpeg'
let ffprobeBin = 'ffprobe'

export function configureFfmpegPaths({ ffmpeg, ffprobe } = {}) {
  if (ffmpeg) ffmpegBin = ffmpeg
  if (ffprobe) ffprobeBin = ffprobe
}

function runFfmpeg(args, context = {}) {
  return new Promise((resolve, reject) => {
    alog('ffmpeg', 'spawn', {
      ...context,
      bin: ffmpegBin,
      args,
    })
    const proc = spawn(ffmpegBin, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let err = ''
    proc.stderr.on('data', (d) => {
      const chunk = d.toString()
      err += chunk
      if (isAggressiveLog()) {
        for (const line of chunk.split(/\r?\n/)) {
          const t = line.trim()
          if (t) alog('ffmpeg', 'stderr', { ...context, line: t })
        }
      }
    })
    proc.on('error', (spawnErr) => {
      alogErr('ffmpeg', 'spawn error', { ...context, spawnErr })
      reject(spawnErr)
    })
    proc.on('close', (code) => {
      alog('ffmpeg', 'exit', { ...context, code, stderrTail: err.slice(-400) })
      if (code === 0) resolve()
      else reject(new Error(err.slice(-800) || `ffmpeg exited ${code}`))
    })
  })
}

export const PREVIEW_STRIP_SEGMENTS = 10
const PREVIEW_TILE_W = 160
const PREVIEW_TILE_H = 90
const VARIANT_FILE_NAMES = ['360.mp4', '720.mp4']
const stripJobs = new Map()

function resolveOriginalFile(videoId) {
  const dir = path.join(storageDir, videoId)
  if (!fs.existsSync(dir)) return null
  const entries = fs.readdirSync(dir).filter((f) => f.startsWith('original'))
  if (entries.length) return path.join(dir, entries[0])
  const fallback = path.join(dir, 'original')
  return fs.existsSync(fallback) ? fallback : null
}

export function cleanupPartialVariants(videoId) {
  const dir = path.join(storageDir, videoId)
  if (!fs.existsSync(dir)) return
  for (const name of VARIANT_FILE_NAMES) {
    const filePath = path.join(dir, name)
    if (fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath)
      } catch {
        /* ignore unlink errors */
      }
    }
  }
}

async function probeDuration(inputPath, videoId) {
  return new Promise((resolve, reject) => {
    alog('ffmpeg', 'ffprobe start', { videoId, inputPath, bin: ffprobeBin })
    const proc = spawn(ffprobeBin, [
      '-v', 'error',
      '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1',
      inputPath,
    ])
    let out = ''
    proc.stdout.on('data', (d) => { out += d.toString() })
    proc.on('error', (spawnErr) => {
      alogErr('ffmpeg', 'ffprobe spawn error', { videoId, spawnErr })
      reject(spawnErr)
    })
    proc.on('close', (code) => {
      const sec = Math.floor(parseFloat(out.trim()) || 0)
      alog('ffmpeg', 'ffprobe done', { videoId, code, durationSec: sec, raw: out.trim() })
      resolve(sec)
    })
  })
}

export async function processVideo(videoId) {
  alog('process', 'processVideo start', { videoId, ffmpegBin, ffprobeBin })
  const dir = path.join(storageDir, videoId)
  const original = path.join(dir, 'original')
  const entries = fs.readdirSync(dir).filter((f) => f.startsWith('original'))
  const originalFile = entries.length ? path.join(dir, entries[0]) : original
  alog('process', 'resolved original file', { videoId, originalFile, entries })
  if (!fs.existsSync(originalFile)) {
    alogErr('process', 'original missing', { videoId, dir })
    setVideoFailed(videoId)
    return
  }

  const thumb = path.join(dir, 'thumb.jpg')
  const variants = [
    { label: '360', height: 360, name: '360.mp4' },
    { label: '720', height: 720, name: '720.mp4' },
  ]

  try {
    await runFfmpeg(
      [
        '-y', '-i', originalFile, '-ss', '00:00:01', '-vframes', '1',
        '-vf', 'scale=640:-1', thumb,
      ],
      { videoId, step: 'thumb' },
    )

    const duration = await probeDuration(originalFile, videoId)
    const previewStrip = path.join(dir, 'preview-strip.jpg')
    await generatePreviewStripFile(originalFile, previewStrip, duration, videoId)

    upsertVariant(videoId, 'original', path.relative(root, originalFile), null, null)

    for (const v of variants) {
      const outPath = path.join(dir, v.name)
      alog('process', 'transcode variant', { videoId, label: v.label, outPath })
      await runFfmpeg(
        [
          '-y', '-i', originalFile,
          '-vf', `scale=-2:${v.height}`,
          '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23',
          '-c:a', 'aac', '-b:a', '128k',
          outPath,
        ],
        { videoId, step: `variant-${v.label}` },
      )
      upsertVariant(
        videoId,
        v.label,
        path.relative(root, outPath),
        -2,
        v.height
      )
    }

    setVideoReady(
      videoId,
      path.relative(root, thumb),
      duration,
      path.relative(root, previewStrip),
    )
    alog('process', 'processVideo complete', { videoId, duration })
  } catch (err) {
    cleanupPartialVariants(videoId)
    setVideoFailed(videoId)
    console.error('Video processing failed', videoId, err?.message || err)
    alogErr('process', 'processVideo failed', { videoId, err })
  }
}

async function generatePreviewStripFile(originalFile, outPath, durationSec, videoId) {
  const safeDuration = Math.max(1, durationSec || 1)
  const interval = Math.max(safeDuration / PREVIEW_STRIP_SEGMENTS, 0.25)
  const vf = [
    `fps=1/${interval.toFixed(4)}`,
    `scale=${PREVIEW_TILE_W}:${PREVIEW_TILE_H}:force_original_aspect_ratio=decrease`,
    `pad=${PREVIEW_TILE_W}:${PREVIEW_TILE_H}:(ow-iw)/2:(oh-ih)/2:black`,
    `tile=${PREVIEW_STRIP_SEGMENTS}x1`,
  ].join(',')
  await runFfmpeg(
    ['-y', '-i', originalFile, '-vf', vf, '-frames:v', '1', '-update', '1', outPath],
    { videoId, step: 'preview-strip' },
  )
}

export async function generatePreviewStrip(videoId) {
  const video = getVideoById(videoId)
  if (!video || video.status === 'live') {
    return { ok: false, reason: 'not_found' }
  }
  // processVideo writes the strip itself; don't race it or run ffmpeg on failed uploads.
  if (video.status !== 'ready') {
    return { ok: false, reason: 'not_ready' }
  }
  const dir = path.join(storageDir, videoId)
  const outPath = path.join(dir, 'preview-strip.jpg')
  if (fs.existsSync(outPath)) {
    const rel = path.relative(root, outPath)
    if (video.preview_strip_path !== rel) setPreviewStripPath(videoId, rel)
    return { ok: true, path: rel, segments: PREVIEW_STRIP_SEGMENTS }
  }
  const originalFile = resolveOriginalFile(videoId)
  if (!originalFile) {
    return { ok: false, reason: 'no_source' }
  }
  try {
    const duration =
      video.duration_sec || (await probeDuration(originalFile, videoId))
    await generatePreviewStripFile(originalFile, outPath, duration, videoId)
    const rel = path.relative(root, outPath)
    setPreviewStripPath(videoId, rel)
    return { ok: true, path: rel, segments: PREVIEW_STRIP_SEGMENTS }
  } catch (err) {
    alogErr('process', 'preview strip failed', { videoId, err })
    return { ok: false, reason: 'ffmpeg_error' }
  }
}

/** Failed ffmpeg runs are remembered briefly so hover retries don't respawn ffmpeg. */
const STRIP_FAILURE_TTL_MS = 5 * 60 * 1000
const stripFailures = new Map()

export function ensurePreviewStrip(videoId) {
  if (stripJobs.has(videoId)) return stripJobs.get(videoId)
  const failedAt = stripFailures.get(videoId)
  if (failedAt && Date.now() - failedAt < STRIP_FAILURE_TTL_MS) {
    return Promise.resolve({ ok: false, reason: 'ffmpeg_error', cached: true })
  }
  stripFailures.delete(videoId)
  const job = generatePreviewStrip(videoId)
    .then((result) => {
      if (!result.ok && result.reason === 'ffmpeg_error') {
        stripFailures.set(videoId, Date.now())
      }
      return result
    })
    .finally(() => {
      stripJobs.delete(videoId)
    })
  stripJobs.set(videoId, job)
  return job
}

export function formatDuration(seconds) {
  if (!seconds || seconds < 0) return '0:00'
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  return `${m}:${String(s).padStart(2, '0')}`
}
