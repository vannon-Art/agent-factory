// Pflichtfaelle fuer die D10-Guards: Host, Origin und Content-Type vor dem
// API-Dispatch, echte Portbindung nach listen(), Allowlists fuer exponierte
// Hosts und harte Ablehnung kaputter Guard-Konfiguration.
import http from 'node:http'
import { test, eq, ok, notOk, throws } from '../helpers/harness.mjs'
import { createRequestGuard, isJsonContentType } from '../../factory/api/request-guard.mjs'
import { createAuthWall } from '../../factory/api/auth.mjs'
import { createApiServer } from '../../factory/api/server.mjs'

export const required = [
  'api.guard.foreign_origin_rejected',
  'api.guard.host_and_content_type_checked',
  'api.guard.bodyless_post_still_allowed',
  'api.guard.exposed_host_allowlist',
  'api.guard.real_port_after_listen',
  'api.guard.invalid_config_refuses_start',
]

const BIND = '192.168.1.9'
const PORT = 4310
const guardFor = (options = {}) => {
  const guard = createRequestGuard({ bindHost: BIND, ...options })
  guard.setBound({ host: BIND, port: PORT })
  return guard
}
const req = (headers = {}, { method = 'GET', url = '/api/snapshot' } = {}) => ({ method, url, headers: { host: `127.0.0.1:${PORT}`, ...headers } })

test('api.guard.foreign_origin_rejected', () => {
  const guard = guardFor()
  eq(guard.check(req()), { ok: true })
  eq(guard.check(req({ origin: `http://127.0.0.1:${PORT}` })), { ok: true })
  eq(guard.check(req({ origin: `http://localhost:${PORT}` })), { ok: true })
  eq(guard.check(req({ origin: `https://127.0.0.1:${PORT}` })), { ok: true })
  const foreign = guard.check(req({ origin: 'http://evil.example' }))
  eq(foreign, { ok: false, status: 403, error: 'Origin nicht erlaubt', code: 'forbidden_origin' })
  eq(guard.check(req({ origin: 'null' })).code, 'forbidden_origin')
  eq(guard.check(req({ origin: 'http://127.0.0.1:4311' })).code, 'forbidden_origin')
  eq(guard.check(req({ origin: 'not-an-origin' })).code, 'forbidden_origin')
  eq(guard.check(req({ origin: 'http://user@127.0.0.1:4310' })).code, 'forbidden_origin')
  eq(guard.check(req({ origin: 'http://127.0.0.1:4310/path' })).code, 'forbidden_origin')
  const trailing = guard.check({ url: '/api/snapshot/', headers: { host: `127.0.0.1:${PORT}`, origin: 'http://evil.example' } })
  eq(trailing.code, 'forbidden_origin')
  eq(guard.check({ url: '/api/health', headers: { host: 'evil.example', origin: 'http://evil.example' } }), { ok: true })
  eq(guard.check(req({ origin: 'http://evil.example' }), '/api/jobs'), foreign)
})

test('api.guard.host_and_content_type_checked', () => {
  const guard = guardFor({ allowedHosts: 'factory.lan, other.lan:4310' })
  eq(guard.check(req({ host: `localhost:${PORT}` })), { ok: true })
  eq(guard.check(req({ host: `127.0.0.1:${PORT}` })), { ok: true })
  eq(guard.check(req({ host: `[::1]:${PORT}` })), { ok: true })
  eq(guard.check(req({ host: `factory.lan:9999` })), { ok: true })
  eq(guard.check(req({ host: `other.lan:${PORT}` })), { ok: true })
  eq(guard.check(req({ host: `other.lan:4311` })).code, 'invalid_host')
  eq(guard.check(req({ host: `evil.example:${PORT}` })).code, 'invalid_host')
  eq(guard.check(req({ host: `127.0.0.1:${PORT}@evil.example` })).code, 'invalid_host')
  eq(guard.check({ url: '/api/snapshot', headers: {} }).code, 'invalid_host')
  eq(guard.check(req({ host: `${BIND}:${PORT}` })), { ok: true })
  eq(guard.check(req({ host: `${BIND}:4311` })).code, 'invalid_host')
  eq(guard.check(req({ host: `${BIND}` })).code, 'invalid_host')
  const unbound = createRequestGuard({ bindHost: BIND, allowedHosts: 'factory.lan:4310', allowedOrigins: 'https://portal.example' })
  eq(unbound.check(req()).code, 'invalid_host', 'vor setBound ist der Guard geschlossen')
  eq(unbound.check(req({ host: 'factory.lan:4310' })).code, 'invalid_host')
  eq(unbound.check(req({ origin: 'https://portal.example' })).code, 'invalid_host')
  eq(unbound.check(req({}, { url: '/api/health' })), { ok: true })
  eq(guard.check(req({}, { method: 'POST', url: '/api/jobs' })), { ok: true }, 'bodyloser POST braucht keinen Content-Type')
  const json = { 'content-type': 'application/json; charset=utf-8' }
  eq(guard.check(req({ ...json, 'content-length': '2' }, { method: 'POST', url: '/api/jobs' })), { ok: true })
  for (const headers of [
    { 'content-length': '2' },
    { 'content-type': 'text/plain', 'content-length': '2' },
    { 'content-type': 'application/x-www-form-urlencoded', 'content-length': '2' },
    { 'content-type': 'application/json+xml', 'content-length': '2' },
    { 'transfer-encoding': 'chunked' },
  ]) {
    eq(guard.check(req(headers, { method: 'POST', url: '/api/jobs' })), { ok: false, status: 415, error: 'Content-Type muss application/json sein', code: 'unsupported_media_type' }, JSON.stringify(headers))
  }
  eq(guard.check(req({ 'content-type': 'text/plain' }, { method: 'POST', url: '/api/deliverables/d/apply' })).code, 'unsupported_media_type')
  eq(guard.check(req({ 'content-type': 'text/plain' }, { method: 'DELETE', url: '/api/unknown' })).code, 'unsupported_media_type')
  eq(guard.check(req({ 'content-type': 'application/json' }, { method: 'POST', url: '/api/deliverables/d/apply' })), { ok: true })
  ok(isJsonContentType('Application/JSON; charset=utf-8'))
  notOk(isJsonContentType('application/jsonx'))
  notOk(isJsonContentType(null))
})

test('api.guard.bodyless_post_still_allowed', () => {
  const guard = guardFor()
  eq(guard.check(req({}, { method: 'POST', url: '/api/deliverables/d/apply' })), { ok: true })
  eq(guard.check(req({}, { method: 'POST', url: '/api/workspaces/default/open' })), { ok: true })
  eq(guard.check(req({ 'content-length': '0' }, { method: 'POST', url: '/api/github' })), { ok: true })
  eq(guard.check(req({}, { method: 'DELETE', url: '/api/workspaces/default/github/merge-queue/1' })), { ok: true })
  eq(guard.check(req({ 'content-type': 'application/json', 'content-length': '0' }, { method: 'POST', url: '/api/snapshot' })), { ok: true })
})

test('api.guard.exposed_host_allowlist', () => {
  const guard = guardFor({ allowedHosts: 'factory.lan', allowedOrigins: 'https://portal.example' })
  eq(guard.check(req({ host: `factory.lan:${PORT}`, origin: `http://factory.lan:${PORT}` })), { ok: true })
  eq(guard.check(req({ host: `factory.lan:${PORT}`, origin: `http://factory.lan:4311` })).code, 'forbidden_origin')
  eq(guard.check(req({ host: 'factory.lan', origin: 'https://portal.example' })), { ok: true })
  eq(guard.check(req({ host: `factory.lan:${PORT}`, origin: 'https://portal.example' })), { ok: true })
  eq(guard.check(req({ host: `evil.example:${PORT}`, origin: `http://evil.example:${PORT}` })).code, 'invalid_host')
  eq(guard.check(req({ host: `factory.lan:${PORT}`, origin: 'https://evil.example' })).code, 'forbidden_origin')
  const wildcard = createRequestGuard({ bindHost: '0.0.0.0' })
  wildcard.setBound({ port: 8080 })
  eq(wildcard.check(req({ host: '0.0.0.0:8080' })).code, 'invalid_host')
  eq(wildcard.check(req({ host: 'evil.example:8080' })).code, 'invalid_host')
  eq(wildcard.check(req({ host: '127.0.0.1:8080' })), { ok: true })
  eq(wildcard.check(req({ host: '127.0.0.1:8080', origin: 'http://127.0.0.1:8080' })), { ok: true })
})

const fakeRuntime = () => {
  const submitted = []
  return {
    submitted,
    store: { listJobs: () => [], listMissions: () => [], listSkillProgress: () => [] },
    eventLog: { lastSeq: () => 0, list: () => [] },
    skillEngine: { list: () => [] },
    submitJob(input) {
      submitted.push(input)
      return { id: 'job-1', state: 'queued', ...input }
    },
  }
}

function rawRequest(port, { method = 'GET', path: route = '/api/snapshot', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const call = http.request({ host: '127.0.0.1', port, method, path: route, headers }, (res) => {
      let text = ''
      res.on('data', (chunk) => { text += chunk })
      res.on('end', () => {
        let json = null
        try { json = JSON.parse(text) } catch { json = null }
        resolve({ status: res.statusCode, json, text })
      })
    })
    call.on('error', reject)
    if (body !== undefined) call.write(body)
    call.end()
  })
}

test('api.guard.real_port_after_listen', async () => {
  const runtime = fakeRuntime()
  const api = createApiServer({ runtime, auth: createAuthWall({ host: '127.0.0.1', token: '' }), autoTick: false })
  const started = await api.start({ port: 0, host: '127.0.0.1' })
  try {
    eq(api.guard.boundPort, started.port)
    eq(api.guard.boundHost, '127.0.0.1')
    ok(started.port > 0)
    eq((await rawRequest(started.port, { method: 'POST', path: '/api/jobs', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ role: 'editor', goal: 'Guard' }) })).status, 201)
    const badOrigin = await rawRequest(started.port, { headers: { origin: 'http://evil.example' } })
    eq(badOrigin.status, 403)
    eq(badOrigin.json.code, 'forbidden_origin')
    const badHost = await rawRequest(started.port, { headers: { host: `evil.example:${started.port}` } })
    eq(badHost.status, 403)
    eq(badHost.json.code, 'invalid_host')
    const noType = await rawRequest(started.port, {
      method: 'POST', path: '/api/jobs', headers: { 'content-length': String(Buffer.byteLength('{"role":"editor","goal":"x"}')) }, body: '{"role":"editor","goal":"x"}',
    })
    eq(noType.status, 415)
    eq(noType.json.code, 'unsupported_media_type')
    eq(runtime.submitted.length, 1)
    const bodylessPost = await rawRequest(started.port, { method: 'POST', path: '/api/snapshot' })
    eq(bodylessPost.status, 405)
    eq(bodylessPost.json.code, 'method_not_allowed')
    const bodylessDelete = await rawRequest(started.port, { method: 'DELETE', path: '/api/unknown' })
    eq(bodylessDelete.status, 404)
    eq(bodylessDelete.json.code, 'not_found')
    const badOriginPost = await rawRequest(started.port, {
      method: 'POST', path: '/api/jobs', headers: { origin: 'http://evil.example', 'content-type': 'application/json' }, body: '{"role":"editor","goal":"x"}',
    })
    eq(badOriginPost.status, 403)
    eq(runtime.submitted.length, 1)
  } finally {
    await api.close()
  }
})

test('api.guard.invalid_config_refuses_start', () => {
  for (const hosts of ['bad host', 'http://x.test', 'a@b.test', 'x.test:0', 'x.test:99999', '[::1', '']) {
    if (hosts === '') {
      eq(createRequestGuard({ allowedHosts: '' }).boundPort, null)
      continue
    }
    throws(() => createRequestGuard({ allowedHosts: hosts }), /FACTORY_ALLOWED_HOSTS/)
  }
  for (const origins of ['*', 'null', 'http://a.test/path', 'http://a.test?x=1', 'ftp://a.test', 'http://user@a.test', 'http://a.test:0', 'a.test']) {
    throws(() => createRequestGuard({ allowedOrigins: origins }), /FACTORY_ALLOWED_ORIGINS/)
  }
  throws(() => createRequestGuard({ bindHost: 'http://127.0.0.1' }), /Bind-Host/)
  throws(() => createRequestGuard({ bindHost: '127.0.0.1:8080' }), /Bind-Host/)
  throws(() => createRequestGuard({ bindHost: '[::1' }), /Bind-Host/)
  throws(() => createRequestGuard({ bindHost: '::1]' }), /Bind-Host/)
  throws(() => createRequestGuard({ allowedHosts: 7 }), /FACTORY_ALLOWED_HOSTS/)
  const runtime = fakeRuntime()
  throws(() => createApiServer({ runtime, auth: createAuthWall({ host: '127.0.0.1', token: '' }), allowedOrigins: '*' }), /FACTORY_ALLOWED_ORIGINS/)
  const api = createApiServer({ runtime, auth: createAuthWall({ host: '127.0.0.1', token: '' }), allowedHosts: 'factory.lan' })
  throws(() => createApiServer({ runtime, auth: createAuthWall({ host: '127.0.0.1', token: '' }), guard: { check: () => ({ ok: true }) } }), /Request-Guard/)
  ok(api)
})
