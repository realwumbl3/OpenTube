/**
 * Excessive request/upload/ffmpeg tracing for debugging.
 * On by default in non-production unless AGGRESSIVE_LOG=0.
 * Force on: AGGRESSIVE_LOG=1 | VERBOSE_LOG=1 | UPLOAD_DEBUG=1 | LOG_VERBOSE=1
 */

function truthyEnv(name) {
  const v = process.env[name]
  if (v == null || v === '') return false
  const s = String(v).toLowerCase()
  if (s === '0' || s === 'false' || s === 'no' || s === 'off') return false
  return s === '1' || s === 'true' || s === 'yes' || s === 'on'
}

export function isAggressiveLog() {
  if (process.env.AGGRESSIVE_LOG === '0' || process.env.AGGRESSIVE_LOG === 'false') {
    return false
  }
  if (
    truthyEnv('AGGRESSIVE_LOG') ||
    truthyEnv('VERBOSE_LOG') ||
    truthyEnv('UPLOAD_DEBUG') ||
    truthyEnv('LOG_VERBOSE')
  ) {
    return true
  }
  return process.env.NODE_ENV !== 'production'
}

function replacer(_k, v) {
  if (v instanceof Error) {
    return { name: v.name, message: v.message, code: v.code, stack: v.stack }
  }
  return v
}

function formatDetail(detail) {
  if (detail === undefined) return ''
  try {
    const s = typeof detail === 'string' ? detail : JSON.stringify(detail, replacer)
    if (s.length > 8000) return `${s.slice(0, 8000)}…[truncated ${s.length - 8000} chars]`
    return s
  } catch {
    return String(detail)
  }
}

export function alog(scope, message, detail) {
  if (!isAggressiveLog()) return
  const ts = new Date().toISOString()
  const extra = detail !== undefined ? ` ${formatDetail(detail)}` : ''
  console.log(`[aggressive][${ts}][${scope}] ${message}${extra}`)
}

export function alogErr(scope, message, errOrDetail) {
  const ts = new Date().toISOString()
  if (isAggressiveLog()) {
    const extra =
      errOrDetail !== undefined && !(errOrDetail instanceof Error)
        ? ` ${formatDetail(errOrDetail)}`
        : ''
    console.error(`[aggressive][${ts}][${scope}] ${message}${extra}`,
      errOrDetail instanceof Error ? errOrDetail : '')
  }
}

/** Always prints (startup banners, fatal process errors). */
export function alogForce(scope, message, detail) {
  const ts = new Date().toISOString()
  const extra = detail !== undefined ? ` ${formatDetail(detail)}` : ''
  console.log(`[aggressive][${ts}][${scope}] ${message}${extra}`)
}
