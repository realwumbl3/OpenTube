// Same origin in dev (Vite :3000 proxies /api and /media to Express :3001).
import { clog, clogErr } from './aggressiveLog'

const API = ''

const DEFAULT_TIMEOUT_MS = 30_000

export async function api(path, options = {}) {
  const { timeout = DEFAULT_TIMEOUT_MS, signal: userSignal, ...rest } = options
  const controller = new AbortController()
  let timedOut = false
  const timeoutId =
    timeout > 0
      ? setTimeout(() => {
          timedOut = true
          controller.abort()
        }, timeout)
      : null

  if (userSignal) {
    if (userSignal.aborted) controller.abort()
    else userSignal.addEventListener('abort', () => controller.abort(), { once: true })
  }

  const isForm = rest.body instanceof FormData
  clog('api', 'fetch start', {
    path,
    method: rest.method || 'GET',
    isForm,
    ...(isForm && rest.body
      ? {
          formKeys: [...rest.body.keys()],
          videoSize: rest.body.get('video')?.size,
          videoName: rest.body.get('video')?.name,
        }
      : {}),
  })
  const fetchStart = Date.now()
  try {
      const res = await fetch(`${API}${path}`, {
        credentials: 'include',
        ...rest,
        signal: controller.signal,
        headers: {
          ...(rest.body && !(rest.body instanceof FormData)
            ? { 'Content-Type': 'application/json' }
            : {}),
          ...rest.headers,
        },
      })
      const text = await res.text()
      let data = null
      try {
        data = text ? JSON.parse(text) : null
      } catch {
        data = text
      }
      clog('api', 'fetch finish', {
        path,
        status: res.status,
        ms: Date.now() - fetchStart,
        bodyPreview: typeof data === 'object' ? data : String(data).slice(0, 200),
      })
      if (!res.ok) {
        const err = new Error(data?.error || res.statusText)
        err.status = res.status
        err.data = data
        clogErr('api', 'fetch error response', { path, status: res.status, data })
        throw err
      }
      return data
    } catch (err) {
      if (err.name === 'AbortError') {
      const abortErr = new Error(timedOut ? 'Request timed out' : 'Request aborted')
      abortErr.status = timedOut ? 408 : 0
      throw abortErr
    }
    clogErr('api', 'fetch threw', { path, err })
    throw err
    } finally {
    if (timeoutId) clearTimeout(timeoutId)
    }
  }

export const getMe = () => api('/api/auth/me')
export const loginMagic = (token) =>
  api(`/api/auth/magic/${token}`, { method: 'POST' })
export const logout = () => api('/api/auth/logout', { method: 'POST' })
export const listSwitchableUsers = () => api('/api/auth/switchable')
export const switchAccount = (userId) => api(`/api/auth/switch/${userId}`, { method: 'POST' })
export const listVideos = (q) =>
  api(`/api/videos${q ? `?q=${encodeURIComponent(q)}` : ''}`)
export const getVideo = (id, { refresh } = {}) =>
  api(`/api/videos/${id}${refresh ? '?refresh=1' : ''}`)
/**
 * Ask the server for the seek-bar preview sprite, generating it on demand.
 * Resolves `{ ready, url, segments }` or `{ ready: false, reason }`; a 503 means
 * generation failed (the server negatively caches that for a few minutes).
 */
export const ensurePreviewStrip = (videoId, { signal } = {}) =>
  api(`/api/videos/${encodeURIComponent(videoId)}/preview-strip`, {
    timeout: 120_000,
    signal,
  })
export const relatedVideos = (id) =>
  api(`/api/videos/${encodeURIComponent(id)}/related`)
export const getComments = (id) => api(`/api/videos/${id}/comments`)
export const postComment = (id, body, parentId = null) =>
  api(`/api/videos/${id}/comments`, {
    method: 'POST',
    body: JSON.stringify({ body, parentId }),
  })
export const voteComment = (commentId, direction) =>
  api(`/api/comments/${commentId}/vote`, {
    method: 'POST',
    body: JSON.stringify({ direction }),
  })
export const voteVideoReaction = (videoId, direction) =>
  api(`/api/videos/${videoId}/reaction`, {
    method: 'POST',
    body: JSON.stringify({ direction }),
  })
export const listSubscriptionFeed = () => api('/api/feed/subscriptions')
export const listSubscribedChannels = () => api('/api/subscriptions/channels')
export const setChannelSubscription = (userId, subscribe) =>
  api(`/api/channels/${userId}/subscription`, {
    method: 'POST',
    body: JSON.stringify({ subscribe }),
  })
export const getWatchHistory = () => api('/api/history')
export const saveWatchProgress = (videoId, positionSec) =>
  api('/api/history', {
    method: 'POST',
    body: JSON.stringify({ videoId, positionSec }),
  })
export const uploadVideo = (formData) =>
  api('/api/videos/upload', { method: 'POST', body: formData })
export const getLoginUrl = () => api('/api/setup/login-url')
export const getNotifications = () => api('/api/notifications')
export const markNotificationRead = (id) =>
  api(`/api/notifications/${id}/read`, { method: 'POST' })
export const markAllNotificationsRead = () =>
  api('/api/notifications/read-all', { method: 'POST' })
export const getChannel = (userId) => api(`/api/channels/${userId}`)
export const getChannelVideos = (userId) => api(`/api/channels/${userId}/videos`)
export const getChannelComments = (userId) => api(`/api/channels/${userId}/comments`)
export const updateChannelTheme = (theme) =>
  api('/api/channels/me/theme', { method: 'PATCH', body: JSON.stringify(theme) })
export const updateChannelScheduledUpload = (scheduledAt) =>
  api('/api/channels/me/scheduled-upload', {
    method: 'PATCH',
    // Always send the key: the server treats a missing scheduledAt as a bad request.
    body: JSON.stringify({ scheduledAt: scheduledAt ?? null }),
  })
export const setVideoPrivacy = (videoId, privacy) =>
  api(`/api/videos/${videoId}/privacy`, { method: 'PATCH', body: JSON.stringify({ privacy }) })

export const updateVideoChapters = (videoId, chapters) =>
  api(`/api/videos/${videoId}/chapters`, {
    method: 'PUT',
    body: JSON.stringify({ chapters }),
  })

export const updateVideoPoll = (videoId, poll) =>
  api(`/api/videos/${videoId}/poll`, { method: 'PUT', body: JSON.stringify(poll) })

export const getVideoPoll = (videoId) => api(`/api/videos/${videoId}/poll`)

export const voteVideoPoll = (videoId, optionId) =>
  api(`/api/videos/${videoId}/poll/vote`, {
    method: 'POST',
    body: JSON.stringify({ optionId }),
  })

/** Same-origin URL that streams the uploaded source file (requires session cookie). */
export const videoDownloadHref = (videoId) =>
  `/api/videos/${encodeURIComponent(videoId)}/download`

export const listLiveStreams = () => api('/api/live/streams')
export const getMyLiveStream = () => api('/api/live/me')
export const startLiveStream = ({ title, description }) =>
  api('/api/live/start', {
    method: 'POST',
    body: JSON.stringify({ title, description }),
  })
export const stopLiveStream = () => api('/api/live/stop', { method: 'POST' })

export const registerLiveBroadcaster = (videoId) =>
  api(`/api/live/${encodeURIComponent(videoId)}/webrtc/broadcaster/register`, {
    method: 'POST',
  })

export const pollLiveBroadcasterEvents = (videoId) =>
  api(`/api/live/${encodeURIComponent(videoId)}/webrtc/broadcaster/events`)

export const sendLiveBroadcasterSignal = (videoId, peerId, body) =>
  api(`/api/live/${encodeURIComponent(videoId)}/webrtc/broadcaster/signal`, {
    method: 'POST',
    body: JSON.stringify({ peerId, ...body }),
  })

export const joinLiveWebRTC = (videoId) =>
  api(`/api/live/${encodeURIComponent(videoId)}/webrtc/viewer/join`, { method: 'POST' })

export const pollLiveViewerSignals = (videoId, peerId) =>
  api(
    `/api/live/${encodeURIComponent(videoId)}/webrtc/viewer/${encodeURIComponent(peerId)}/signals`
  )

export const sendLiveViewerSignal = (videoId, peerId, body) =>
  api(`/api/live/${encodeURIComponent(videoId)}/webrtc/viewer/${encodeURIComponent(peerId)}/signal`, {
    method: 'POST',
    body: JSON.stringify(body),
  })

export const addToWatchLater = (videoId) =>
  api('/api/watch-later', {
    method: 'POST',
    body: JSON.stringify({ videoId }),
  })
export const removeFromWatchLater = (videoId) =>
  api(`/api/watch-later/${encodeURIComponent(videoId)}`, { method: 'DELETE' })

export const getWatchLater = () => api('/api/watch-later')

export const reorderWatchLater = (videoIds) =>
  api('/api/watch-later/reorder', {
    method: 'PUT',
    body: JSON.stringify({ videoIds }),
  })

export const createWatchParty = (videoId) =>
  api('/api/watch-party', {
    method: 'POST',
    body: JSON.stringify({ videoId }),
  })

export const joinWatchParty = (partyId) =>
  api(`/api/watch-party/${encodeURIComponent(partyId)}/join`, { method: 'POST' })

export const leaveWatchParty = (partyId) =>
  api(`/api/watch-party/${encodeURIComponent(partyId)}/leave`, { method: 'POST' })

export const pollWatchParty = (partyId, since = 0) =>
  api(`/api/watch-party/${encodeURIComponent(partyId)}/poll?since=${encodeURIComponent(String(since))}`)

export const pushWatchPartyPlayback = (partyId, body) =>
  api(`/api/watch-party/${encodeURIComponent(partyId)}/playback`, {
    method: 'POST',
    body: JSON.stringify(body),
  })

export const postWatchPartyChat = (partyId, text) =>
  api(`/api/watch-party/${encodeURIComponent(partyId)}/chat`, {
    method: 'POST',
    body: JSON.stringify({ text }),
  })
