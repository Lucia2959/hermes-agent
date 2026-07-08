'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ELECTRON_DIR = __dirname

function readElectronFile(name) {
  return fs.readFileSync(path.join(ELECTRON_DIR, name), 'utf8').replace(/\r\n/g, '\n')
}

// ---------------------------------------------------------------------------
// prepareProfileDeleteRequest must return the torn-down profile name so the
// caller can skip ensureBackend for that profile (issue #52279).
// ---------------------------------------------------------------------------

test('prepareProfileDeleteRequest returns the torn-down profile name', () => {
  const source = readElectronFile('main.cjs')

  // Locate the function definition and its closing brace.
  const fnStart = source.indexOf('async function prepareProfileDeleteRequest(')
  assert.notEqual(fnStart, -1, 'prepareProfileDeleteRequest function not found')

  // The function must contain "return profile" (pool and primary paths).
  const fnBody = source.slice(fnStart, fnStart + 800)
  const returnProfileCount = (fnBody.match(/return profile/g) || []).length
  assert.ok(
    returnProfileCount >= 2,
    `expected at least 2 "return profile" statements (primary + pool paths), found ${returnProfileCount}`
  )

  // The early-exit guard must return null (not void/undefined).
  assert.match(fnBody, /return null/, 'early-exit guard should return null, not undefined')
})

test('hermes:api handler routes profile-delete requests to the primary backend', () => {
  const source = readElectronFile('main.cjs')

  // The handler must capture prepareProfileDeleteRequest's return value.
  assert.match(
    source,
    /const tornDownProfile = await prepareProfileDeleteRequest\(request\)/,
    'handler should capture the return value of prepareProfileDeleteRequest'
  )

  // The handler must use the return value to skip ensureBackend for the
  // torn-down profile, routing to the primary (null) instead.
  assert.match(
    source,
    /const routeProfile = tornDownProfile\s+\?\s+null\s+:\s+routeProfileForApiRequest\(profile,/,
    'handler should route to primary backend when a profile was just torn down, else use REST profile routing'
  )

  // ensureBackend must be called with the conditional route profile.
  assert.match(
    source,
    /const connection = await ensureBackend\(routeProfile\)/,
    'handler should pass routeProfile (not raw profile) to ensureBackend'
  )
})

test('hermes:api handler does not spawn local profile backends for REST requests', () => {
  const source = readElectronFile('main.cjs')

  assert.match(
    source,
    /routeProfileForApiRequest\(profile,/,
    'handler should use the REST-specific profile routing helper'
  )
  assert.match(
    source,
    /const connection = await ensureBackend\(routeProfile\)/,
    'handler should resolve the computed route profile, not request.profile directly'
  )
  assert.match(
    source,
    /localPrimary: !routeProfile && !tornDownProfile/,
    'local profile REST should stay on the primary backend and carry ?profile= instead'
  )
})
