import { useEffect, useState } from 'react'
import './ChannelUploadCountdown.css'

function splitDuration(ms) {
  const total = Math.max(0, Math.floor(ms / 1000))
  return {
    days: Math.floor(total / 86400),
    hours: Math.floor((total % 86400) / 3600),
    minutes: Math.floor((total % 3600) / 60),
    seconds: total % 60,
  }
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

/**
 * Coarse, screen-reader friendly phrase. Changes at most once a minute so the
 * live region doesn't announce every second.
 */
function spokenRemaining({ days, hours, minutes }) {
  if (days) return `${plural(days, 'day')}, ${plural(hours, 'hour')}`
  if (hours) return `${plural(hours, 'hour')}, ${plural(minutes, 'minute')}`
  if (minutes) return plural(minutes, 'minute')
  return 'less than a minute'
}

/** Milliseconds until targetIso, or null when unset, invalid or past due. */
function useCountdown(targetIso) {
  const targetMs = targetIso ? new Date(targetIso).getTime() : NaN
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (Number.isNaN(targetMs) || targetMs <= Date.now()) return undefined
    const id = window.setInterval(() => {
      const t = Date.now()
      setNow(t)
      if (t >= targetMs) window.clearInterval(id)
    }, 1000)
    return () => window.clearInterval(id)
  }, [targetMs])

  if (Number.isNaN(targetMs)) return null
  const remaining = targetMs - now
  return remaining > 0 ? remaining : null
}

const pad = (n) => String(n).padStart(2, '0')

export default function ChannelUploadCountdown({ targetIso, channelName }) {
  const remainingMs = useCountdown(targetIso)
  if (remainingMs == null) return null

  const parts = splitDuration(remainingMs)
  const segments = [
    ...(parts.days ? [{ key: 'd', value: String(parts.days), label: parts.days === 1 ? 'day' : 'days' }] : []),
    { key: 'h', value: pad(parts.hours), label: 'hrs' },
    { key: 'm', value: pad(parts.minutes), label: 'min' },
    { key: 's', value: pad(parts.seconds), label: 'sec' },
  ]
  const target = new Date(targetIso)
  const whenLabel = target.toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })

  return (
    <section className="channel-upload-countdown" aria-labelledby="channel-upload-countdown-label">
      <div className="channel-upload-countdown__text">
        <p id="channel-upload-countdown-label" className="channel-upload-countdown__label">
          <span className="channel-upload-countdown__dot" aria-hidden="true" />
          Next upload{channelName ? ` from ${channelName}` : ''}
        </p>
        <p className="channel-upload-countdown__at">
          <time dateTime={target.toISOString()}>{whenLabel}</time>
        </p>
      </div>

      {/* Visual ticking timer: hidden from AT so it isn't read every second. */}
      <div className="channel-upload-countdown__timer" aria-hidden="true">
        {segments.map((s) => (
          <span key={s.key} className="channel-upload-countdown__seg">
            <span className="channel-upload-countdown__value">{s.value}</span>
            <span className="channel-upload-countdown__unit">{s.label}</span>
          </span>
        ))}
      </div>

      {/* Polite live region with minute-level granularity. */}
      <p className="visually-hidden" role="timer" aria-live="polite" aria-atomic="true">
        Next upload in {spokenRemaining(parts)}
      </p>
    </section>
  )
}
