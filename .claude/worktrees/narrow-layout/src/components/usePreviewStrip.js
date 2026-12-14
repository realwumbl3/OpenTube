import { useCallback, useEffect, useRef, useState } from 'react'
import { ensurePreviewStrip } from '../api'

export const DEFAULT_FILMSTRIP_SEGMENTS = 10

const MAX_NETWORK_RETRIES = 3

function preloadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => resolve()
    img.onerror = () => reject(new Error('preview strip image failed to load'))
    img.src = url
  })
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

/**
 * Lazily resolves the seek-bar preview sprite for a video.
 *
 * Nothing is fetched until `request()` is called (first hover / focus / scrub).
 * status: 'idle' → 'loading' → 'ready' | 'unavailable'.
 * The sprite image is preloaded so the thumbnail never flashes blank, and any
 * failure (no source, ffmpeg error, broken image) degrades to 'unavailable'
 * so the caller can fall back to a timestamp-only tooltip.
 */
export default function usePreviewStrip({
  videoId,
  isLive = false,
  initialUrl = null,
  initialSegments = DEFAULT_FILMSTRIP_SEGMENTS,
}) {
  const sourceKey = `${videoId || ''}|${initialUrl || ''}|${initialSegments || ''}`
  const fallback = {
    key: sourceKey,
    status: 'idle',
    url: null,
    segments: initialSegments || DEFAULT_FILMSTRIP_SEGMENTS,
  }
  const [state, setState] = useState(fallback)
  // Derive instead of syncing in an effect: a new video/strip resets to idle.
  const current = state.key === sourceKey ? state : fallback

  const requestedKeyRef = useRef(null)
  const abortRef = useRef(null)

  useEffect(
    () => () => {
      abortRef.current?.abort()
      abortRef.current = null
    },
    [sourceKey],
  )

  const request = useCallback(() => {
    if (isLive || requestedKeyRef.current === sourceKey) return
    requestedKeyRef.current = sourceKey
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    const { signal } = controller

    const update = (patch) => {
      if (signal.aborted) return
      setState({
        key: sourceKey,
        url: null,
        segments: initialSegments || DEFAULT_FILMSTRIP_SEGMENTS,
        ...patch,
      })
    }

    const fromApi = async () => {
      if (!videoId) throw new Error('no video id')
      for (let attempt = 0; ; attempt += 1) {
        try {
          const data = await ensurePreviewStrip(videoId, { signal })
          if (data?.ready && data.url) {
            return { url: data.url, segments: data.segments }
          }
          throw Object.assign(new Error(data?.reason || 'unavailable'), { final: true })
        } catch (err) {
          // 4xx / 503 / explicit "not ready" are final; only retry flaky network.
          const retryable =
            !err.final && (!err.status || err.status === 408 || err.status === 502)
          if (signal.aborted || !retryable || attempt >= MAX_NETWORK_RETRIES) throw err
          await wait(1000 * 2 ** attempt)
        }
      }
    }

    update({ status: 'loading' })
    ;(async () => {
      let url = initialUrl
      let segments = initialSegments
      let staleUrl = null
      try {
        if (url) {
          try {
            await preloadImage(url)
          } catch {
            // Stored path may be stale (file removed) — ask the server to rebuild it.
            staleUrl = url
            url = null
          }
        }
        if (!url) {
          const res = await fromApi()
          url = res.url
          segments = res.segments || segments
          // A rebuilt sprite keeps the same path; bust the cached failed load.
          if (url === staleUrl) url += `${url.includes('?') ? '&' : '?'}v=${Date.now()}`
          await preloadImage(url)
        }
        update({
          status: 'ready',
          url,
          segments: segments || DEFAULT_FILMSTRIP_SEGMENTS,
        })
      } catch {
        update({ status: 'unavailable' })
      }
    })()
  }, [isLive, sourceKey, videoId, initialUrl, initialSegments])

  return {
    status: isLive ? 'unavailable' : current.status,
    url: current.url,
    segments: Math.max(1, current.segments || DEFAULT_FILMSTRIP_SEGMENTS),
    request,
  }
}
