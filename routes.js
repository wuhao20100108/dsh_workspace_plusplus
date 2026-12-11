/**
 * HTTP surface for the workspace-categories bundle.
 *
 * `GET  /api/workspace-categories/state`   → current state
 * `POST /api/workspace-categories/mutate`  → apply one management action
 *
 * The routes are registered on the DSH host web server. Mutations require a
 * loopback peer plus a custom header, which keeps plain `curl`/hooks working
 * while browser cross-site requests (which cannot read the header back) fail.
 */
import { mutate, readState } from './store.js'

const BASE = '/api/workspace-categories'
const TRUST_HEADER = 'x-workspace-categories'
const BODY_LIMIT = 64 * 1024

function headerValue(req, name) {
  const value = req.headers?.[name]
  return Array.isArray(value) ? value[0] : value
}

function isLoopback(value) {
  const address = String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
  if (address === '' || address === 'localhost' || address === 'localhost.') return true
  if (address === '::1' || address === '0:0:0:0:0:0:0:1') return true
  if (address.startsWith('127.')) return true
  if (address.startsWith('::ffff:127.')) return true
  return false
}

function isTrusted(req) {
  return isLoopback(req.socket?.remoteAddress) || isLoopback(headerValue(req, 'x-forwarded-for'))
}

function sendJson(res, status, value) {
  if (res.headersSent) return
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(value))
}

function sendEmpty(res, status) {
  if (res.headersSent) return
  res.statusCode = status
  res.end()
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    let settled = false
    const finish = (error, value) => {
      if (settled) return
      settled = true
      if (error) reject(error)
      else resolve(value)
    }
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > BODY_LIMIT) {
        const error = new Error('请求体过大')
        error.code = 'E_BODY_TOO_LARGE'
        finish(error)
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8')
      if (text.trim() === '') {
        finish(null, null)
        return
      }
      try {
        finish(null, JSON.parse(text))
      } catch {
        const error = new Error('请求体不是合法的 JSON')
        error.code = 'E_BODY_INVALID'
        finish(error)
      }
    })
    req.on('error', (error) => finish(error))
  })
}

async function handleState(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendEmpty(res, 405)
    return
  }
  try {
    const state = await readState()
    sendJson(res, 200, { ok: true, ...state })
  } catch (error) {
    sendJson(res, 500, { ok: false, error: error instanceof Error ? error.message : String(error) })
  }
}

async function handleMutate(req, res) {
  if (req.method !== 'POST') {
    sendEmpty(res, 405)
    return
  }
  if (!isTrusted(req)) {
    sendJson(res, 403, { ok: false, error: '仅允许本机访问' })
    return
  }
  if (headerValue(req, TRUST_HEADER) === undefined) {
    sendJson(res, 403, { ok: false, error: '缺少请求头' })
    return
  }
  try {
    const body = await readBody(req)
    const state = await mutate(body)
    sendJson(res, 200, { ok: true, ...state })
  } catch (error) {
    if (error?.code === 'E_BODY_TOO_LARGE') {
      sendJson(res, 413, { ok: false, error: error.message })
      return
    }
    if (error?.code === 'E_BODY_INVALID') {
      sendJson(res, 400, { ok: false, error: error.message })
      return
    }
    sendJson(res, 400, { ok: false, error: error instanceof Error ? error.message : String(error) })
  }
}

/**
 * Register every route. Returns a disposer so the bundle tears down cleanly.
 */
export function registerRoutes(server) {
  const disposers = []
  const attach = (path, handler) => {
    try {
      const dispose = server.register({ kind: 'exact', path, handler })
      if (typeof dispose === 'function') disposers.push(dispose)
    } catch (error) {
      console.warn('[workspace-categories] route registration skipped:', path, error instanceof Error ? error.message : error)
    }
  }
  attach(`${BASE}/state`, handleState)
  attach(`${BASE}/mutate`, handleMutate)
  return () => {
    for (const dispose of disposers.splice(0)) {
      try {
        dispose()
      } catch {
        // teardown is best-effort
      }
    }
  }
}
