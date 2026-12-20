// Missions-UI: Snapshot-Wahrheit, ehrlicher job.assigned-Refresh, API-Start,
// Eingabevalidierung, Fehlermeldungen und Anzeigehelfer. Reine Module, kein DOM;
// die JSX-Verdrahtung wird im Browser-Slice (P0-3) geprueft.
import { test, eq, ok, notOk, includes, rejects } from '../helpers/harness.mjs'
import * as storeModule from '../../factory/app/client/store.mjs'
import { createApiClient } from '../../factory/app/client/api.mjs'

export const required = [
  'ui.missions.initial_and_snapshot_parse',
  'ui.missions.snapshot_sanitizes_and_dedupes',
  'ui.missions.snapshot_replaces_and_defaults_empty',
  'ui.missions.list_missions_copy',
  'ui.missions.job_assigned_requires_refresh',
  'ui.missions.job_assigned_flow_with_snapshot',
  'ui.missions.api_create_posts_trimmed_goal',
  'ui.missions.goal_validation_bounds',
  'ui.missions.start_rejects_invalid_without_api',
  'ui.missions.start_maps_api_error',
  'ui.missions.start_rejects_invalid_response',
  'ui.missions.error_messages_are_honest',
  'ui.missions.labels_and_job_refs',
]

const MISSIONS_MODULE = '../../factory/app/client/missions.mjs'

function loadMissions() {
  return import(MISSIONS_MODULE)
}

function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

function mission(over = {}) {
  return {
    id: 'mission-1',
    goal: 'Projekt bauen',
    stageIndex: 0,
    stage: 'plan',
    state: 'active',
    jobIds: ['job-1'],
    createdAt: 100,
    updatedAt: 200,
    ...over,
  }
}

function snapshot(over = {}) {
  return { lastSeq: 1, jobs: [], missions: [], deliverables: [], progression: [], ...over }
}

test('ui.missions.initial_and_snapshot_parse', () => {
  const initial = storeModule.createUiState()
  eq(initial.missions, [])
  const parsed = storeModule.applySnapshot(initial, snapshot({
    lastSeq: 9,
    jobs: [{ id: 'job-1', state: 'queued', role: 'orchestrator', goal: 'Projekt bauen' }],
    missions: [mission(), mission({ id: 'mission-2', goal: 'Zweiter Auftrag', stageIndex: 2, stage: 'implement', state: 'active', jobIds: ['job-2', 'job-3'], createdAt: 300, updatedAt: 400 })],
  }))
  eq(storeModule.listMissions(parsed), [
    mission(),
    mission({ id: 'mission-2', goal: 'Zweiter Auftrag', stageIndex: 2, stage: 'implement', state: 'active', jobIds: ['job-2', 'job-3'], createdAt: 300, updatedAt: 400 }),
  ])
  eq(parsed.jobs['job-1'].role, 'orchestrator')
  eq(parsed.order, ['job-1'])
})

test('ui.missions.snapshot_sanitizes_and_dedupes', () => {
  const raw = snapshot({
    lastSeq: 3,
    missions: [
      { id: '  m1  ', goal: '  Ziel mit Rand  ', stageIndex: 0, stage: '  plan  ', state: '  active  ', jobIds: [' j1 ', '', null, 'j2', 7], createdAt: 0, updatedAt: 123 },
      { id: 'm1', goal: 'Duplikat darf nicht gewinnen', stageIndex: 4, stage: 'harden', state: 'done', jobIds: [], createdAt: 9, updatedAt: 9 },
      { id: '   ', goal: 'ohne ID' },
      null,
      { id: 'm2', goal: 42, stageIndex: -1, stage: '   ', state: '  ', jobIds: 'j3', createdAt: 't', updatedAt: null },
    ],
  })
  const before = JSON.stringify(raw)
  const state = storeModule.applySnapshot(storeModule.createUiState(), raw)
  eq(storeModule.listMissions(state), [
    { id: 'm1', goal: 'Ziel mit Rand', stageIndex: 0, stage: 'plan', state: 'active', jobIds: ['j1', 'j2'], createdAt: 0, updatedAt: 123 },
    { id: 'm2', goal: '', stageIndex: null, stage: null, state: 'unbekannt', jobIds: [], createdAt: null, updatedAt: null },
  ])
  eq(JSON.stringify(raw), before, 'Snapshot darf nicht mutiert werden')
})

test('ui.missions.snapshot_replaces_and_defaults_empty', () => {
  const withMissions = storeModule.applySnapshot(storeModule.createUiState(), snapshot({ missions: [mission()] }))
  eq(storeModule.listMissions(withMissions).map((entry) => entry.id), ['mission-1'])
  const replaced = storeModule.applySnapshot(withMissions, snapshot({ lastSeq: 2, missions: [mission({ id: 'mission-2', goal: 'Neu' })] }))
  eq(storeModule.listMissions(replaced).map((entry) => entry.id), ['mission-2'], 'neuer Snapshot ersetzt die alte Missionsliste')
  for (const wrong of [undefined, null, 'keine liste', { id: 'm1' }]) {
    const state = storeModule.applySnapshot(storeModule.createUiState(), snapshot({ missions: wrong }))
    eq(storeModule.listMissions(state), [], `missions=${JSON.stringify(wrong)} muss leer bleiben`)
  }
  const legacy = storeModule.applySnapshot(storeModule.createUiState(), { lastSeq: 0, jobs: [], deliverables: [], progression: [] })
  eq(storeModule.listMissions(legacy), [], 'alter Snapshot ohne missions bleibt lesbar')
})

test('ui.missions.list_missions_copy', () => {
  const state = storeModule.applySnapshot(storeModule.createUiState(), snapshot({ missions: [mission()] }))
  const list = storeModule.listMissions(state)
  ok(Array.isArray(list))
  eq(list.map((entry) => entry.id), ['mission-1'])
  list.push({ id: 'fremd' })
  eq(storeModule.listMissions(state).map((entry) => entry.id), ['mission-1'], 'Rueckgabe ist eine Kopie')
  eq(storeModule.listMissions(null), [])
  eq(storeModule.listMissions({}), [])
})

test('ui.missions.job_assigned_requires_refresh', () => {
  for (const type of ['delivery.created', 'delivery.applied', 'job.started', 'job.completed', 'job.waiting', 'job.blocked', 'job.failed', 'thread.created', 'thread.message']) {
    eq(storeModule.needsSnapshotRefresh({ type }), true, `${type} muss Refresh ausloesen`)
  }
  eq(storeModule.needsSnapshotRefresh({ type: 'job.assigned' }), true, 'job.assigned muss Snapshot-Refresh ausloesen')
  for (const type of ['evolution.routine.completed', 'evolution.block.generated', 'evolution.intent.updated', 'evolution.model.changed']) {
    eq(storeModule.needsSnapshotRefresh({ type }), true, `${type} muss den offenen Werkstatt-Tab frisch laden`)
  }
  for (const event of [{ type: 'skill.learned' }, { type: 'skill.upgraded' }, { type: 'progression.level_up' }, { type: 'unbekannt' }, null, {}]) {
    eq(storeModule.needsSnapshotRefresh(event), false, `${JSON.stringify(event)} darf keinen Refresh ausloesen`)
  }
})

test('ui.missions.job_assigned_flow_with_snapshot', () => {
  const event = { seq: 1, type: 'job.assigned', jobId: 'job-1', payload: { state: 'queued', role: 'orchestrator', goal: 'Projekt bauen' } }
  let state = storeModule.applyEvent(storeModule.createUiState(), event)
  eq(state.lastSeq, 1)
  eq(state.jobs['job-1'].state, 'queued')
  eq(state.order, ['job-1'])
  eq(storeModule.needsSnapshotRefresh(event), true)
  state = storeModule.applySnapshot(state, snapshot({
    lastSeq: 1,
    jobs: [{ id: 'job-1', state: 'queued', role: 'orchestrator', goal: 'Projekt bauen' }],
    missions: [mission({ jobIds: ['job-1'] })],
  }))
  eq(state.needsResync, false)
  eq(storeModule.listMissions(state).map((entry) => entry.id), ['mission-1'])
  eq(storeModule.listMissions(state)[0].jobIds, ['job-1'])
})

test('ui.missions.api_create_posts_trimmed_goal', async () => {
  const mod = await loadMissions()
  const calls = []
  const fetchImpl = async (url, init) => {
    calls.push({ url, init })
    return json(201, { mission: mission({ id: 'mission-neu', goal: 'Projekt bauen', jobIds: ['job-neu'] }) })
  }
  const api = createApiClient({ fetchImpl, token: 'test-token-ui' })
  const result = await mod.startMission(api, '  Projekt bauen  ')
  eq(result.ok, true)
  eq(result.mission.id, 'mission-neu')
  eq(result.mission.jobIds, ['job-neu'])
  ok(typeof result.message === 'string' && result.message.includes('mission-neu') && result.message.includes('gestartet'))
  eq(calls.length, 1)
  eq(calls[0].url, '/api/missions')
  eq(calls[0].init.method, 'POST')
  eq(calls[0].init.headers['content-type'], 'application/json')
  eq(calls[0].init.headers.authorization, 'Bearer test-token-ui')
  eq(JSON.parse(calls[0].init.body), { goal: 'Projekt bauen' })
  const brokenApi = createApiClient({ fetchImpl: async () => json(201, {}), token: 'test-token-ui' })
  const error = await rejects(brokenApi.createMission('Ziel'), /Mission|ID|Antwort/i)
  eq(error.code, 'invalid_response')
  eq(error.status, 201)
})

test('ui.missions.goal_validation_bounds', async () => {
  const mod = await loadMissions()
  eq(mod.MISSION_GOAL_MAX, 4000)
  eq(mod.validateMissionGoal('  Ziel  '), { ok: true, goal: 'Ziel' })
  ok(mod.validateMissionGoal('x').ok)
  ok(mod.validateMissionGoal('x'.repeat(4000)).ok)
  eq(mod.validateMissionGoal(`  ${'x'.repeat(4000)}  `), { ok: true, goal: 'x'.repeat(4000) })
  for (const bad of ['', '   ', '\t\n', null, undefined, 123, {}, []]) {
    const result = mod.validateMissionGoal(bad)
    eq(result.ok, false, `${JSON.stringify(bad)} muss abgelehnt werden`)
    eq(result.code, 'goal_missing')
    ok(typeof result.error === 'string' && result.error.length > 0)
    eq(Object.prototype.hasOwnProperty.call(result, 'goal'), false)
  }
  for (const tooLong of ['x'.repeat(4001), `  ${'x'.repeat(4001)}  `]) {
    const result = mod.validateMissionGoal(tooLong)
    eq(result.ok, false)
    eq(result.code, 'goal_too_long')
    ok(typeof result.error === 'string' && result.error.length > 0)
    notOk(result.error.includes('gestartet'))
  }
})

test('ui.missions.start_rejects_invalid_without_api', async () => {
  const mod = await loadMissions()
  let calls = 0
  const api = { createMission: async () => { calls += 1; return { mission: mission() } } }
  for (const bad of ['', '   ', null, 99, 'x'.repeat(4001)]) {
    const result = await mod.startMission(api, bad)
    eq(result.ok, false)
    ok(result.code === 'goal_missing' || result.code === 'goal_too_long')
    ok(typeof result.error === 'string' && result.error.length > 0)
    notOk(result.error.includes('gestartet'))
  }
  eq(calls, 0, 'ungueltiges Ziel darf die API nicht rufen')
})

test('ui.missions.start_maps_api_error', async () => {
  const mod = await loadMissions()
  const failures = [
    { code: 'bad_request', status: 400, message: 'goal fehlt' },
    { code: 'unauthorized', status: 401, message: 'nicht autorisiert' },
    { code: 'mission_exists', status: 409, message: 'Mission existiert bereits' },
    { code: 'payload_too_large', status: 413, message: 'zu gross' },
    { code: 'internal_error', status: 500, message: 'kaputt' },
  ]
  for (const failure of failures) {
    let calls = 0
    const api = { createMission: async () => { calls += 1; throw Object.assign(new Error(failure.message), { code: failure.code, status: failure.status }) } }
    const result = await mod.startMission(api, 'Gueltiges Ziel')
    eq(calls, 1)
    eq(result.ok, false)
    eq(result.code, failure.code)
    ok(typeof result.error === 'string' && result.error.length > 0)
    ok(result.error.includes(failure.code), `Meldung muss Code ${failure.code} nennen`)
    ok(result.error.includes(String(failure.status)), `Meldung muss Status ${failure.status} nennen`)
    notOk(result.error.includes('gestartet'))
    eq(result.mission, undefined)
  }
  const network = { createMission: async () => { throw new Error('fetch failed') } }
  const offline = await mod.startMission(network, 'Gueltiges Ziel')
  eq(offline.ok, false)
  ok(typeof offline.error === 'string' && offline.error.includes('fetch failed'))
  notOk(offline.error.includes('gestartet'))
})

test('ui.missions.start_rejects_invalid_response', async () => {
  const mod = await loadMissions()
  for (const out of [{}, { mission: null }, { mission: { goal: 'x' } }, { mission: { id: '   ' } }, null]) {
    let calls = 0
    const api = { createMission: async () => { calls += 1; return out } }
    const result = await mod.startMission(api, 'Gueltiges Ziel')
    eq(calls, 1)
    eq(result.ok, false)
    eq(result.code, 'invalid_response')
    ok(typeof result.error === 'string' && result.error.length > 0)
    notOk(result.error.includes('gestartet'))
    eq(result.mission, undefined)
  }
})

test('ui.missions.error_messages_are_honest', async () => {
  const mod = await loadMissions()
  const cases = [
    [{ code: 'bad_request', status: 400, message: 'goal fehlt' }, /400/, /bad_request/],
    [{ code: 'unauthorized', status: 401, message: 'nicht autorisiert' }, /401/, /unauthorized/],
    [{ code: 'mission_exists', status: 409, message: 'Mission existiert bereits' }, /409/, /mission_exists/],
    [{ code: 'payload_too_large', status: 413, message: 'zu gross' }, /413/, /payload_too_large/],
    [{ code: 'internal_error', status: 500, message: 'kaputt' }, /500/, /internal_error/],
    [{ code: 'invalid_response', status: 201, message: 'Antwort ohne Mission-ID' }, /invalid_response/i, /ungültig|Mission-ID/i],
    [new Error('fetch failed'), /fetch failed/i, /netzwerk/i],
    [{ code: 'zauber', status: 418, message: 'Tee' }, /418|zauber/, /Tee|zauber|unbekannt/i],
  ]
  for (const [error, statusPattern, codePattern] of cases) {
    const text = mod.missionErrorMessage(error)
    ok(typeof text === 'string' && text.length > 0)
    ok(statusPattern.test(text), `Status/Code fehlt in ${text}`)
    ok(codePattern.test(text), `Klartext fehlt in ${text}`)
    notOk(text.includes('gestartet'), `Fehlermeldung darf keinen Erfolg behaupten: ${text}`)
    notOk(/Bearer\s/i.test(text), 'keine Auth-Header in Fehlermeldungen')
  }
  const auth = mod.missionErrorMessage({ code: 'unauthorized', status: 401, message: 'x' })
  ok(/Token|autorisiert/i.test(auth))
  const unknown = mod.missionErrorMessage(null)
  ok(typeof unknown === 'string' && unknown.length > 0)
  notOk(unknown.includes('gestartet'))
})

test('ui.missions.labels_and_job_refs', async () => {
  const mod = await loadMissions()
  eq(mod.missionStateLabel('active'), 'aktiv')
  eq(mod.missionStateLabel('done'), 'abgeschlossen')
  eq(mod.missionStateLabel('failed'), 'gescheitert')
  eq(mod.missionStateLabel('blocked'), 'blockiert')
  eq(mod.missionStateLabel(''), 'unbekannt')
  eq(mod.missionStateLabel('irgendwas'), 'unbekannt')
  eq(mod.missionStageLabel({ stageIndex: 0, stage: 'plan' }), 'Etappe 1/7 · Plan')
  eq(mod.missionStageLabel({ stageIndex: 6, stage: 'push' }), 'Etappe 7/7 · Auslieferung')
  eq(mod.missionStageLabel({ stageIndex: 2, stage: 'implement' }), 'Etappe 3/7 · Umsetzung')
  eq(mod.missionStageLabel({ stageIndex: 2, stage: null }), 'Etappe 3/7 · unbekannt')
  eq(mod.missionStageLabel({ stageIndex: -1, stage: 'plan' }), 'Etappe unbekannt')
  eq(mod.missionStageLabel(null), 'Etappe unbekannt')
  const conflict = mod.missionErrorMessage({ code: 'mission_exists', status: 409, message: 'Mission existiert bereits: m-1' })
  includes(conflict, 'mission_exists')
  includes(conflict, 'm-1')
  notOk(/existiert bereits.*existiert bereits/i.test(conflict), '409-Text wird nicht doppelt genannt')
  const jobs = [
    { id: 'job-1', role: 'orchestrator', state: 'queued' },
    { id: 'job-2', state: 'running' },
  ]
  eq(mod.missionJobRefs({ jobIds: ['job-1', 'job-2', 'job-3'] }, jobs), [
    { id: 'job-1', role: 'orchestrator', state: 'queued' },
    { id: 'job-2', role: null, state: 'running' },
    { id: 'job-3', role: null, state: null },
  ])
  eq(mod.missionJobRefs({ jobIds: ['job-1', 7, '  ', null] }, []), [{ id: 'job-1', role: null, state: null }])
  eq(mod.missionJobRefs({}, null), [])
})
