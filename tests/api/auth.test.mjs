// Pflichtfaelle fuer die Auth-Wand: exponierter Host ohne Token verboten,
// Loopback frei, /api/health immer frei, Token nur aus Header, nie aus Query.
import { test, eq, ok, notOk, includes, throws } from '../helpers/harness.mjs'
import { createAuthWall, isLoopbackHost } from '../../factory/api/auth.mjs'

export const required = [
  'api.auth.loopback_cases',
  'api.auth.exposed_without_token_throws',
  'api.auth.loopback_open_without_token',
  'api.auth.health_always_free',
  'api.auth.token_required_when_configured',
  'api.auth.x_factory_token_header',
  'api.auth.wrong_token_rejected',
  'api.auth.query_token_not_accepted',
  'api.auth.non_api_path_allowed',
]

const req = (url, headers = {}) => ({ url, headers })
const bearer = (token) => ({ authorization: `Bearer ${token}` })

test('api.auth.loopback_cases', () => {
  ok(isLoopbackHost('127.0.0.1'))
  ok(isLoopbackHost('127.0.0.42'))
  ok(isLoopbackHost('::1'))
  ok(isLoopbackHost('[::1]'))
  ok(isLoopbackHost('localhost'))
  ok(isLoopbackHost('LOCALHOST'))
  notOk(isLoopbackHost('0.0.0.0'))
  notOk(isLoopbackHost('192.168.1.5'))
  notOk(isLoopbackHost('factory.example.com'))
  notOk(isLoopbackHost('localhost.example.com'))
  notOk(isLoopbackHost(''))
  notOk(isLoopbackHost(null))
})

test('api.auth.exposed_without_token_throws', () => {
  const error = throws(() => createAuthWall({ host: '0.0.0.0', token: '' }), /FACTORY_AUTH_TOKEN/)
  includes(error.message, 'exponiert')
  throws(() => createAuthWall({ host: '192.168.1.5', token: '   ' }), /FACTORY_AUTH_TOKEN/)
})

test('api.auth.loopback_open_without_token', () => {
  const wall = createAuthWall({ host: '127.0.0.1', token: '' })
  eq(wall.required, false)
  eq(wall.authorize(req('/api/snapshot')), { ok: true })
  eq(wall.authorize(req('/api/jobs')), { ok: true })
})

test('api.auth.health_always_free', () => {
  const wall = createAuthWall({ host: '127.0.0.1', token: 'geheim' })
  eq(wall.required, true)
  eq(wall.authorize(req('/api/health')), { ok: true })
  eq(wall.authorize(req('/api/health?x=1')), { ok: true })
  const exposed = createAuthWall({ host: '0.0.0.0', token: 'geheim' })
  eq(exposed.authorize(req('/api/health')), { ok: true })
  const denied = exposed.authorize(req('/api/healthz'))
  eq(denied.status, 401)
})

test('api.auth.token_required_when_configured', () => {
  const wall = createAuthWall({ host: '127.0.0.1', token: 'geheim' })
  const denied = wall.authorize(req('/api/snapshot'))
  eq(denied.ok, false)
  eq(denied.status, 401)
  eq(denied.code, 'unauthorized')
  eq(typeof denied.error, 'string')
  eq(wall.authorize(req('/api/snapshot', bearer('geheim'))), { ok: true })
  ok(wall.authorize(req('/api/snapshot', { authorization: 'bearer geheim' })).ok, 'Schema gross/klein egal')
})

test('api.auth.x_factory_token_header', () => {
  const wall = createAuthWall({ host: '0.0.0.0', token: 'geheim' })
  eq(wall.authorize(req('/api/jobs', { 'x-factory-token': 'geheim' })), { ok: true })
  eq(wall.authorize(req('/api/jobs', { 'X-Factory-Token': 'geheim' })), { ok: true })
  eq(wall.authorize(req('/api/jobs', { 'x-factory-token': 'falsch' })).status, 401)
  eq(wall.authorize(req('/api/jobs', {})).status, 401)
})

test('api.auth.wrong_token_rejected', () => {
  const wall = createAuthWall({ host: '127.0.0.1', token: 'geheim' })
  for (const value of ['gehei', 'geheimx', 'GEHEIM', '', 'geheim ', 'Bearer geheim']) {
    eq(wall.authorize(req('/api/jobs', bearer(value))).status, 401, `Wert ${JSON.stringify(value)}`)
  }
  eq(wall.authorize(req('/api/jobs', { authorization: 'Basic geheim' })).status, 401)
  eq(wall.authorize(req('/api/jobs', { authorization: 'Bearer' })).status, 401)
})

test('api.auth.query_token_not_accepted', () => {
  const wall = createAuthWall({ host: '127.0.0.1', token: 'geheim' })
  eq(wall.authorize(req('/api/events/stream?token=geheim')).status, 401)
  eq(wall.authorize(req('/api/events/stream?after=1')).status, 401)
})

test('api.auth.non_api_path_allowed', () => {
  const wall = createAuthWall({ host: '0.0.0.0', token: 'geheim' })
  eq(wall.authorize(req('/')), { ok: true })
  eq(wall.authorize(req('/assets/app.js')), { ok: true })
  eq(wall.authorize(req('/favicon.ico')), { ok: true })
})
