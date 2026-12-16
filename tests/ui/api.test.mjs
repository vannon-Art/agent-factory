// API-Adapter der UI: echte Pfade, Token-Header, Fehlercodes statt Prosa.
import { test, eq, ok, rejects, throws } from '../helpers/harness.mjs'
import { createApiClient } from '../../factory/app/client/api.mjs'
import { CAST, figureForRole } from '../../factory/app/cast.mjs'

export const required = [
  'ui.api.snapshot_url',
  'ui.api.token_header',
  'ui.api.no_token_header_when_empty',
  'ui.api.error_code_from_body',
  'ui.api.non_json_error_status',
  'ui.api.create_job_body',
  'ui.api.apply_encodes_id',
  'ui.api.events_after_query',
  'ui.api.invalid_json_response_error',
  'ui.cast.core_figures',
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

test('ui.api.snapshot_url', async () => {
  const { calls, fetchImpl } = fakeFetch(() => json(200, { lastSeq: 1, jobs: [], deliverables: [], progression: [] }))
  const api = createApiClient({ fetchImpl, baseUrl: 'http://127.0.0.1:7717/' })
  const snap = await api.getSnapshot()
  eq(calls.length, 1)
  eq(calls[0].url, 'http://127.0.0.1:7717/api/snapshot')
  eq(calls[0].init.method, 'GET')
  eq(snap.lastSeq, 1)
})

test('ui.api.token_header', async () => {
  const { calls, fetchImpl } = fakeFetch(() => json(200, { ok: true }))
  const api = createApiClient({ fetchImpl, baseUrl: 'http://host', token: 'geheim-123' })
  await api.getSnapshot()
  eq(calls[0].init.headers.authorization, 'Bearer geheim-123')
  ok(calls[0].url.startsWith('http://host/api/'))
})

test('ui.api.no_token_header_when_empty', async () => {
  const { calls, fetchImpl } = fakeFetch(() => json(200, { ok: true }))
  const api = createApiClient({ fetchImpl })
  await api.getSnapshot()
  eq(calls[0].init.headers.authorization, undefined)
  eq(calls[0].url, '/api/snapshot')
})

test('ui.api.error_code_from_body', async () => {
  const { fetchImpl } = fakeFetch(() => json(401, { error: 'nicht autorisiert', code: 'unauthorized' }))
  const api = createApiClient({ fetchImpl })
  const error = await rejects(api.getSnapshot(), /nicht autorisiert/i)
  eq(error.code, 'unauthorized')
  eq(error.status, 401)
})

test('ui.api.non_json_error_status', async () => {
  const { fetchImpl } = fakeFetch(() => new Response('kaputt', { status: 500 }))
  const api = createApiClient({ fetchImpl })
  const error = await rejects(api.getSnapshot(), /HTTP 500/)
  eq(error.code, 'http_500')
})

test('ui.api.create_job_body', async () => {
  const { calls, fetchImpl } = fakeFetch(() => json(201, { job: { id: 'j1' } }))
  const api = createApiClient({ fetchImpl, token: 't' })
  const out = await api.createJob({ role: 'editor', goal: 'Setze den Wert.' })
  eq(out.job.id, 'j1')
  eq(calls[0].url, '/api/jobs')
  eq(calls[0].init.method, 'POST')
  eq(JSON.parse(calls[0].init.body), { role: 'editor', goal: 'Setze den Wert.' })
  await api.createJob({ role: 'editor', goal: 'Mit Stufe.', stage: 'implement' })
  eq(JSON.parse(calls[1].init.body), { role: 'editor', goal: 'Mit Stufe.', stage: 'implement' })
  eq(calls[1].init.headers.authorization, 'Bearer t')
})

test('ui.api.apply_encodes_id', async () => {
  const { calls, fetchImpl } = fakeFetch(() => json(200, { applied: ['a.txt'] }))
  const api = createApiClient({ fetchImpl })
  const out = await api.applyDeliverable('dlv-1/2')
  eq(out.applied, ['a.txt'])
  eq(calls[0].url, '/api/deliverables/dlv-1%2F2/apply')
  eq(calls[0].init.method, 'POST')
})

test('ui.api.events_after_query', async () => {
  const { calls, fetchImpl } = fakeFetch(() => json(200, { events: [], lastSeq: 0 }))
  const api = createApiClient({ fetchImpl })
  await api.getEvents(7)
  eq(calls[0].url, '/api/events?after=7')
  await api.getEvents()
  eq(calls[1].url, '/api/events?after=0')
})

test('ui.api.invalid_json_response_error', async () => {
  const { fetchImpl } = fakeFetch(() => new Response('<html>kein json</html>', { status: 200 }))
  const api = createApiClient({ fetchImpl })
  const error = await rejects(api.getSnapshot(), /JSON/i)
  eq(error.code, 'invalid_response')
  throws(() => createApiClient({ fetchImpl: null }), /fetch/i)
})

test('ui.cast.core_figures', () => {
  eq(CAST.length, 5)
  eq(CAST.map((figure) => figure.role).sort(), ['crosscheck', 'editor', 'evil-twin', 'main', 'orchestrator'])
  eq(figureForRole('orchestrator').name, 'Shinon')
  eq(figureForRole('orchestrator').accent, '#6ef7c8')
  eq(figureForRole('main').name, 'Vannon')
  eq(figureForRole('main').accent, '#ffae82')
  eq(figureForRole('editor').name, 'Lhytaria')
  eq(figureForRole('editor').accent, '#c29bff')
  eq(figureForRole('evil-twin').name, 'Lillith')
  eq(figureForRole('evil-twin').accent, '#ff5cae')
  eq(figureForRole('crosscheck').name, 'Jenova')
  eq(figureForRole('crosscheck').accent, '#78c8ff')
  eq(figureForRole('gibt-es-nicht'), null)
  ok(CAST.every((figure) => figure.id && figure.perspective))
})
