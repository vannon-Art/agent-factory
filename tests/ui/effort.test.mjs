// Pflichtfaelle fuer Laufdauer-/Effort-UI: Normalisierung, ehrliche Labels,
// Profilwerte, API-Payloads, Snapshot-Zustand, Routine-Events und Loop-Guard.
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import {
  normalizeEffort,
  effortModeLabel,
  effortSourceLabel,
  formatTimeout,
  effortProfile,
  effortProfileRows,
  validateEffortMode,
  effortErrorMessage,
  saveEffort,
} from '../../factory/app/client/effort.mjs'
import { createApiClient } from '../../factory/app/client/api.mjs'
import { createUiState, applySnapshot } from '../../factory/app/client/store.mjs'
import { eventLabel, eventDetail, jobEffort, effortSummary, loopGuardSummary } from '../../factory/app/client/leitstand.mjs'

export const required = [
  'ui.effort.normalize_effort_snapshot',
  'ui.effort.mode_and_source_labels',
  'ui.effort.profile_rows_and_timeout',
  'ui.effort.validate_mode',
  'ui.effort.save_effort_success',
  'ui.effort.save_effort_errors',
  'ui.effort.api_effort_and_evolution',
  'ui.effort.store_snapshot_effort',
  'ui.effort.event_labels_and_details',
  'ui.effort.job_effort_and_loop_guard',
]

const EFFORT = {
  mode: 'auto',
  source: 'config',
  modes: [
    { id: 'auto', label: 'Auto', auto: true },
    { id: 'quick', label: 'Schnell', auto: false },
    { id: 'balanced', label: 'Ausgewogen', auto: false },
    { id: 'thorough', label: 'Gruendlich', auto: false },
  ],
  profiles: {
    quick: { label: 'Schnell', profile: 'quick', maxSteps: 3, maxGenerations: 1, chainSteps: 3, timeoutMs: 60000 },
    balanced: { label: 'Ausgewogen', profile: 'balanced', maxSteps: 6, maxGenerations: 3, chainSteps: 12, timeoutMs: 120000 },
    thorough: { label: 'Gruendlich', profile: 'thorough', maxSteps: 12, maxGenerations: 5, chainSteps: 48, timeoutMs: 240000 },
  },
  auto: {
    thresholds: { smallMax: 3, mediumMax: 7 },
    sizes: [
      { id: 'small', label: 'Klein', profile: 'quick' },
      { id: 'medium', label: 'Mittel', profile: 'balanced' },
      { id: 'large', label: 'Gross', profile: 'thorough' },
    ],
  },
}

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

test('ui.effort.normalize_effort_snapshot', () => {
  const normalized = normalizeEffort(EFFORT)
  eq(normalized.mode, 'auto')
  eq(normalized.source, 'config')
  eq(normalized.modes.map((entry) => entry.id), ['auto', 'quick', 'balanced', 'thorough'])
  eq(normalized.profiles.quick.maxSteps, 3)
  eq(normalized.profiles.thorough.chainSteps, 48)
  eq(normalized.auto.thresholds, { smallMax: 3, mediumMax: 7 })
  eq(normalized.auto.sizes[2], { id: 'large', label: 'Gross', profile: 'thorough' })
  eq(normalizeEffort(null), null)
  eq(normalizeEffort({}), null)
  eq(normalizeEffort({ mode: '  ' }), null)
  eq(normalizeEffort('auto'), null)
  const messy = normalizeEffort({
    mode: ' quick ', source: ' env ',
    modes: [{ id: ' quick ', label: '' }, null, { id: '' }, 'x'],
    profiles: { quick: { maxSteps: '3', maxGenerations: 1.5, chainSteps: 3, timeoutMs: 60000 }, bad: null },
    auto: { thresholds: 'kaputt', sizes: [{ id: 'small', profile: 'quick' }, null] },
  })
  eq(messy.mode, 'quick')
  eq(messy.source, 'env')
  eq(messy.modes, [{ id: 'quick', label: 'Schnell', auto: false }])
  eq(messy.profiles.quick.maxSteps, null)
  eq(messy.profiles.quick.maxGenerations, null)
  eq(messy.profiles.quick.chainSteps, 3)
  eq(messy.auto.thresholds, null)
  eq(messy.auto.sizes, [{ id: 'small', label: 'small', profile: 'quick' }])
  notOk(JSON.stringify(normalized).includes('key'), 'Effort-Daten tragen keine Keys')
})

test('ui.effort.mode_and_source_labels', () => {
  eq(effortModeLabel('auto', EFFORT), 'Auto')
  eq(effortModeLabel('thorough', EFFORT), 'Gruendlich')
  eq(effortModeLabel('quick'), 'Schnell')
  eq(effortModeLabel('custom'), 'custom')
  eq(effortModeLabel(''), 'unbekannt')
  eq(effortSourceLabel('settings'), 'Eigene Einstellung')
  eq(effortSourceLabel('env'), 'Umgebung')
  eq(effortSourceLabel('config'), 'Konfiguration')
  eq(effortSourceLabel('default'), 'Standard')
  eq(effortSourceLabel('custom'), 'custom')
  eq(effortSourceLabel(null), 'unbekannt')
})

test('ui.effort.profile_rows_and_timeout', () => {
  eq(formatTimeout(60000), '1 min')
  eq(formatTimeout(120000), '2 min')
  eq(formatTimeout(90000), '90 s')
  eq(formatTimeout(0), 'unbekannt')
  eq(formatTimeout(null), 'unbekannt')
  eq(effortProfile(EFFORT, 'quick').maxSteps, 3)
  eq(effortProfile({ ...EFFORT, mode: 'balanced' }).profile, 'balanced')
  eq(effortProfile(EFFORT), null)
  eq(effortProfile(null, 'quick'), null)
  const rows = effortProfileRows(effortProfile(EFFORT, 'thorough'))
  eq(rows.map((row) => row.label), ['Schritte je Lauf', 'Generationen', 'Schrittbudget Kette', 'Zeitlimit'])
  eq(rows.map((row) => row.value), [12, 5, 48, '4 min'])
  eq(effortProfileRows(null), [])
})

test('ui.effort.validate_mode', () => {
  eq(validateEffortMode('quick', EFFORT), null)
  eq(validateEffortMode('auto', EFFORT), null)
  eq(validateEffortMode('quatsch', EFFORT), 'Modus unbekannt: quatsch')
  eq(validateEffortMode('', EFFORT), 'Modus fehlt.')
  eq(validateEffortMode('quick', null), null)
  eq(validateEffortMode('quatsch', null), 'Modus unbekannt: quatsch')
  includes(effortErrorMessage(new Error('kaputt')), 'kaputt')
  includes(effortErrorMessage(null), 'unerwarteter Fehler')
})

test('ui.effort.save_effort_success', async () => {
  const calls = []
  const api = {
    async setEffort(payload) {
      calls.push(payload)
      return { effort: { ...EFFORT, mode: payload.mode, source: 'settings' } }
    },
  }
  const result = await saveEffort(api, { mode: ' thorough ', workspace: 'alpha' })
  eq(result.ok, true)
  eq(calls, [{ mode: 'thorough', workspace: 'alpha' }])
  eq(result.effort.mode, 'thorough')
  eq(result.effort.source, 'settings')
  includes(result.message, 'Gruendlich')
  notOk(JSON.stringify(result).includes('key'), 'Erfolgstext enthaelt keine Keys')
})

test('ui.effort.save_effort_errors', async () => {
  const missingMode = await saveEffort({ setEffort: async () => ({ effort: EFFORT }) }, { mode: '  ' })
  eq(missingMode.ok, false)
  includes(missingMode.error, 'Modus fehlt')
  const missingApi = await saveEffort(null, { mode: 'quick' })
  eq(missingApi.ok, false)
  includes(missingApi.error, 'API fehlt')
  const thrown = await saveEffort({ setEffort: async () => { throw new Error('HTTP 500') } }, { mode: 'quick' })
  eq(thrown.ok, false)
  includes(thrown.error, 'HTTP 500')
  const invalid = await saveEffort({ setEffort: async () => ({ effort: null }) }, { mode: 'quick' })
  eq(invalid.ok, false)
  includes(invalid.error, 'Antwort ohne gueltige Effort-Daten')
})

test('ui.effort.api_effort_and_evolution', async () => {
  const { calls, fetchImpl } = fakeFetch((url) => {
    if (url.includes('/api/evolution/model')) return json(200, { config: { providerId: 'agnes', model: 'agnes-3.0-flash' } })
    if (url.includes('/api/evolution')) return json(200, { evolution: { config: {}, runs: [] } })
    if (url.includes('/api/effort')) return json(200, { effort: EFFORT })
    return json(404, { error: 'fehlt', code: 'not_found' })
  })
  const api = createApiClient({ fetchImpl, token: 't' })
  const evo = await api.getEvolution('alpha')
  eq(calls[0].url, '/api/evolution?workspace=alpha')
  eq(calls[0].init.method, 'GET')
  ok(evo.evolution)
  const saved = await api.setEvolutionModel({ providerId: 'agnes', model: 'agnes-3.0-flash', workspace: 'alpha' })
  eq(calls[1].url, '/api/evolution/model')
  eq(calls[1].init.method, 'PUT')
  eq(JSON.parse(calls[1].init.body), { providerId: 'agnes', model: 'agnes-3.0-flash', workspace: 'alpha' })
  eq(saved.config.model, 'agnes-3.0-flash')
  await api.setEvolutionModel({ providerId: 'nvidia', model: 'nvidia/nemotron-3.5-lightning-30b-a3b' })
  eq(JSON.parse(calls[2].init.body), { providerId: 'nvidia', model: 'nvidia/nemotron-3.5-lightning-30b-a3b' })
  const effort = await api.getEffort('alpha')
  eq(calls[3].url, '/api/effort?workspace=alpha')
  eq(effort.effort.mode, 'auto')
  await api.setEffort({ mode: 'thorough', workspace: 'alpha' })
  eq(calls[4].url, '/api/effort')
  eq(calls[4].init.method, 'PUT')
  eq(JSON.parse(calls[4].init.body), { mode: 'thorough', workspace: 'alpha' })
  await api.setEffort({ mode: 'quick' })
  eq(JSON.parse(calls[5].init.body), { mode: 'quick' })
  eq(calls[4].init.headers.authorization, 'Bearer t')
})

test('ui.effort.store_snapshot_effort', () => {
  eq(createUiState().effort, null)
  const state = applySnapshot(createUiState(), {
    lastSeq: 2, jobs: [], missions: [], deliverables: [], progression: [], threads: [], effort: EFFORT,
  })
  eq(state.effort.mode, 'auto')
  eq(state.effort.source, 'config')
  eq(state.effort.profiles.quick.maxSteps, 3)
  eq(state.effort.modes.length, 4)
  const without = applySnapshot(createUiState(), { lastSeq: 3, jobs: [], missions: [], deliverables: [], progression: [], threads: [] })
  eq(without.effort, null)
})

test('ui.effort.event_labels_and_details', () => {
  eq(eventLabel('evolution.routine.queued'), 'Routine eingereiht')
  eq(eventLabel('evolution.routine.completed'), 'Routine abgeschlossen')
  eq(eventLabel('evolution.routine.failed'), 'Routine gescheitert')
  eq(eventLabel('evolution.block.generated'), 'Baustein erzeugt')
  eq(eventLabel('evolution.intent.updated'), 'Intent aktualisiert')
  eq(eventLabel('evolution.model.changed'), 'Routine-Modell geaendert')
  eq(eventDetail({ type: 'evolution.routine.failed', payload: { runId: 'run-1', code: 'routine_invalid_phase2' } }), 'run-1 · routine_invalid_phase2')
  eq(eventDetail({ type: 'evolution.block.generated', payload: { runId: 'run-1', kind: 'skill', blockId: 'sb-1' } }), 'run-1 · skill · sb-1')
  eq(eventDetail({ type: 'evolution.model.changed', payload: { providerId: 'agnes', model: 'agnes-3.0-flash' } }), 'agnes/agnes-3.0-flash')
  eq(eventDetail({ type: 'evolution.routine.queued', payload: { runId: 'run-2', triggerJobId: 'job-9' } }), 'run-2 · Job job-9')
  eq(eventDetail({ type: 'evolution.routine.completed', payload: { runId: 'run-2', status: 'complete' } }), 'run-2 · complete')
  eq(eventDetail({ type: 'provider.resolved', payload: { providerId: 'nvidia', model: 'nemotron', keyName: 'KEY_1' } }), 'nvidia/nemotron')
})

test('ui.effort.job_effort_and_loop_guard', () => {
  const job = {
    id: 'j1', role: 'editor', state: 'complete',
    result: {
      steps: 2,
      effort: {
        mode: 'auto', profile: 'quick', label: 'Schnell', size: 'small', score: 2,
        maxSteps: 3, maxGenerations: 1, chainSteps: 3, timeoutMs: 60000, inheritedFrom: 'j0',
      },
    },
  }
  const effort = jobEffort(job)
  eq(effort.mode, 'auto')
  eq(effort.profile, 'quick')
  eq(effort.label, 'Schnell')
  eq(effort.size, 'small')
  eq(effort.score, 2)
  eq(effort.maxSteps, 3)
  eq(effort.maxGenerations, 1)
  eq(effort.chainSteps, 3)
  eq(effort.timeoutMs, 60000)
  eq(effort.inheritedFrom, 'j0')
  eq(effort.steps, 2)
  eq(effortSummary(job), 'Schnell · Auto/small · 3 Schritte · 1 Gen. · 2 genutzt')
  eq(jobEffort({ id: 'j2', result: {} }), null)
  eq(jobEffort(null), null)
  eq(effortSummary({ id: 'j2', result: {} }), '')
  eq(loopGuardSummary({ id: 'j2', result: {} }), null)
  const stopped = loopGuardSummary({ id: 'j3', result: { loopGuard: { stopped: true, reason: 'too_many_steps', evidence: ['j3', 'j2'] } } })
  eq(stopped.label, 'Zu viele Schritte')
  eq(stopped.evidence, ['j3', 'j2'])
  eq(stopped.usedSteps, null)
  const budget = loopGuardSummary({ id: 'j4', result: { loopGuard: { stopped: true, reason: 'step_budget_exceeded', evidence: ['j4'], usedSteps: 4, budget: 4 } } })
  eq(budget.label, 'Schrittbudget erschoepft')
  eq(budget.usedSteps, 4)
  eq(budget.budget, 4)
  eq(loopGuardSummary({ id: 'j5', result: { loopGuard: { stopped: true, reason: 'custom' } } }).label, 'custom')
  eq(loopGuardSummary({ id: 'j6', result: { loopGuard: { stopped: false, reason: 'x' } } }), null)
})
