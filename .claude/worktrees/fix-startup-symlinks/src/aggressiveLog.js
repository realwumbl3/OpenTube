/**
 * Browser-side tracing (Network tab complement). Mirrors server AGGRESSIVE_LOG.
 * Off: VITE_AGGRESSIVE_LOG=0. On in dev unless explicitly disabled.
 */

export function isClientAggressiveLog() {
  const flag = import.meta.env.VITE_AGGRESSIVE_LOG
  if (flag === '0' || flag === 'false') return false
  if (flag === '1' || flag === 'true') return true
  return Boolean(import.meta.env.DEV)
}

function formatDetail(detail) {
  if (detail === undefined) return ''
  try {
    const s = typeof detail === 'string' ? detail : JSON.stringify(detail)
    if (s.length > 4000) return `${s.slice(0, 4000)}…[truncated]`
    return s
  } catch {
    return String(detail)
  }
}

export function clog(scope, message, detail) {
  if (!isClientAggressiveLog()) return
  const ts = new Date().toISOString()
  const extra = detail !== undefined ? ` ${formatDetail(detail)}` : ''
  console.log(`[aggressive][${ts}][client:${scope}] ${message}${extra}`)
}

export function clogErr(scope, message, errOrDetail) {
  if (!isClientAggressiveLog()) return
  const ts = new Date().toISOString()
  console.error(`[aggressive][${ts}][client:${scope}] ${message}`, errOrDetail)
}
