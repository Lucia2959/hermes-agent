function createFirstRunSetupGate({
  hideChoice,
  log,
  onStuck,
  promptChoice,
  stuckAfterMs = 120000
} = {}) {
  let localBootstrapConfirmed = false
  let waiter = null
  let stuckTimer = null

  const clearStuckTimer = () => {
    if (stuckTimer) {
      clearTimeout(stuckTimer)
      stuckTimer = null
    }
  }

  const armStuckTimer = backend => {
    clearStuckTimer()

    if (!Number.isFinite(stuckAfterMs) || stuckAfterMs <= 0 || typeof log !== 'function') {
      return
    }

    stuckTimer = setTimeout(() => {
      onStuck?.(backend, stuckAfterMs)
      log(
        `[bootstrap] still waiting for first-run setup choice after ${Math.round(stuckAfterMs / 1000)}s ` +
          `(platform=${backend?.platform || 'unknown'})`
      )
    }, stuckAfterMs)

    if (typeof stuckTimer.unref === 'function') {
      stuckTimer.unref()
    }
  }

  const shouldGate = backend => backend && backend.kind === 'bootstrap-needed' && !localBootstrapConfirmed

  const wait = async backend => {
    if (!shouldGate(backend)) {
      return
    }

    if (waiter) {
      return waiter.promise
    }

    promptChoice?.(backend)
    armStuckTimer(backend)

    let resolveWaiter
    const promise = new Promise(resolve => {
      resolveWaiter = resolve
    })

    waiter = { promise, resolve: resolveWaiter }

    return promise
  }

  const continueLocal = () => {
    localBootstrapConfirmed = true
    clearStuckTimer()
    hideChoice?.()

    if (waiter) {
      const activeWaiter = waiter
      waiter = null
      activeWaiter.resolve()
    }
  }

  const resetForRetry = () => {
    // Reset paths are followed by a renderer reload / fresh startHermes() call.
    // Drop any old waiter instead of resolving it, so the abandoned boot flow
    // cannot fall through into local bootstrap after the new attempt starts.
    clearStuckTimer()
    waiter = null
  }

  const resetForRepair = () => {
    resetForRetry()
    localBootstrapConfirmed = false
  }

  const abandonForRemoteApply = () => {
    // Remote apply reloads the renderer and starts a new backend resolution.
    // The old startHermes() promise is intentionally left unresolved so it
    // cannot fall through into local bootstrap during the reload.
    resetForRepair()
    hideChoice?.()
  }

  const isLocalBootstrapConfirmed = () => localBootstrapConfirmed
  const hasWaiter = () => Boolean(waiter)

  return {
    abandonForRemoteApply,
    continueLocal,
    hasWaiter,
    isLocalBootstrapConfirmed,
    resetForRepair,
    resetForRetry,
    wait
  }
}

module.exports = { createFirstRunSetupGate }
