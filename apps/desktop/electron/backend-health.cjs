const DEFAULT_BACKEND_READY_TIMEOUT_MS = 45_000
const DEFAULT_BACKEND_READY_POLL_MS = 500

function isMissingHealthEndpointError(error) {
  const message = String(error?.message || error || '')
  return /^404:/.test(message) || message.includes('endpoint is likely missing')
}

async function waitForHermesReady(baseUrl, options = {}) {
  const fetchPublicJson = options.fetchPublicJson
  const fetchJson = options.fetchJson
  const token = options.token
  const timeoutMs = options.timeoutMs ?? DEFAULT_BACKEND_READY_TIMEOUT_MS
  const pollMs = options.pollMs ?? DEFAULT_BACKEND_READY_POLL_MS
  const sleep = options.sleep || (ms => new Promise(resolve => setTimeout(resolve, ms)))

  if (typeof fetchPublicJson !== 'function') {
    throw new Error('waitForHermesReady requires fetchPublicJson')
  }
  if (typeof fetchJson !== 'function') {
    throw new Error('waitForHermesReady requires fetchJson')
  }

  const base = String(baseUrl || '').replace(/\/+$/, '')
  const deadline = Date.now() + timeoutMs
  let lastError = null
  let useStatusFallback = false

  while (Date.now() < deadline) {
    try {
      if (useStatusFallback) {
        await fetchJson(`${base}/api/status`, token)
      } else {
        await fetchPublicJson(`${base}/api/health`)
      }
      return
    } catch (error) {
      lastError = error
      if (!useStatusFallback && isMissingHealthEndpointError(error)) {
        useStatusFallback = true
        try {
          await fetchJson(`${base}/api/status`, token)
          return
        } catch (statusError) {
          lastError = statusError
        }
      }
      await sleep(pollMs)
    }
  }

  throw new Error(`Hermes backend did not become ready: ${lastError?.message || 'timeout'}`)
}

module.exports = {
  DEFAULT_BACKEND_READY_POLL_MS,
  DEFAULT_BACKEND_READY_TIMEOUT_MS,
  isMissingHealthEndpointError,
  waitForHermesReady
}
