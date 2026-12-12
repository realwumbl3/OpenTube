import { useCallback, useEffect, useMemo, useState } from 'react'
import { formatTimestamp } from '../utils/format'

function normalizeSearchParams(searchParams) {
  if (searchParams instanceof URLSearchParams) {
    return new URLSearchParams(searchParams)
  }
  if (typeof searchParams === 'string') {
    return new URLSearchParams(searchParams)
  }
  return new URLSearchParams()
}

function buildQueryString(params, { includeTimestamp, currentTimeSec }) {
  const next = new URLSearchParams(params)
  if (includeTimestamp) {
    next.set('t', String(Math.floor(currentTimeSec)))
  } else {
    next.delete('t')
  }
  const qs = next.toString()
  return qs ? `?${qs}` : ''
}

export default function ShareModal({
  open,
  onClose,
  videoId,
  videoTitle,
  currentTimeSec,
  searchParams,
}) {
  const [includeTimestamp, setIncludeTimestamp] = useState(true)
  const [copied, setCopied] = useState(false)
  const [embedCopied, setEmbedCopied] = useState(false)

  const baseParams = useMemo(() => normalizeSearchParams(searchParams), [searchParams])

  useEffect(() => {
    if (!open) return
    setIncludeTimestamp(true)
    setCopied(false)
    setEmbedCopied(false)
  }, [open, videoId])

  const origin = typeof window !== 'undefined' ? window.location.origin : ''

  const sharePathQuery = useMemo(
    () => buildQueryString(baseParams, { includeTimestamp, currentTimeSec }),
    [baseParams, includeTimestamp, currentTimeSec]
  )

  const shareUrl = useMemo(
    () => `${origin}/watch/${videoId}${sharePathQuery}`,
    [origin, videoId, sharePathQuery]
  )

  const embedSnippet = useMemo(() => {
    const src = `${origin}/watch/${videoId}${sharePathQuery}`
    return `<iframe width="560" height="315" src="${src}" title="${String(videoTitle || '').replace(/"/g, '&quot;')}" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>`
  }, [origin, videoId, sharePathQuery, videoTitle])

  const copyText = useCallback(async (text, kind) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text)
      } else {
        window.prompt('Copy:', text)
      }
      if (kind === 'link') {
        setCopied(true)
        window.setTimeout(() => setCopied(false), 2000)
      } else {
        setEmbedCopied(true)
        window.setTimeout(() => setEmbedCopied(false), 2000)
      }
    } catch {
      /* ignore */
    }
  }, [])

  function openShareIntent(url) {
    window.open(url, '_blank', 'noopener,noreferrer')
  }

  function shareEmail() {
    const subject = encodeURIComponent(videoTitle || 'Watch this video')
    const body = encodeURIComponent(`Check out this video:\n\n${shareUrl}`)
    window.location.href = `mailto:?subject=${subject}&body=${body}`
  }

  function shareX() {
    const text = encodeURIComponent(videoTitle || '')
    const url = encodeURIComponent(shareUrl)
    openShareIntent(`https://twitter.com/intent/tweet?url=${url}&text=${text}`)
  }

  function shareReddit() {
    const title = encodeURIComponent(videoTitle || 'Watch this video')
    const url = encodeURIComponent(shareUrl)
    openShareIntent(`https://www.reddit.com/submit?url=${url}&title=${title}`)
  }

  if (!open) return null

  const timeLabel = formatTimestamp(currentTimeSec)

  return (
    <div className="share-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="share-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-modal-title"
        onClick={(ev) => ev.stopPropagation()}
      >
        <header className="share-modal__head">
          <h2 id="share-modal-title">Share</h2>
          <button type="button" className="text-btn" onClick={onClose}>
            Close
          </button>
        </header>

        <section className="share-modal__section">
          <label className="share-modal__label" htmlFor="share-modal-url">
            Link
          </label>
          <div className="share-modal__url-row">
            <input
              id="share-modal-url"
              className="share-modal__url-input"
              type="text"
              readOnly
              value={shareUrl}
              onFocus={(e) => e.target.select()}
            />
            <button
              type="button"
              className="creator-studio__btn creator-studio__btn--primary share-modal__copy-btn"
              onClick={() => copyText(shareUrl, 'link')}
            >
              {copied ? 'Copied!' : 'Copy link'}
            </button>
          </div>
          <label className="share-modal__toggle">
            <input
              type="checkbox"
              checked={includeTimestamp}
              onChange={(e) => setIncludeTimestamp(e.target.checked)}
            />
            <span className="share-modal__toggle-text">Start at current time</span>
            <span className="share-modal__toggle-time" aria-hidden>
              {timeLabel}
            </span>
          </label>
        </section>

        <section className="share-modal__section">
          <div className="share-modal__section-head">
            <h3 className="share-modal__subtitle">Embed</h3>
            <button
              type="button"
              className="text-btn share-modal__embed-copy"
              onClick={() => copyText(embedSnippet, 'embed')}
            >
              {embedCopied ? 'Copied!' : 'Copy embed'}
            </button>
          </div>
          <textarea
            className="share-modal__embed"
            readOnly
            rows={4}
            value={embedSnippet}
            onFocus={(e) => e.target.select()}
            aria-label="Embed code"
          />
        </section>

        <section className="share-modal__section">
          <h3 className="share-modal__subtitle">Share via</h3>
          <div className="share-modal__quick-row">
            <button type="button" className="share-modal__quick-btn" onClick={shareEmail}>
              Email
            </button>
            <button type="button" className="share-modal__quick-btn" onClick={shareX}>
              X
            </button>
            <button type="button" className="share-modal__quick-btn" onClick={shareReddit}>
              Reddit
            </button>
          </div>
        </section>
      </div>
    </div>
  )
}
