import { useCallback, useEffect, useRef, useState } from 'react'
import './cv-filmstrip.css'
import { ensurePreviewStrip as fetchPreviewStrip } from '../api'
import {
  IconDefaultView,
  IconFullscreen,
  IconFullscreenExit,
  IconPause,
  IconPauseRound,
  IconPlay,
  IconPlayRound,
  IconSettings,
  IconTheater,
  IconVolume,
  IconVolumeMute,
} from './Icons'

const DEFAULT_FILMSTRIP_SEGMENTS = 10
const FILMSTRIP_THUMB_PX = 160

function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '0:00'
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = Math.floor(sec % 60)
  if (h > 0) {
    return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
  }
  return `${m}:${s.toString().padStart(2, '0')}`
}

/** Picks 720 / 480 / 360 from Network Information API downlink (Mbps) when quality is auto. */
export function resolvePlaybackQuality(quality, qualities = []) {
  if (quality !== 'auto') return quality
  const labels = qualities.map((s) => s.label)
  if (!labels.length) return quality
  const downlink =
    typeof navigator !== 'undefined' ? navigator.connection?.downlink : undefined
  if (typeof downlink === 'number') {
    if (downlink >= 5 && labels.includes('720')) return '720'
    if (downlink >= 1.5 && labels.includes('480')) return '480'
    if (labels.includes('360')) return '360'
  }
  if (labels.includes('720')) return '720'
  return labels[0]
}

export default function CustomVideoPlayer({
  src,
  poster,
  videoId = null,
  previewStrip = null,
  previewStripSegments = DEFAULT_FILMSTRIP_SEGMENTS,
  qualities = [],
  quality,
  onQualityChange,
  theater,
  onTheaterChange,
  onTimeUpdate,
  seekTo,
  seekTrigger = 0,
  isLive = false,
  partyRole = null,
  partyPlayback = null,
  onPartyPlaybackAction,
  className = '',
}) {
    const onTimeUpdateRef = useRef(onTimeUpdate)
    onTimeUpdateRef.current = onTimeUpdate
    const containerRef = useRef(null)
  const videoRef = useRef(null)
  const hideTimerRef = useRef(null)
  const settingsRef = useRef(null)
  const seekWrapRef = useRef(null)
  const pendingTimeRef = useRef(null)
  const resumePlayRef = useRef(false)
  const partySeqRef = useRef(0)
  const partyApplyingRef = useRef(false)
  const playbackFlashTimerRef = useRef(null)

  const [playing, setPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [buffered, setBuffered] = useState(0)
  const [volume, setVolume] = useState(1)
  const [muted, setMuted] = useState(false)
  const [controlsVisible, setControlsVisible] = useState(true)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsPanel, setSettingsPanel] = useState('main')
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [seeking, setSeeking] = useState(false)
  const [filmstrip, setFilmstrip] = useState(null)
  const [activeStripUrl, setActiveStripUrl] = useState(previewStrip || null)
  const [stripSegments, setStripSegments] = useState(
    previewStripSegments || DEFAULT_FILMSTRIP_SEGMENTS,
  )
  const [stripLoading, setStripLoading] = useState(false)
  const [networkRev, setNetworkRev] = useState(0)
  /** Brief center play/pause badge after tap or control-bar toggle */
  const [playbackFlash, setPlaybackFlash] = useState(null)

  useEffect(() => {
    if (quality !== 'auto') return undefined
    const conn = navigator.connection
    if (!conn?.addEventListener) return undefined
    const onChange = () => setNetworkRev((n) => n + 1)
    conn.addEventListener('change', onChange)
    return () => conn.removeEventListener('change', onChange)
  }, [quality])

  useEffect(() => {
    setActiveStripUrl(previewStrip || null)
    setStripSegments(previewStripSegments || DEFAULT_FILMSTRIP_SEGMENTS)
  }, [previewStrip, previewStripSegments])

  useEffect(() => {
    if (isLive || !videoId || activeStripUrl) return undefined
    let cancelled = false
    let pollTimer

    const finish = (url, segments) => {
      if (cancelled) return
      setActiveStripUrl(url)
      setStripSegments(segments || DEFAULT_FILMSTRIP_SEGMENTS)
      setStripLoading(false)
    }

    setStripLoading(true)
    const poll = async () => {
      try {
        const data = await fetchPreviewStrip(videoId)
        if (cancelled) return
        if (data?.ready && data.url) {
          finish(data.url, data.segments)
          return
        }
        if (data?.reason === 'no_source' || data?.reason === 'live') {
          setStripLoading(false)
          return
        }
        pollTimer = setTimeout(poll, 2000)
      } catch {
        if (!cancelled) pollTimer = setTimeout(poll, 2500)
      }
    }
    poll()
    return () => {
      cancelled = true
      if (pollTimer) clearTimeout(pollTimer)
    }
  }, [videoId, isLive, activeStripUrl])

  const effectiveQuality = resolvePlaybackQuality(quality, qualities)
  void networkRev

  const showControls = useCallback(() => {
    setControlsVisible(true)
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current)
    hideTimerRef.current = setTimeout(() => {
      if (videoRef.current && !videoRef.current.paused && !settingsOpen) {
        setControlsVisible(false)
      }
    }, 2500)
  }, [settingsOpen])

  useEffect(() => {
    const v = videoRef.current
    if (!v) return
    const onPlay = () => setPlaying(true)
    const onPause = () => {
      setPlaying(false)
      setControlsVisible(true)
    }
    const onTimeUpdate = () => {
      if (!seeking) setCurrentTime(v.currentTime)
      onTimeUpdateRef.current?.(v.currentTime)
    }
    const onDurationChange = () => setDuration(v.duration || 0)
    const onVolumeChange = () => {
      setVolume(v.volume)
      setMuted(v.muted)
    }
    const onProgress = () => {
      const d = v.duration || 0
      if (v.buffered.length > 0 && d > 0) {
        setBuffered(v.buffered.end(v.buffered.length - 1))
      }
    }
    v.addEventListener('play', onPlay)
    v.addEventListener('pause', onPause)
    v.addEventListener('timeupdate', onTimeUpdate)
    v.addEventListener('durationchange', onDurationChange)
    v.addEventListener('volumechange', onVolumeChange)
    v.addEventListener('progress', onProgress)
    return () => {
      v.removeEventListener('play', onPlay)
      v.removeEventListener('pause', onPause)
      v.removeEventListener('timeupdate', onTimeUpdate)
      v.removeEventListener('durationchange', onDurationChange)
      v.removeEventListener('volumechange', onVolumeChange)
      v.removeEventListener('progress', onProgress)
    }
  }, [seeking, duration, src])

    useEffect(() => {
      if (seekTo == null || !Number.isFinite(seekTo)) return
      const v = videoRef.current
      if (!v) return
      v.currentTime = seekTo
      setCurrentTime(seekTo)
    }, [seekTo, seekTrigger])

    useEffect(() => {
    if (partyRole !== 'follower' || !partyPlayback?.seq) return
    if (partyPlayback.seq === partySeqRef.current) return
    partySeqRef.current = partyPlayback.seq
    const v = videoRef.current
    if (!v) return
    const elapsed = (Date.now() - partyPlayback.at) / 1000
    const target = partyPlayback.playing
      ? partyPlayback.currentTime + elapsed
      : partyPlayback.currentTime
    partyApplyingRef.current = true
    if (Math.abs(v.currentTime - target) > 0.35) {
      v.currentTime = target
      setCurrentTime(target)
    }
    if (partyPlayback.playing) {
      v.play().catch(() => {})
    } else {
      v.pause()
    }
    window.setTimeout(() => {
      partyApplyingRef.current = false
    }, 50)
    }, [partyRole, partyPlayback])

    useEffect(() => {
      const v = videoRef.current
      if (!v) return
      const t = pendingTimeRef.current
    if (t != null) {
      const wasPlaying = resumePlayRef.current
      const apply = () => {
        v.currentTime = t
        setCurrentTime(t)
        pendingTimeRef.current = null
        resumePlayRef.current = false
        if (wasPlaying) v.play().catch(() => {})
      }
      if (v.readyState >= 1) apply()
      else v.addEventListener('loadedmetadata', apply, { once: true })
    }
  }, [src])

  useEffect(() => {
    if (!settingsOpen) return
    function onPointerDown(e) {
      if (settingsRef.current && !settingsRef.current.contains(e.target)) {
        setSettingsOpen(false)
        setSettingsPanel('main')
      }
    }
    function onKey(e) {
      if (e.key === 'Escape') {
        if (settingsPanel !== 'main') setSettingsPanel('main')
        else setSettingsOpen(false)
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [settingsOpen, settingsPanel])

  useEffect(() => {
    const onFs = () => setIsFullscreen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', onFs)
    return () => document.removeEventListener('fullscreenchange', onFs)
  }, [])

  useEffect(() => {
    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current)
      if (playbackFlashTimerRef.current) clearTimeout(playbackFlashTimerRef.current)
    }
  }, [])

  function pulsePlaybackFlash(kind) {
    if (playbackFlashTimerRef.current) clearTimeout(playbackFlashTimerRef.current)
    setPlaybackFlash({ kind, tick: Date.now() })
    playbackFlashTimerRef.current = setTimeout(() => {
      setPlaybackFlash(null)
      playbackFlashTimerRef.current = null
    }, 720)
  }

  function togglePlay() {
    const v = videoRef.current
    if (!v) return
    const willPlay = v.paused
    if (willPlay) v.play()
    else v.pause()
    pulsePlaybackFlash(willPlay ? 'play' : 'pause')
    if (
      partyRole === 'host' &&
      onPartyPlaybackAction &&
      !partyApplyingRef.current
    ) {
      onPartyPlaybackAction({ playing: willPlay, currentTime: v.currentTime })
    }
  }

  const updateFilmstripFromRatio = useCallback(
    (ratio, seekBarWidth) => {
      if (!duration || duration <= 0) {
        setFilmstrip(null)
        return
      }
      const segments = Math.max(1, stripSegments)
      const clamped = Math.min(1, Math.max(0, ratio))
      const time = clamped * duration
      const segment =
        segments <= 1
          ? 0
          : Math.min(
              segments - 1,
              Math.floor(clamped * segments + 1e-6),
            )
      let displayPct = clamped * 100
      if (seekBarWidth > 0) {
        const halfPct = (FILMSTRIP_THUMB_PX / 2 / seekBarWidth) * 100
        displayPct = Math.min(100 - halfPct, Math.max(halfPct, displayPct))
      }
      setFilmstrip({ pct: displayPct, time, segment, segments })
    },
    [duration, stripSegments],
  )

  const updateFilmstrip = useCallback(
    (clientX) => {
      const wrap = seekWrapRef.current
      if (!wrap || !duration) {
        setFilmstrip(null)
        return
      }
      const rect = wrap.getBoundingClientRect()
      if (!rect.width) return
      const ratio = (clientX - rect.left) / rect.width
      updateFilmstripFromRatio(ratio, rect.width)
    },
    [duration, updateFilmstripFromRatio],
  )

  function onSeekInput(e) {
    const val = parseFloat(e.target.value)
    setCurrentTime(val)
    if (duration > 0) {
      const wrap = seekWrapRef.current
      const width = wrap?.getBoundingClientRect().width || 0
      updateFilmstripFromRatio(val / duration, width)
    }
  }

  function onSeekCommit(e) {
    setFilmstrip(null)
    if (partyRole === 'follower') {
      setSeeking(false)
      return
    }
    const val = parseFloat(e.target.value)
    const v = videoRef.current
    if (v) v.currentTime = val
    setCurrentTime(val)
    setSeeking(false)
    showControls()
    if (partyRole === 'host' && onPartyPlaybackAction) {
      onPartyPlaybackAction({ playing: !v?.paused, currentTime: val })
    }
  }

  function toggleMute() {
    const v = videoRef.current
    if (!v) return
    v.muted = !v.muted
  }

  function onVolumeInput(e) {
    const val = parseFloat(e.target.value)
    const v = videoRef.current
    if (!v) return
    v.volume = val
    v.muted = val === 0
  }

  async function toggleFullscreen() {
    const el = containerRef.current
    if (!el) return
    if (!document.fullscreenElement) {
      await el.requestFullscreen?.()
    } else {
      await document.exitFullscreen?.()
    }
  }

  const progress = duration > 0 ? (currentTime / duration) * 100 : 0
  const bufferPct = duration > 0 ? Math.min(100, (buffered / duration) * 100) : 0

  return (
    <div
      ref={containerRef}
      className={`cv-player${controlsVisible || !playing ? ' cv-player--controls-visible' : ''}${
            settingsOpen ? ' cv-player--menu-open' : ''
          }${isLive ? ' cv-player--live' : ''}${className ? ` ${className}` : ''}`}
      onMouseMove={showControls}
      onMouseLeave={() => {
        if (playing && !settingsOpen) setControlsVisible(false)
      }}
    >
      <button
        type="button"
        className="cv-player__tap"
        aria-label={playing ? 'Pause' : 'Play'}
        onClick={togglePlay}
      />

      <video
        ref={videoRef}
        key={src}
        className="cv-player__video"
        playsInline
        loop={isLive}
        poster={poster || undefined}
        src={src}
      />

      {isLive ? (
        <div className="cv-player__live-badge" aria-label="Live">
          LIVE
        </div>
      ) : null}

      <div className="cv-player__center-hit" aria-hidden>
        {playbackFlash ? (
          <div
            key={playbackFlash.tick}
            className={`cv-player__playback-badge cv-player__playback-badge--${playbackFlash.kind}`}
          >
            <span className="cv-player__playback-badge-ring" />
            <span className="cv-player__playback-badge-icon">
              {playbackFlash.kind === 'play' ? <IconPlayRound /> : <IconPauseRound />}
            </span>
          </div>
        ) : null}
        {!playing && !playbackFlash ? (
          <button
            type="button"
            className="cv-player__big-play cv-player__big-play--idle"
            aria-label="Play"
            onClick={togglePlay}
          >
            <span className="cv-player__playback-badge-ring" aria-hidden />
            <span className="cv-player__playback-badge-icon cv-player__playback-badge-icon--idle">
              <IconPlayRound />
            </span>
            </button>
        ) : null}
      </div>

      <div className="cv-player__gradient" aria-hidden />

      <div className="cv-player__controls">
        {!isLive ? (
          <div
            ref={seekWrapRef}
            className="cv-player__seek-wrap"
            onMouseMove={(e) => updateFilmstrip(e.clientX)}
            onMouseLeave={() => {
              if (!seeking) setFilmstrip(null)
            }}
          >
            {filmstrip ? (
              <div
                className={`cv-filmstrip${
                  stripLoading && !activeStripUrl ? ' cv-filmstrip--loading' : ''
                }`}
                style={{ left: `${filmstrip.pct}%` }}
                aria-hidden
              >
                <div
                  className="cv-filmstrip__thumb"
                  style={
                    activeStripUrl
                      ? {
                          backgroundImage: `url(${activeStripUrl})`,
                          backgroundSize: `${(filmstrip.segments || stripSegments) * 100}% 100%`,
                          backgroundPosition: `${
                            (filmstrip.segments || stripSegments) <= 1
                              ? 0
                              : (filmstrip.segment /
                                  ((filmstrip.segments || stripSegments) - 1)) *
                                100
                          }% 0`,
                        }
                      : undefined
                  }
                >
                  {stripLoading && !activeStripUrl ? (
                    <span className="cv-filmstrip__thumb-loading" aria-hidden />
                  ) : null}
                </div>
                <span className="cv-filmstrip__time">{formatTime(filmstrip.time)}</span>
              </div>
            ) : null}
            <div className="cv-player__seek-buffer" style={{ width: `${bufferPct}%` }} />
            <div className="cv-player__seek-played" style={{ width: `${progress}%` }} />
            <input
              type="range"
              className="cv-player__seek"
              min={0}
              max={duration || 0}
              step={0.1}
              value={currentTime}
              onChange={onSeekInput}
              onMouseDown={(e) => {
                if (partyRole !== 'follower') {
                  setSeeking(true)
                  updateFilmstrip(e.clientX)
                }
              }}
              onMouseUp={onSeekCommit}
              onTouchStart={() => {
                if (partyRole !== 'follower') setSeeking(true)
              }}
              onTouchEnd={onSeekCommit}
              onTouchMove={(e) => {
                const touch = e.touches[0]
                if (touch) updateFilmstrip(touch.clientX)
              }}
              disabled={partyRole === 'follower'}
              aria-label="Seek"
            />
          </div>
        ) : null}

        <div className="cv-player__bar">
          <div className="cv-player__left">
            <button type="button" className="cv-player__btn" onClick={togglePlay} aria-label={playing ? 'Pause' : 'Play'}>
              {playing ? <IconPause /> : <IconPlay />}
            </button>

            <VolumeControl
              volume={volume}
              muted={muted}
              onVolumeInput={onVolumeInput}
              toggleMute={toggleMute}
            />

            <span className="cv-player__time">
              {isLive ? (
                <span className="cv-player__time-live">Live</span>
              ) : (
                <>
                  {formatTime(currentTime)} / {formatTime(duration)}
                </>
              )}
            </span>
          </div>

          <div className="cv-player__right">
            <div className="cv-player__settings" ref={settingsRef}>
              <button
                type="button"
                className={`cv-player__btn${settingsOpen ? ' is-active' : ''}`}
                aria-expanded={settingsOpen}
                aria-haspopup="menu"
                aria-label="Settings"
                onClick={() => {
                  setSettingsOpen((o) => !o)
                  setSettingsPanel('main')
                  showControls()
                }}
              >
                <IconSettings />
              </button>

              {settingsOpen ? (
                <div className="cv-player__menu" role="menu">
                  {settingsPanel === 'main' ? (
                    <ul className="cv-player__menu-list">
                      {qualities.length > 0 ? (
                        <li>
                          <button
                            type="button"
                            className="cv-player__menu-row"
                            onClick={() => setSettingsPanel('quality')}
                          >
                            <span>Quality</span>
                            <span className="cv-player__menu-value">
                              {quality === 'auto'
                                ? `Auto (${effectiveQuality}p)`
                                : `${quality}p`}
                            </span>
                          </button>
                        </li>
                      ) : null}
                      <li>
                        <button
                          type="button"
                          className="cv-player__menu-row"
                          onClick={() => setSettingsPanel('appearance')}
                        >
                          <span>Appearance</span>
                        </button>
                      </li>
                    </ul>
                  ) : settingsPanel === 'quality' ? (
                    <div className="cv-player__submenu">
                      <button
                        type="button"
                        className="cv-player__menu-back"
                        onClick={() => setSettingsPanel('main')}
                      >
                        Quality
                      </button>
                      <ul className="cv-player__menu-list">
                        <li key="auto">
                          <button
                            type="button"
                            role="menuitemradio"
                            aria-checked={quality === 'auto'}
                            className={`cv-player__menu-item${quality === 'auto' ? ' is-active' : ''}`}
                            onClick={() => {
                              const v = videoRef.current
                              pendingTimeRef.current = v?.currentTime ?? 0
                              resumePlayRef.current = !!(v && !v.paused)
                              onQualityChange?.('auto')
                              setSettingsPanel('main')
                            }}
                          >
                            <span>Auto</span>
                            {quality === 'auto' ? <span className="cv-player__check">✓</span> : null}
                          </button>
                        </li>
                        {qualities.map((s) => (
                          <li key={s.label}>
                            <button
                              type="button"
                              role="menuitemradio"
                              aria-checked={
                                quality === 'auto'
                                  ? effectiveQuality === s.label
                                  : quality === s.label
                              }
                              className={`cv-player__menu-item${
                                (quality === 'auto' ? effectiveQuality === s.label : quality === s.label)
                                  ? ' is-active'
                                  : ''
                              }`}
                              onClick={() => {
                                const v = videoRef.current
                                pendingTimeRef.current = v?.currentTime ?? 0
                                resumePlayRef.current = !!(v && !v.paused)
                                onQualityChange?.(s.label)
                                setSettingsPanel('main')
                              }}
                            >
                              <span>{s.label}p</span>
                              {quality === s.label ? <span className="cv-player__check">✓</span> : null}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <div className="cv-player__submenu">
                      <button
                        type="button"
                        className="cv-player__menu-back"
                        onClick={() => setSettingsPanel('main')}
                      >
                        Appearance
                      </button>
                      <ul className="cv-player__menu-list">
                        <li>
                          <button
                            type="button"
                            className="cv-player__menu-item"
                            onClick={() => {
                              onTheaterChange?.(true)
                              setSettingsPanel('main')
                            }}
                          >
                            <IconTheater />
                            <span>Theater mode</span>
                            {theater ? <span className="cv-player__check">✓</span> : null}
                          </button>
                        </li>
                        <li>
                          <button
                            type="button"
                            className="cv-player__menu-item"
                            onClick={() => {
                              onTheaterChange?.(false)
                              setSettingsPanel('main')
                            }}
                          >
                            <IconDefaultView />
                            <span>Default view</span>
                            {!theater ? <span className="cv-player__check">✓</span> : null}
                          </button>
                        </li>
                      </ul>
                    </div>
                  )}
                </div>
              ) : null}
            </div>

            {!theater ? (
              <button
                type="button"
                className="cv-player__btn"
                onClick={() => {
                  onTheaterChange?.(true)
                  showControls()
                }}
                aria-label="Theater mode"
              >
                <IconTheater />
              </button>
            ) : (
              <button
                type="button"
                className="cv-player__btn"
                onClick={() => {
                  onTheaterChange?.(false)
                  showControls()
                }}
                aria-label="Default view"
              >
                <IconDefaultView />
              </button>
            )}

            <button
              type="button"
              className="cv-player__btn"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            >
              {isFullscreen ? <IconFullscreenExit /> : <IconFullscreen />}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function VolumeControl({ volume, muted, onVolumeInput, toggleMute }) {
  const [hover, setHover] = useState(false)
  const displayVol = muted ? 0 : volume

  return (
    <div
      className={`cv-player__volume${hover ? ' cv-player__volume--open' : ''}`}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <button type="button" className="cv-player__btn" onClick={toggleMute} aria-label={muted ? 'Unmute' : 'Mute'}>
        {muted || volume === 0 ? <IconVolumeMute /> : <IconVolume />}
      </button>
      <div className="cv-player__volume-slider-wrap">
        <input
          type="range"
          className="cv-player__volume-slider"
          min={0}
          max={1}
          step={0.05}
          value={displayVol}
          onChange={onVolumeInput}
          aria-label="Volume"
        />
      </div>
    </div>
  )
}
