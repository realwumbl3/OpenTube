import { useCallback, useEffect, useRef, useState } from 'react'
import {
  joinWatchParty,
  leaveWatchParty,
  pollWatchParty,
  postWatchPartyChat,
  pushWatchPartyPlayback,
} from '../api'
import { formatRelativeTime } from '../utils/format'

export function useWatchParty({ videoId, partyId, user, enabled }) {
  const [state, setState] = useState(null)
  const [error, setError] = useState('')
  const sinceRef = useRef(0)
  const pollTimer = useRef(0)
  const pollFailCount = useRef(0)
  const POLL_MS = 500
  const PERSISTENT_FAIL_AFTER = 3

  const partyRole = state?.youAreHost ? 'host' : state ? 'follower' : null

  useEffect(() => {
    if (!enabled || !partyId || !user) {
      setState(null)
      sinceRef.current = 0
      return undefined
    }

    let cancelled = false
    pollFailCount.current = 0

    async function bootstrap() {
      try {
        await joinWatchParty(partyId)
        const data = await pollWatchParty(partyId, sinceRef.current)
        if (cancelled) return
        sinceRef.current = data.lastEventId || 0
        setState(data)
        setError('')
      } catch (err) {
        if (!cancelled) setError(err.message || 'Could not join watch party')
      }
    }

    bootstrap()

    const schedulePoll = (delay) => {
      if (cancelled) return
      clearTimeout(pollTimer.current)
      pollTimer.current = window.setTimeout(tick, delay)
    }

    const tick = async () => {
      if (cancelled || !partyId) return
      try {
        const data = await pollWatchParty(partyId, sinceRef.current)
        if (cancelled) return
        sinceRef.current = data.lastEventId || sinceRef.current
        setState(data)
        pollFailCount.current = 0
        setError('')
        schedulePoll(POLL_MS)
      } catch (err) {
        if (cancelled) return
        pollFailCount.current += 1
        const msg = err.message || 'Could not sync watch party'
        if (pollFailCount.current >= PERSISTENT_FAIL_AFTER) {
          setError(`${msg} We'll keep trying.`)
        }
        const backoff = Math.min(POLL_MS * 2 ** pollFailCount.current, 8000)
        schedulePoll(backoff)
      }
    }
    schedulePoll(POLL_MS)

    return () => {
      cancelled = true
      clearTimeout(pollTimer.current)
      leaveWatchParty(partyId).catch(() => {})
    }
  }, [enabled, partyId, user?.id])

  const broadcastPlayback = useCallback(
    async (payload) => {
      if (!partyId || !state?.youAreHost) return
      try {
        const data = await pushWatchPartyPlayback(partyId, payload)
        if (data.playback) {
          setState((prev) =>
            prev
              ? {
                  ...prev,
                  playback: data.playback,
                }
              : prev
          )
        }
      } catch {
        /* ignore */
      }
    },
    [partyId, state?.youAreHost]
  )

  const sendChat = useCallback(
    async (text) => {
      if (!partyId) return
      try {
        await postWatchPartyChat(partyId, text)
        const data = await pollWatchParty(partyId, sinceRef.current)
        sinceRef.current = data.lastEventId || sinceRef.current
        setState(data)
        setError('')
      } catch (err) {
        setError(err.message || 'Could not send party message')
        throw err
      }
    },
    [partyId]
  )

  return { state, error, partyRole, broadcastPlayback, sendChat, setError }
}

export default function WatchPartyPanel({
  partyId,
  state,
  error,
  user,
  onStartParty,
  onLeaveParty,
  startBusy,
  canStart,
  onSendChat,
}) {
  const [chatText, setChatText] = useState('')
  const [chatBusy, setChatBusy] = useState(false)
  const chatEndRef = useRef(null)

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [state?.chat?.length])

  async function copyInvite() {
    if (!partyId) return
    const params = new URLSearchParams(window.location.search)
    params.set('party', partyId)
    const url = `${window.location.origin}${window.location.pathname}?${params}`
    try {
      await navigator.clipboard.writeText(url)
    } catch {
      /* ignore */
    }
  }

  async function submitChat(e) {
    e.preventDefault()
    const text = chatText.trim()
    if (!text || !partyId) return
    setChatBusy(true)
    try {
      if (onSendChat) await onSendChat(text)
      else await postWatchPartyChat(partyId, text)
      setChatText('')
    } catch {
      /* onSendChat / hook surfaces party error via error prop */
    } finally {
      setChatBusy(false)
    }
  }

  if (!partyId) {
    if (!canStart) return null
    return (
      <section className="watch-party" aria-label="Watch party">
        <h2 className="watch-party__title">Watch together</h2>
        <p className="watch-party__lead">Start a party to sync playback and chat in real time with friends.</p>
        <button
          type="button"
          className="btn-primary watch-party__start"
          disabled={startBusy || !user}
          onClick={onStartParty}
        >
          {startBusy ? 'Starting…' : user ? 'Start watch party' : 'Sign in to start a party'}
        </button>
      </section>
    )
  }

  return (
    <section className="watch-party watch-party--active" aria-label="Watch party">
      <header className="watch-party__head">
        <h2 className="watch-party__title">Watch party</h2>
        <span className="watch-party__live-dot" aria-hidden />
      </header>
      {error ? <p className="form-error watch-party__error">{error}</p> : null}
      <div className="watch-party__meta">
        <p className="watch-party__code">
          Code: <code>{partyId}</code>
        </p>
        <div className="watch-party__actions">
          <button type="button" className="text-btn" onClick={copyInvite}>
            Copy invite link
          </button>
          <button type="button" className="text-btn watch-party__leave" onClick={onLeaveParty}>
            Leave
          </button>
        </div>
      </div>
      {state?.youAreHost ? (
        <p className="watch-party__role">You control playback for everyone in this party.</p>
      ) : (
        <p className="watch-party__role">Playback syncs with the party host.</p>
      )}
      <ul className="watch-party__members" aria-label="Party members">
        {(state?.members || []).map((m) => (
          <li key={m.userId} className="watch-party__member">
            <span className="channel-avatar channel-letter watch-party__avatar">
              {m.displayName?.charAt(0)?.toUpperCase() || '?'}
            </span>
            <span>
              {m.displayName}
              {m.userId === state?.hostUserId ? ' (host)' : ''}
            </span>
          </li>
        ))}
      </ul>
      <div className="watch-party__chat" role="log" aria-live="polite" aria-relevant="additions">
        <ul className="watch-party__messages">
          {(state?.chat || []).map((msg) => (
            <li key={msg.id} className="watch-party__message">
              <span className="watch-party__message-author">{msg.displayName}</span>
              <span className="watch-party__message-time">{formatRelativeTime(msg.at)}</span>
              <p className="watch-party__message-text">{msg.text}</p>
            </li>
          ))}
          <li ref={chatEndRef} />
        </ul>
        <form className="watch-party__chat-form" onSubmit={submitChat}>
          <input
            type="text"
            className="watch-party__chat-input"
            placeholder={user ? 'Say something…' : 'Sign in to chat'}
            value={chatText}
            onChange={(e) => setChatText(e.target.value)}
            disabled={!user || chatBusy}
            maxLength={500}
          />
          <button type="submit" className="btn-primary" disabled={!user || chatBusy || !chatText.trim()}>
            Send
          </button>
        </form>
      </div>
    </section>
  )
}
