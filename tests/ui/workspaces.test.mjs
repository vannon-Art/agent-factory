// Workspace-UI-Basis: Parser, Auswahl-Normalisierung, Query-Bau, ehrliche
// Fehlermeldungen, Workspace-Parameter im API-Client und Missions-Passthrough.
// Reine Module, kein DOM; die sichtbare Auswahl wird im Browser-Slice geprueft.
import { test, eq, ok, notOk, includes, rejects } from '../helpers/harness.mjs'
import {
  parseWorkspaces,
  normalizeWorkspaceSelection,
  withWorkspaceQuery,
  workspaceErrorMessage,
  workspaceNameError,
  createLatestGuard,
} from '../../factory/app/client/workspaces.mjs'
import { createApiClient } from '../../factory/app/client/api.mjs'
import { startMission } from '../../factory/app/client/missions.mjs'

export const required = [
  'ui.workspaces.parse_list_sanitizes',
  'ui.workspaces.selection_normalized',
  'ui.workspaces.query_builder',
  'ui.workspaces.latest_guard',
  'ui.workspaces.error_messages_honest',
  'ui.workspaces.api_snapshot_workspace',
  'ui.workspaces.api_job_workspace',
  'ui.workspaces.api_mission_workspace',
  'ui.workspaces.api_events_and_list',
  'ui.workspaces.start_mission_passthrough',
  'ui.workspaces.start_mission_errors_honest',
  'ui.workspaces.location_sanitized',
  'ui.workspaces.name_validation',
  'ui.workspaces.api_manage_workspaces',
]

function fakeFetch(handler) {
  const calls = []
  const fetchImpl = async (url, init) => {
    calls.push({ url, init })
    return handler(url, init)
  }
  return { calls, fetchImpl }
}

function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

test('ui.workspaces.parse_list_sanitizes', () => {
  const payload = {
    workspaces: [
      { id: 'alpha', label: 'Alpha', readOnly: true, available: false, source: 'registry', root: '/geheimer/pfad' },
      { id: 'default', label: 'Default', readOnly: false, available: true, source: 'default' },
      { id: 'beta', label: 'Beta', readOnly: false, available: true, source: 'registry' },
      { id: 'alpha', label: 'Alpha Duplikat', readOnly: false, available: true, source: 'registry' },
      { id: '   ', label: 'Leer', readOnly: false, available: true, source: 'registry' },
      null,
      'kein-objekt',
    ],
  }
  const parsed = parseWorkspaces(payload)
  eq(parsed.map((entry) => entry.id), ['default', 'alpha', 'beta'])
  eq(parsed[0].label, 'Default')
  eq(parsed[0].readOnly, false)
  eq(parsed[0].available, true)
  eq(typeof parsed[0].readOnly, 'boolean')
  eq(typeof parsed[0].available, 'boolean')
  const alpha = parsed.find((entry) => entry.id === 'alpha')
  eq(alpha.label, 'Alpha', 'erster gueltiger Eintrag gewinnt gegen Duplikat')
  eq(alpha.readOnly, true)
  eq(alpha.available, false)
  eq(alpha.source, 'registry')
  ok(parsed.every((entry) => !Object.hasOwn(entry, 'root')), 'Host-Pfad darf nicht in die UI wandern')
  notOk(JSON.stringify(parsed).includes('geheimer'), 'Host-Pfad darf nicht serialisiert werden')
  eq(parseWorkspaces({ workspaces: 'kaputt' }), [])
  eq(parseWorkspaces({}), [])
  eq(parseWorkspaces(null), [])
  eq(parseWorkspaces(undefined), [])
})

test('ui.workspaces.selection_normalized', () => {
  const list = parseWorkspaces({
    workspaces: [
      { id: 'alpha', label: 'Alpha', readOnly: false, available: true, source: 'registry' },
      { id: 'default', label: 'Default', readOnly: false, available: true, source: 'default' },
      { id: 'beta', label: 'Beta', readOnly: true, available: true, source: 'env' },
    ],
  })
  eq(normalizeWorkspaceSelection(list, 'alpha'), 'alpha')
  eq(normalizeWorkspaceSelection(list, 'beta'), 'beta')
  eq(normalizeWorkspaceSelection(list, 'gibt-es-nicht'), 'default')
  eq(normalizeWorkspaceSelection(list, ''), 'default')
  const withoutDefault = list.filter((entry) => entry.id !== 'default')
  eq(normalizeWorkspaceSelection(withoutDefault, 'gibt-es-nicht'), 'alpha')
  eq(normalizeWorkspaceSelection([], 'alpha'), '')
  eq(normalizeWorkspaceSelection([], undefined), '')
})

test('ui.workspaces.query_builder', () => {
  eq(withWorkspaceQuery('/api/snapshot', 'alpha'), '/api/snapshot?workspace=alpha')
  eq(withWorkspaceQuery('/api/snapshot', 'a b/c'), '/api/snapshot?workspace=a%20b%2Fc')
  eq(withWorkspaceQuery('/api/events?after=7', 'alpha'), '/api/events?after=7&workspace=alpha')
  eq(withWorkspaceQuery('/api/snapshot', undefined), '/api/snapshot')
  eq(withWorkspaceQuery('/api/snapshot', null), '/api/snapshot')
  eq(withWorkspaceQuery('/api/snapshot', ''), '/api/snapshot')
  eq(withWorkspaceQuery('/api/snapshot', '   '), '/api/snapshot')
})

test('ui.workspaces.latest_guard', () => {
  const guard = createLatestGuard()
  const first = guard.begin()
  ok(guard.isCurrent(first))
  const second = guard.begin()
  ok(second > first, 'Token muss monoton wachsen')
  notOk(guard.isCurrent(first), 'alter Lauf darf nach neuem begin nicht mehr gelten')
  ok(guard.isCurrent(second))
  notOk(guard.isCurrent(0))
  notOk(guard.isCurrent(undefined))
  const third = guard.begin()
  notOk(guard.isCurrent(second))
  ok(guard.isCurrent(third))
})

test('ui.workspaces.error_messages_honest', () => {
  const cases = [
    [{ code: 'unauthorized', status: 401, message: 'nicht autorisiert' }, 'unauthorized', '401'],
    [{ code: 'bad_request', status: 400, message: 'workspace fehlt' }, 'bad_request', '400'],
    [{ code: 'unknown_workspace', status: 400, message: 'Workspace unbekannt' }, 'unknown_workspace', '400'],
    [{ code: 'workspace_read_only', status: 409, message: 'nur lesen' }, 'workspace_read_only', '409'],
    [{ code: 'workspace_busy', status: 409, message: 'aktive Jobs' }, 'workspace_busy', '409'],
    [{ code: 'workspace_missing', status: 404, message: 'fehlt' }, 'workspace_missing', '404'],
  ]
  for (const [error, code, status] of cases) {
    const text = workspaceErrorMessage(error)
    ok(typeof text === 'string' && text.trim().length > 0, `Meldung fuer ${code} fehlt`)
    includes(text.toLowerCase(), code.toLowerCase())
    includes(text, status)
    notOk(/erfolgreich|erfolg\b/i.test(text), `Meldung darf keinen Erfolg behaupten: ${text}`)
  }
  const network = workspaceErrorMessage(new Error('fetch failed'))
  ok(typeof network === 'string' && /netzwerk|nicht erreichbar|fehlgeschlagen/i.test(network), network)
  notOk(/erfolgreich|erfolg\b/i.test(network))
})

test('ui.workspaces.api_snapshot_workspace', async () => {
  const { calls, fetchImpl } = fakeFetch(() => json(200, { lastSeq: 1, jobs: [], deliverables: [], progression: [] }))
  const api = createApiClient({ fetchImpl, token: 't' })
  await api.getSnapshot('alpha')
  eq(calls[0].url, '/api/snapshot?workspace=alpha')
  eq(calls[0].init.method, 'GET')
  eq(calls[0].init.headers.authorization, 'Bearer t')
  await api.getSnapshot()
  eq(calls[1].url, '/api/snapshot')
  await api.getSnapshot('a b')
  eq(calls[2].url, '/api/snapshot?workspace=a%20b')
})

test('ui.workspaces.api_job_workspace', async () => {
  const { calls, fetchImpl } = fakeFetch(() => json(201, { job: { id: 'j1' } }))
  const api = createApiClient({ fetchImpl, token: 't' })
  await api.createJob({ role: 'editor', goal: 'Ziel' })
  eq(calls[0].url, '/api/jobs')
  eq(calls[0].init.method, 'POST')
  eq(JSON.parse(calls[0].init.body), { role: 'editor', goal: 'Ziel' })
  await api.createJob({ role: 'editor', goal: 'Ziel', stage: 'implement' })
  eq(JSON.parse(calls[1].init.body), { role: 'editor', goal: 'Ziel', stage: 'implement' })
  await api.createJob({ role: 'editor', goal: 'Ziel', workspace: 'alpha' })
  eq(JSON.parse(calls[2].init.body), { role: 'editor', goal: 'Ziel', workspace: 'alpha' })
  eq(calls[2].init.headers.authorization, 'Bearer t')
})

test('ui.workspaces.api_mission_workspace', async () => {
  const { calls, fetchImpl } = fakeFetch(() => json(201, { mission: { id: 'm1', goal: 'Ziel' } }))
  const api = createApiClient({ fetchImpl, token: 't' })
  await api.createMission('Ziel')
  const first = JSON.parse(calls[0].init.body)
  eq(first, { goal: 'Ziel' })
  eq(Object.keys(first), ['goal'])
  await api.createMission({ goal: 'Ziel', workspace: 'beta' })
  eq(calls[1].url, '/api/missions')
  eq(calls[1].init.method, 'POST')
  eq(JSON.parse(calls[1].init.body), { goal: 'Ziel', workspace: 'beta' })
  await api.createMission({ goal: 'Nur Ziel' })
  eq(JSON.parse(calls[2].init.body), { goal: 'Nur Ziel' })
  eq(calls[2].init.headers.authorization, 'Bearer t')
})

test('ui.workspaces.api_events_and_list', async () => {
  const { calls, fetchImpl } = fakeFetch((url) => {
    if (url === '/api/workspaces') {
      return json(200, { workspaces: [{ id: 'default', label: 'Default', readOnly: false, available: true, source: 'default' }] })
    }
    return json(200, { events: [], lastSeq: 0 })
  })
  const api = createApiClient({ fetchImpl, token: 't' })
  await api.getEvents(7)
  eq(calls[0].url, '/api/events?after=7')
  await api.getEvents(7, 'alpha')
  eq(calls[1].url, '/api/events?after=7&workspace=alpha')
  await api.getEvents(0, 'a b')
  eq(calls[2].url, '/api/events?after=0&workspace=a%20b')
  const listed = await api.listWorkspaces()
  eq(calls[3].url, '/api/workspaces')
  eq(calls[3].init.method, 'GET')
  eq(calls[3].init.headers.authorization, 'Bearer t')
  eq(listed.workspaces.map((entry) => entry.id), ['default'])
  const failing = createApiClient({ fetchImpl: fakeFetch(() => json(401, { error: 'nicht autorisiert', code: 'unauthorized' })).fetchImpl })
  const error = await rejects(failing.listWorkspaces(), /nicht autorisiert/i)
  eq(error.code, 'unauthorized')
  eq(error.status, 401)
})

test('ui.workspaces.start_mission_passthrough', async () => {
  const received = []
  const api = {
    async createMission(input) {
      received.push(input)
      return { mission: { id: 'mission-9', goal: 'Ziel' } }
    },
  }
  const withWorkspace = await startMission(api, '  Ziel  ', { workspace: 'alpha' })
  eq(received[0], { goal: 'Ziel', workspace: 'alpha' })
  eq(withWorkspace.ok, true)
  eq(withWorkspace.mission.id, 'mission-9')
  includes(withWorkspace.message, 'mission-9')
  const plain = await startMission(api, '  Ziel  ')
  eq(received[1], 'Ziel', 'ohne Workspace bleibt der bisherige Aufruf erhalten')
  eq(plain.ok, true)
})

test('ui.workspaces.start_mission_errors_honest', async () => {
  let called = false
  const api = { async createMission() { called = true; return { mission: { id: 'm1' } } } }
  const invalid = await startMission(api, '   ', { workspace: 'alpha' })
  eq(invalid.ok, false)
  eq(invalid.code, 'goal_missing')
  eq(called, false)

  const readOnlyApi = {
    async createMission() {
      const error = new Error('nur lesen')
      error.code = 'workspace_read_only'
      error.status = 409
      throw error
    },
  }
  const blocked = await startMission(readOnlyApi, 'Ziel', { workspace: 'alpha' })
  eq(blocked.ok, false)
  eq(blocked.code, 'workspace_read_only')
  eq(blocked.status, 409)
  includes(blocked.error, 'workspace_read_only')
  includes(blocked.error, '409')

  const unauthorizedApi = {
    async createMission() {
      const error = new Error('nicht autorisiert')
      error.code = 'unauthorized'
      error.status = 401
      throw error
    },
  }
  const denied = await startMission(unauthorizedApi, 'Ziel', { workspace: 'alpha' })
  eq(denied.ok, false)
  eq(denied.code, 'unauthorized')
  includes(denied.error, '401')
  ok(/autorisiert/i.test(denied.error))

  const emptyApi = { async createMission() { return { mission: {} } } }
  const broken = await startMission(emptyApi, 'Ziel', { workspace: 'alpha' })
  eq(broken.ok, false)
  eq(broken.code, 'invalid_response')
  ok(/Mission-ID/i.test(broken.error))
})

test('ui.workspaces.location_sanitized', () => {
  const parsed = parseWorkspaces({
    workspaces: [
      { id: 'alpha', label: 'Alpha', readOnly: false, available: true, source: 'registry', managed: true, location: '.factory/workspaces/alpha' },
      { id: 'beta', label: 'Beta', readOnly: false, available: true, source: 'registry', location: '/etc/passwd' },
      { id: 'gamma', label: 'Gamma', readOnly: false, available: true, source: 'registry', location: '../geheim' },
      { id: 'delta', label: 'Delta', readOnly: false, available: true, source: 'registry', location: 'C:\\Users\\x' },
      { id: 'eps', label: 'Eps', readOnly: false, available: true, source: 'registry' },
    ],
  })
  eq(parsed.find((entry) => entry.id === 'alpha').location, '.factory/workspaces/alpha')
  eq(parsed.find((entry) => entry.id === 'alpha').managed, true)
  eq(parsed.find((entry) => entry.id === 'beta').managed, false)
  for (const id of ['beta', 'gamma', 'delta', 'eps']) {
    notOk(Object.hasOwn(parsed.find((entry) => entry.id === id), 'location'), `${id} bekommt keinen Pfad`)
  }
  notOk(JSON.stringify(parsed).includes('geheim'))
})

test('ui.workspaces.name_validation', () => {
  eq(workspaceNameError('todo-shell'), '')
  eq(workspaceNameError('A_1'), '')
  for (const bad of ['', '   ', 'bad name', '-start', '_start', 'a/b', 'a.b', 'x'.repeat(65), null]) {
    ok(workspaceNameError(bad).length > 0, `Name muss abgelehnt werden: ${String(bad)}`)
  }
})

test('ui.workspaces.api_manage_workspaces', async () => {
  const created = fakeFetch(() => json(201, { workspace: { id: 'alpha', label: 'alpha', readOnly: false, available: true, source: 'registry', location: '.factory/workspaces/alpha' } }))
  const api = createApiClient({ fetchImpl: created.fetchImpl, token: 't' })
  const out = await api.createWorkspace({ name: 'alpha' })
  eq(out.workspace.id, 'alpha')
  eq(created.calls[0].url, '/api/workspaces')
  eq(created.calls[0].init.method, 'POST')
  eq(JSON.parse(created.calls[0].init.body), { name: 'alpha' })
  eq(created.calls[0].init.headers.authorization, 'Bearer t')
  const removed = fakeFetch(() => json(200, { removed: true, id: 'alpha' }))
  const api2 = createApiClient({ fetchImpl: removed.fetchImpl })
  await api2.deleteWorkspace('a b/c')
  eq(removed.calls[0].url, '/api/workspaces/a%20b%2Fc')
  eq(removed.calls[0].init.method, 'DELETE')
  const broken = fakeFetch(() => json(201, { workspace: {} }))
  const api3 = createApiClient({ fetchImpl: broken.fetchImpl })
  await rejects(api3.createWorkspace({ name: 'alpha' }), /Workspace-ID/i)
  const denied = createApiClient({ fetchImpl: fakeFetch(() => json(401, { error: 'nicht autorisiert', code: 'unauthorized' })).fetchImpl })
  const error = await rejects(denied.deleteWorkspace('default'), /nicht autorisiert/)
  eq(error.code, 'unauthorized')
  eq(error.status, 401)
})
