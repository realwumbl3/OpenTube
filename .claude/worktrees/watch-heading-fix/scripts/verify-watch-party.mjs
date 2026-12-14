import {
  createWatchParty,
  joinWatchParty,
  pollWatchParty,
  setWatchPartyPlayback,
  addWatchPartyChat,
  leaveWatchParty,
} from '../server/watchParty.js'

const { partyId } = createWatchParty({
  videoId: 'vid-test',
  hostUserId: 'user-a',
  hostDisplayName: 'Alice',
})

const join = joinWatchParty(partyId, 'user-b', 'Bob')
if (!join.ok) throw new Error('join failed')

const play = setWatchPartyPlayback(partyId, 'user-a', { playing: true, currentTime: 42 })
if (!play.ok) throw new Error('playback failed')
if (play.playback.currentTime !== 42) throw new Error('bad currentTime')

const chat = addWatchPartyChat(partyId, 'user-b', 'Bob', 'Hello party')
if (!chat.ok) throw new Error('chat failed')

const poll = pollWatchParty(partyId, 'user-b', 0)
if (!poll.ok) throw new Error('poll failed')
if (poll.chat.length < 1) throw new Error('chat missing from poll')
if (!poll.playback.playing) throw new Error('playback not playing')

leaveWatchParty(partyId, 'user-a')
const poll2 = pollWatchParty(partyId, 'user-b', 0)
if (poll2.hostUserId !== 'user-b') throw new Error('host did not transfer')

leaveWatchParty(partyId, 'user-b')

console.log('watch-party verify ok')
