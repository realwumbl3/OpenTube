/** Matches M:SS, MM:SS, H:MM:SS style timestamps in comment text. */
const TIMECODE_PATTERN = /\b(\d{1,2}:\d{2}(?::\d{2})?)\b/g

export function parseTimecodeToSeconds(raw) {
  const s = String(raw || '').trim()
  if (!s) return NaN
  const parts = s.split(':').map((p) => Number(p))
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return NaN
  if (parts.length === 2) return parts[0] * 60 + parts[1]
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2]
  return NaN
}

/**
 * Splits a comment body into plain text and clickable timecode segments.
 * @returns {{ type: 'text' | 'timecode', value: string, seconds?: number }[]}
 */
export function splitCommentBody(body) {
  const text = body == null ? '' : String(body)
  if (!text) return [{ type: 'text', value: '' }]

  const segments = []
  let lastIndex = 0
  const re = new RegExp(TIMECODE_PATTERN.source, 'g')
  let match
  while ((match = re.exec(text)) !== null) {
    const raw = match[1]
    const seconds = parseTimecodeToSeconds(raw)
    if (!Number.isFinite(seconds)) continue
    if (match.index > lastIndex) {
      segments.push({ type: 'text', value: text.slice(lastIndex, match.index) })
    }
    segments.push({ type: 'timecode', value: raw, seconds })
    lastIndex = match.index + raw.length
  }
  if (lastIndex < text.length) {
    segments.push({ type: 'text', value: text.slice(lastIndex) })
  }
  if (!segments.length) {
    segments.push({ type: 'text', value: text })
  }
  return segments
}
