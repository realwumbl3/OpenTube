import { randomBytes } from 'crypto'

/** @type {Map<string, {
 *   partyId: string,
 *   videoId: string,
 *   hostUserId: string,
 *   createdAt: number,
 *   lastActivity: number,
 *   playback: { playing: boolean, currentTime: number, at: number, seq: number },
 *   members: Map<string, { userId: string, displayName: string, joinedAt: number, lastSeen: number }>,
 *   chat: { id: string, userId: string, displayName: string, text: string, at: number }[],
 *   events: { id: number, type: string, at: number, playback: object }[],
 * }>} */
const parties = new Map()

const MAX_CHAT = 200
const MEMBER_TTL_MS = 45000

let eventSeq = 1

function nextEventId() {
  return eventSeq++
}

function touchParty(party) {
  party.lastActivity = Date.now()
}

function pruneMembers(party) {
  const now = Date.now()
  for (const [userId, m] of party.members) {
    if (now - m.lastSeen > MEMBER_TTL_MS) party.members.delete(userId)
  }
}

function cleanupEmptyParties() {
  for (const [partyId, party] of parties) {
    pruneMembers(party)
    if (party.members.size === 0) parties.delete(partyId)
  }
}

let cleanupInterval = null
const CLEANUP_INTERVAL_MS = 15000

export function startCleanup() {
  if (cleanupInterval != null) return cleanupInterval
  cleanupInterval = setInterval(cleanupEmptyParties, CLEANUP_INTERVAL_MS)
  return cleanupInterval
}

export function stopCleanup() {
  if (cleanupInterval != null) {
    clearInterval(cleanupInterval)
    cleanupInterval = null
  }
}

startCleanup()

function publicPartyState(party, viewerUserId) {
  pruneMembers(party)
  return {
    partyId: party.partyId,
    videoId: party.videoId,
    hostUserId: party.hostUserId,
    youAreHost: viewerUserId === party.hostUserId,
    playback: { ...party.playback },
    members: [...party.members.values()].map((m) => ({
      userId: m.userId,
      displayName: m.displayName,
    })),
    chat: party.chat,
  }
}

export function getWatchParty(partyId) {
  return parties.get(partyId) || null
}

export function createWatchParty({ videoId, hostUserId, hostDisplayName }) {
  const partyId = randomBytes(6).toString('hex')
  const now = Date.now()
  const party = {
    partyId,
    videoId,
    hostUserId,
    createdAt: now,
    lastActivity: now,
    playback: { playing: false, currentTime: 0, at: now, seq: 0 },
    members: new Map(),
    chat: [],
    events: [],
  }
  party.members.set(hostUserId, {
    userId: hostUserId,
    displayName: hostDisplayName || 'Host',
    joinedAt: now,
    lastSeen: now,
  })
  parties.set(partyId, party)
  return { partyId, state: publicPartyState(party, hostUserId) }
}

export function joinWatchParty(partyId, userId, displayName) {
  const party = parties.get(partyId)
  if (!party) return { error: 'not_found' }
  touchParty(party)
  const existing = party.members.get(userId)
  party.members.set(userId, {
    userId,
    displayName: displayName || 'Viewer',
    joinedAt: existing?.joinedAt || Date.now(),
    lastSeen: Date.now(),
  })
  return { ok: true, state: publicPartyState(party, userId) }
}

export function leaveWatchParty(partyId, userId) {
  const party = parties.get(partyId)
  if (!party) return { ok: false }
  party.members.delete(userId)
  if (party.members.size === 0) {
    parties.delete(partyId)
    return { ok: true, ended: true }
  }
  if (party.hostUserId === userId) {
    const next = [...party.members.values()].sort((a, b) => a.joinedAt - b.joinedAt)[0]
    if (next) {
      party.hostUserId = next.userId
      touchParty(party)
    }
  }
  return { ok: true, ended: false }
}

export function setWatchPartyPlayback(partyId, userId, { playing, currentTime }) {
  const party = parties.get(partyId)
  if (!party) return { error: 'not_found' }
  if (party.hostUserId !== userId) return { error: 'forbidden' }
  touchParty(party)
  const now = Date.now()
  if (typeof playing === 'boolean') party.playback.playing = playing
  if (typeof currentTime === 'number' && Number.isFinite(currentTime)) {
    party.playback.currentTime = Math.max(0, currentTime)
  }
  party.playback.at = now
  party.playback.seq += 1
  const evt = { id: nextEventId(), type: 'playback', at: now, playback: { ...party.playback } }
  party.events.push(evt)
  if (party.events.length > 80) party.events.shift()
  return { ok: true, playback: party.playback }
}

export function addWatchPartyChat(partyId, userId, displayName, text) {
  const party = parties.get(partyId)
  if (!party) return { error: 'not_found' }
  const body = (text || '').trim()
  if (!body) return { error: 'empty' }
  if (body.length > 500) return { error: 'too_long' }
  touchParty(party)
  const msg = {
    id: randomBytes(8).toString('hex'),
    userId,
    displayName: displayName || 'Viewer',
    text: body,
    at: Date.now(),
  }
  party.chat.push(msg)
  if (party.chat.length > MAX_CHAT) party.chat.shift()
  return { ok: true, message: msg }
}

export function pollWatchParty(partyId, userId, sinceEventId = 0) {
  const party = parties.get(partyId)
  if (!party) return { error: 'not_found' }
  touchParty(party)
  if (userId) {
    const m = party.members.get(userId)
    if (m) m.lastSeen = Date.now()
  }
  pruneMembers(party)
  const events = party.events.filter((e) => e.id > sinceEventId)
  const lastEventId = party.events.length
    ? party.events[party.events.length - 1].id
    : sinceEventId
  return {
    ok: true,
    ...publicPartyState(party, userId),
    events,
    lastEventId,
  }
}
