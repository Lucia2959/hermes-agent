const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const test = require('node:test')

const {
  BACKEND_READY_MODULE,
  READY_TOKENS,
  assertBackendReadySourceAcceptsBothTokens,
  assertPackagedBackendReadyParser,
  extractBackendReadySourceFromAsar,
  resolvePackagedAsarPath
} = require('./backend-ready-artifact.cjs')

const BACKEND_READY_SOURCE = path.resolve(__dirname, '..', 'electron', 'backend-ready.cjs')

function readBackendReadySource() {
  return fs.readFileSync(BACKEND_READY_SOURCE, 'utf8')
}

function staleDashboardOnlySource() {
  const source = readBackendReadySource()
  const stale = source.replace(
    'const _READY_RE = /^HERMES_(?:BACKEND|DASHBOARD)_READY port=(\\d+)/m',
    'const _READY_RE = /^HERMES_DASHBOARD_READY port=(\\d+)/m'
  )
  assert.notEqual(stale, source, 'test fixture failed to create the stale parser')
  return stale
}

test('backend-ready source accepts both packaged desktop readiness tokens', async () => {
  await assertBackendReadySourceAcceptsBothTokens(readBackendReadySource(), BACKEND_READY_MODULE)
})

test('artifact guard rejects a stale dashboard-only readiness parser', async () => {
  await assert.rejects(
    assertBackendReadySourceAcceptsBothTokens(staleDashboardOnlySource(), BACKEND_READY_MODULE, {
      timeoutMs: 10
    }),
    /HERMES_BACKEND_READY/
  )
})

test('resolvePackagedAsarPath handles Windows/Linux and macOS app layouts', () => {
  assert.equal(
    resolvePackagedAsarPath({ appOutDir: '/tmp/win-unpacked', electronPlatformName: 'win32' }),
    path.join('/tmp/win-unpacked', 'resources', 'app.asar')
  )
  assert.equal(
    resolvePackagedAsarPath({ appOutDir: '/tmp/linux-unpacked', electronPlatformName: 'linux' }),
    path.join('/tmp/linux-unpacked', 'resources', 'app.asar')
  )
  assert.equal(
    resolvePackagedAsarPath({
      appOutDir: '/tmp/mac-arm64',
      electronPlatformName: 'darwin',
      packager: { appInfo: { productFilename: 'Hermes' } }
    }),
    path.join('/tmp/mac-arm64', 'Hermes.app', 'Contents', 'Resources', 'app.asar')
  )
  assert.equal(
    resolvePackagedAsarPath({
      appOutDir: '/tmp/Hermes.app',
      electronPlatformName: 'darwin'
    }),
    path.join('/tmp/Hermes.app', 'Contents', 'Resources', 'app.asar')
  )
})

test('extractBackendReadySourceFromAsar reads the packaged backend-ready module only', () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'hermes-ready-artifact-'))
  const asarPath = path.join(tempRoot, 'app.asar')
  const expectedSource = readBackendReadySource()
  const calls = []
  const fakeAsar = {
    extractFile(archive, file) {
      calls.push({ archive, file })
      return Buffer.from(expectedSource, 'utf8')
    }
  }

  try {
    fs.writeFileSync(asarPath, 'fake asar archive', 'utf8')
    assert.equal(extractBackendReadySourceFromAsar(asarPath, fakeAsar), expectedSource)
    assert.deepEqual(calls, [{ archive: asarPath, file: BACKEND_READY_MODULE }])
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true })
  }
})

test('assertPackagedBackendReadyParser validates the extracted parser semantically', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'hermes-ready-artifact-'))
  const asarPath = path.join(tempRoot, 'app.asar')
  const fakeAsar = {
    extractFile() {
      return Buffer.from(readBackendReadySource(), 'utf8')
    }
  }

  try {
    fs.writeFileSync(asarPath, 'fake asar archive', 'utf8')
    const result = await assertPackagedBackendReadyParser(asarPath, {
      asarModule: fakeAsar,
      timeoutMs: 10
    })
    assert.equal(result.asarPath, asarPath)
    assert.equal(result.module, BACKEND_READY_MODULE)
    assert.deepEqual(result.tokens, READY_TOKENS)
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true })
  }
})
