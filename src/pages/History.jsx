import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Layout from '../components/Layout'
import { getWatchHistory } from '../api'
import { useAuth } from '../context/AuthContext'
import { formatRelativeTime, formatTimestamp } from '../utils/format'

export default function History() {
  const { user } = useAuth()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    if (!user) {
      setItems([])
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    getWatchHistory()
      .then((data) => {
        if (cancelled) return
        setItems(data.history || [])
        setError('')
      })
      .catch((err) => {
        if (cancelled) return
        setItems([])
        setError(err?.message || 'Could not load your history.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [user, reloadKey])

  if (!user) {
    return (
      <Layout>
        <div className="empty-state">
          <h2>Watch history</h2>
          <p>Sign in to keep track of videos you have watched.</p>
        </div>
      </Layout>
    )
  }

  return (
    <Layout>
      <header className="page-head">
        <h1>Watch history</h1>
        <p className="stats">Videos you watched recently, with when you last viewed them</p>
      </header>
      {loading ? (
        <p className="empty-state" role="status">Loading your history…</p>
      ) : error ? (
        <div className="empty-state" role="alert">
          <h2>Couldn’t load watch history</h2>
          <p>{error}</p>
          <button type="button" className="btn-primary" onClick={() => setReloadKey((k) => k + 1)}>
            Try again
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="empty-state">
          <h2>No watch history</h2>
          <p>Open a video while signed in and it will show up here.</p>
          <Link className="text-link" to="/">
            Find something to watch
          </Link>
        </div>
      ) : (
        <ul className="history-list">
          {items.map((entry) => (
            <li key={`${entry.video.id}-${entry.watchedAt}`} className="history-item">
              <Link
                to={`/watch/${entry.video.id}${
                  entry.positionSec > 0 ? `?t=${Math.floor(entry.positionSec)}` : ''
                }`}
                className="history-item__link"
              >
                <div className="thumb-wrap thumb-wrap--compact">
                  {entry.video.thumb ? (
                    <img src={entry.video.thumb} alt="" className="thumb" loading="lazy" />
                  ) : (
                    <div className="thumb thumb-placeholder" />
                  )}
                </div>
                <div className="history-item__meta">
                  <h3 className="title">{entry.video.title}</h3>
                  <p className="channel">{entry.video.channel}</p>
                  <p className="stats">
                    Watched {formatRelativeTime(entry.watchedAt)}
                    {entry.positionSec > 0
                      ? ` · resume at ${formatTimestamp(entry.positionSec)}`
                      : ''}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Layout>
  )
}
