// Pflichtfaelle fuer die Auth-Wand und Aufruferrollen: exponierter Host ohne
// Token verboten, Loopback frei als local-owner, Operator-Token nur per Header,
// Registry-Kandidat nur auf der Approval-Route, /api/health immer frei.
import { test, eq, ok, notOk, includes, throws } from '../helpers/harness.mjs'
import { createAuthWall, isLoopbackHost, isApprovalPath } from '../../factory/api/auth.mjs'
import { createApiServer } from '../../factory/api/server.mjs'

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
  'api.auth.approver_token_only_on_approval',
  'api.auth.local_owner_quorum_one',
  'api.auth.exposed_requires_token',
]

const req = (url, headers = {}, method = 'GET') => ({ url, headers, method })
const bearer = (token) => ({ authorization: `Bearer ${token}` })
const PUBLIC = { ok: true, principal: { kind: 'public' } }
const OPERATOR = { ok: true, principal: { kind: 'operator' } }
const LOCAL = { ok: true, principal: { kind: 'local-owner' } }
const APPROVAL = '/api/workspaces/default/github/pull-requests/7/approval'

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
  notOk(isLoopbackHost('127.999.999.999'))
  notOk(isLoopbackHost('127.0.0.256'))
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
  eq(wall.authorize(req('/api/snapshot')), LOCAL)
  eq(wall.authorize(req('/api/jobs')), LOCAL)
})

test('api.auth.health_always_free', () => {
  const wall = createAuthWall({ host: '127.0.0.1', token: 'geheim' })
  eq(wall.required, true)
  eq(wall.authorize(req('/api/health')), PUBLIC)
  eq(wall.authorize(req('/api/health?x=1')), PUBLIC)
  const exposed = createAuthWall({ host: '0.0.0.0', token: 'geheim' })
  eq(exposed.authorize(req('/api/health')), PUBLIC)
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
  eq(wall.authorize(req('/api/snapshot', bearer('geheim'))), OPERATOR)
  ok(wall.authorize(req('/api/snapshot', { authorization: 'bearer geheim' })).ok, 'Schema gross/klein egal')
})

test('api.auth.x_factory_token_header', () => {
  const wall = createAuthWall({ host: '0.0.0.0', token: 'geheim' })
  eq(wall.authorize(req('/api/jobs', { 'x-factory-token': 'geheim' })), OPERATOR)
  eq(wall.authorize(req('/api/jobs', { 'X-Factory-Token': 'geheim' })), OPERATOR)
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
  eq(wall.authorize(req('/')), PUBLIC)
  eq(wall.authorize(req('/assets/app.js')), PUBLIC)
  eq(wall.authorize(req('/favicon.ico')), PUBLIC)
})

test('api.auth.local_owner_quorum_one', () => {
  const wall = createAuthWall({ host: '127.0.0.1', token: '' })
  eq(wall.authorize(req('/api/snapshot')), LOCAL)
  eq(wall.authorize(req('/api/snapshot', bearer('anna-token'))), LOCAL, 'Token ohne Operator-Konfiguration wird auf Nicht-Approval-Routen ignoriert')
  eq(wall.authorize(req(APPROVAL, bearer('anna-token'), 'POST')), { ok: true, principal: { kind: 'approver-token', token: 'anna-token' } })
  eq(wall.authorize(req(APPROVAL, {}, 'POST')), LOCAL)
  ok(isApprovalPath(APPROVAL, 'POST'))
  ok(isApprovalPath('/api/workspaces/alpha/github/pull-requests/12/approval?x=1'.split('?')[0], 'post'))
  notOk(isApprovalPath(APPROVAL, 'GET'))
  notOk(isApprovalPath('/api/workspaces/default/github/pull-requests/7/merge', 'POST'))
  notOk(isApprovalPath('/api/workspaces/default/github/pull-requests/7/approval/', 'POST'))
})

test('api.auth.approver_token_only_on_approval', async () => {
  const wall = createAuthWall({ host: '127.0.0.1', token: 'geheim' })
  eq(wall.authorize(req(APPROVAL, bearer('anna-token'), 'POST')), { ok: true, principal: { kind: 'approver-token', token: 'anna-token' } })
  eq(wall.authorize(req(APPROVAL, { 'x-factory-token': 'ben-token' }, 'POST')), { ok: true, principal: { kind: 'approver-token', token: 'ben-token' } })
  eq(wall.authorize(req('/api/snapshot', bearer('anna-token'))).status, 401)
  eq(wall.authorize(req('/api/workspaces/default/github/pull-requests/7/merge', bearer('anna-token'), 'POST')).status, 401)
  eq(wall.authorize(req(APPROVAL, bearer('anna-token'), 'GET')).status, 401)
  eq(wall.authorize(req(APPROVAL, {}, 'POST')).status, 401)
  eq(wall.authorize(req(APPROVAL, bearer('geheim'), 'POST')), OPERATOR)
  const runtime = {
    store: { listJobs: () => [], listMissions: () => [], listSkillProgress: () => [] },
    eventLog: { lastSeq: () => 0, list: () => [] },
    skillEngine: { list: () => [] },
  }
  const api = createApiServer({ runtime, auth: wall, autoTick: false })
  const started = await api.start({ port: 0, host: '127.0.0.1' })
  try {
    const approval = await fetch(`${started.url}${APPROVAL}`, {
      method: 'POST', headers: { ...bearer('anna-token'), 'content-type': 'application/json' }, body: '{}',
    })
    eq(approval.status, 404, 'Registry-Kandidat passiert die Wand bis zur noch fehlenden Route')
    const snap = await fetch(`${started.url}/api/snapshot`, { headers: bearer('anna-token') })
    eq(snap.status, 401)
    const anonymous = await fetch(`${started.url}${APPROVAL}`, { method: 'POST' })
    eq(anonymous.status, 401)
  } finally {
    await api.close()
  }
})

test('api.auth.exposed_requires_token', () => {
  throws(() => createAuthWall({ host: '0.0.0.0', token: '' }), /FACTORY_AUTH_TOKEN/)
  throws(() => createAuthWall({ host: '::', token: '' }), /FACTORY_AUTH_TOKEN/)
  const wall = createAuthWall({ host: '0.0.0.0', token: 'geheim' })
  eq(wall.required, true)
  eq(wall.authorize(req('/api/snapshot')).status, 401)
  eq(wall.authorize(req('/api/snapshot', bearer('geheim'))), OPERATOR)
  eq(wall.authorize(req(APPROVAL, bearer('registry-token'), 'POST')), { ok: true, principal: { kind: 'approver-token', token: 'registry-token' } })
})
