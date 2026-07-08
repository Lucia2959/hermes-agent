'use strict'

const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { EventEmitter } = require('node:events')
const { createRequire } = require('node:module')

const BACKEND_READY_MODULE = 'electron/backend-ready.cjs'
const READY_TOKENS = ['HERMES_BACKEND_READY', 'HERMES_DASHBOARD_READY']

function resolvePackagedAsarPath(context) {
  const appOutDir = context && context.appOutDir
  if (!appOutDir || typeof appOutDir !== 'string') {
    throw new Error('electron-builder afterPack context is missing appOutDir')
  }

  if (context.electronPlatformName === 'darwin') {
    if (appOutDir.endsWith('.app')) {
      return path.join(appOutDir, 'Contents', 'Resources', 'app.asar')
    }
    const productName = context.packager?.appInfo?.productFilename || 'Hermes'
    return path.join(appOutDir, `${productName}.app`, 'Contents', 'Resources', 'app.asar')
  }

  return path.join(appOutDir, 'resources', 'app.asar')
}

function loadAsarModule() {
  try {
    return require('@electron/asar')
  } catch (err) {
    throw new Error(
      `Cannot inspect packaged app.asar because @electron/asar is unavailable: ${err.message}`
    )
  }
}

function extractBackendReadySourceFromAsar(asarPath, asarModule = loadAsarModule()) {
  if (!fs.existsSync(asarPath)) {
    throw new Error(`Missing packaged app.asar: ${asarPath}`)
  }
  if (!asarModule || typeof asarModule.extractFile !== 'function') {
    throw new Error('@electron/asar module does not expose extractFile')
  }

  let source
  try {
    source = asarModule.extractFile(asarPath, BACKEND_READY_MODULE)
  } catch (err) {
    throw new Error(
      `Could not extract ${BACKEND_READY_MODULE} from ${asarPath}: ${err.message}`
    )
  }

  return Buffer.isBuffer(source) ? source.toString('utf8') : String(source)
}

function loadBackendReadyApiFromSource(source, filename = BACKEND_READY_MODULE) {
  const mod = { exports: {} }
  const resolvedFilename = path.isAbsolute(filename)
    ? filename
    : path.resolve(__dirname, '..', filename)
  const sandboxRequire = createRequire(resolvedFilename)
  const sandbox = {
    Buffer,
    clearInterval,
    clearTimeout,
    console,
    module: mod,
    exports: mod.exports,
    parseInt,
    process,
    require: sandboxRequire,
    setInterval,
    setTimeout,
    __dirname: path.dirname(resolvedFilename),
    __filename: resolvedFilename
  }

  vm.runInNewContext(source, sandbox, { filename: resolvedFilename })
  if (typeof mod.exports.waitForDashboardPort !== 'function') {
    throw new Error(`${filename} does not export waitForDashboardPort`)
  }
  return mod.exports
}

function makeFakeChild() {
  const child = new EventEmitter()
  child.stdout = new EventEmitter()
  return child
}

async function assertBackendReadySourceAcceptsToken(source, token, options = {}) {
  const api = loadBackendReadyApiFromSource(source, options.filename)
  const child = makeFakeChild()
  const expectedPort = 31415
  const timeoutMs = options.timeoutMs ?? 50
  const result = api.waitForDashboardPort(child, timeoutMs)
  child.stdout.emit('data', `${token} port=${expectedPort}\n`)
  const port = await result
  if (port !== expectedPort) {
    throw new Error(`${token} resolved to port ${port}, expected ${expectedPort}`)
  }
}

async function assertBackendReadySourceAcceptsBothTokens(
  source,
  label = BACKEND_READY_MODULE,
  options = {}
) {
  for (const token of READY_TOKENS) {
    try {
      await assertBackendReadySourceAcceptsToken(source, token, {
        filename: label,
        timeoutMs: options.timeoutMs
      })
    } catch (err) {
      throw new Error(
        `${label} does not accept ${token} readiness announcements: ${err.message}`
      )
    }
  }
}

async function assertPackagedBackendReadyParser(asarPath, options = {}) {
  const source = extractBackendReadySourceFromAsar(asarPath, options.asarModule)
  await assertBackendReadySourceAcceptsBothTokens(source, BACKEND_READY_MODULE, {
    timeoutMs: options.timeoutMs
  })
  return {
    asarPath,
    module: BACKEND_READY_MODULE,
    tokens: READY_TOKENS.slice()
  }
}

module.exports = {
  BACKEND_READY_MODULE,
  READY_TOKENS,
  assertBackendReadySourceAcceptsBothTokens,
  assertBackendReadySourceAcceptsToken,
  assertPackagedBackendReadyParser,
  extractBackendReadySourceFromAsar,
  resolvePackagedAsarPath
}
