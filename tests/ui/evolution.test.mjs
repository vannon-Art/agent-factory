// Pflichtfaelle fuer die Evolution-UI-Helfer: ehrliche Normalisierung,
// Modellwahl-Validierung, Labels, Zeit/Fehlertexte und keine Key-Leaks.
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import {
  normalizeEvolution,
  providerOptions,
  modelOptions,
  initialSelection,
  validateSelection,
  statusLabel,
  sourceLabel,
  formatTimestamp,
  errorMessage,
  providerBadges,
  evolutionCounts,
  phaseSummary,
  noteSummary,
} from '../../factory/app/client/evolution.mjs'

export const required = [
  'ui.evolution.normalize_snapshot',
  'ui.evolution.provider_and_model_options',
  'ui.evolution.initial_selection',
  'ui.evolution.validate_selection',
  'ui.evolution.status_and_source_labels',
  'ui.evolution.timestamps_and_errors',
  'ui.evolution.provider_badges_and_counts',
  'ui.evolution.phase_summary',
  'ui.evolution.note_summary',
  'ui.evolution.no_keys_leak',
  'ui.evolution.empty_and_invalid_inputs',
  'ui.evolution.history_note_reads_plain',
]

const CONFIG = {
  providerId: 'agnes',
  model: 'agnes-2.5-flash',
  source: 'settings',
  providers: [
    {
      id: 'nvidia', name: 'NVIDIA NIM', free: true, available: true,
      defaultModel: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
      models: ['nvidia/nemotron-3.5-lightning-30b-a3b'],
    },
    {
      id: 'agnes', name: 'Agnes AI', free: true, available: false,
      defaultModel: 'agnes-3.0-flash',
      models: [{ id: 'agnes-3.0-flash' }, { id: 'agnes-2.5-flash' }, { id: 'agnes-2.5-flash' }],
    },
  ],
}

const SNAPSHOT = {
  evolution: {
    config: CONFIG,
    runs: [
      {
        id: 'run-1', status: 'complete', triggerJobId: 'job-1', task: 'Schaerfe den Prompt.',
        providerId: 'agnes', model: 'agnes-3.0-flash', error: null, createdAt: 1790000000000, updatedAt: 1790000001000,
        phase1: { summary: 'Ein Lauf ohne Beleg.', anomalies: ['missing_evidence'], priorities: ['Belegpflicht'], task: 'Schaerfe den Prompt.' },
        phase2: {
          promptBlocks: [{ id: 'pb-1', role: 'editor', part: 'guidance', title: 'Belegpflicht', weight: 3 }],
          skillBlocks: [{ id: 'sb-1', skillId: 'learned-check', title: 'Pruefung', roles: ['editor'], stages: ['implement'], weight: 2 }],
          intents: [{ id: 'intent-1', title: 'Belege' }],
        },
      },
      { id: 'run-2', status: 'failed', error: 'routine_invalid_phase2: Phase 2 fehlt.', createdAt: 1790000002000 },
    ],
    promptBlocks: [
      { id: 'pb-1', role: 'editor', part: 'guidance', title: 'Belegpflicht', body: 'Nenne Pfad und Zeile.', weight: 3, status: 'active', source: 'routine', evidence: 'Lauf 1', createdAt: 1790000000000 },
    ],
    skillBlocks: [
      { id: 'sb-1', skillId: 'learned-check', title: 'Pruefung', body: 'Pruefe die Datei.', roles: ['editor'], stages: ['implement'], weight: 2, status: 'active', source: 'routine' },
    ],
    intents: [
      { id: 'intent-1', title: 'Belege', role: 'editor', stage: 'implement', skillId: 'learned-check', part: 'guidance', weight: 3, rationale: 'Belege fehlten.', sourceRunId: 'run-1', status: 'active' },
    ],
    notes: [
      { id: 'note-1', runId: 'run-1', kind: 'phase2', content: '{"summary":"ok"}', createdAt: 1790000000000 },
    ],
  },
}

test('ui.evolution.normalize_snapshot', () => {
  const view = normalizeEvolution(SNAPSHOT)
  eq(view.config.providerId, 'agnes')
  eq(view.config.model, 'agnes-2.5-flash')
  eq(view.config.source, 'settings')
  eq(view.runs.length, 2)
  eq(view.runs[0].status, 'complete')
  eq(view.runs[0].phase1.anomalies, ['missing_evidence'])
  eq(view.runs[0].phase2.promptBlocks.length, 1)
  eq(view.runs[1].error, 'routine_invalid_phase2: Phase 2 fehlt.')
  eq(view.promptBlocks[0].title, 'Belegpflicht')
  eq(view.skillBlocks[0].roles, ['editor'])
  eq(view.intents[0].sourceRunId, 'run-1')
  eq(view.notes[0].kind, 'phase2')
  const direct = normalizeEvolution(SNAPSHOT.evolution)
  eq(direct.runs.length, 2)
  eq(normalizeEvolution(null).runs, [])
})

test('ui.evolution.provider_and_model_options', () => {
  const providers = providerOptions(CONFIG)
  eq(providers.map((entry) => entry.id), ['nvidia', 'agnes'])
  eq(providers[0].models, ['nvidia/nemotron-3.5-super-vl-120b-a12b', 'nvidia/nemotron-3.5-lightning-30b-a3b'])
  eq(providers[1].models, ['agnes-3.0-flash', 'agnes-2.5-flash'])
  eq(providers[1].available, false)
  eq(providers[0].free, true)
  eq(modelOptions(CONFIG, 'agnes'), ['agnes-3.0-flash', 'agnes-2.5-flash'])
  eq(modelOptions(CONFIG, 'gibt-es-nicht'), [])
  eq(providerOptions(null), [])
})

test('ui.evolution.initial_selection', () => {
  eq(initialSelection(CONFIG), { providerId: 'agnes', model: 'agnes-2.5-flash' })
  const fallback = initialSelection({ ...CONFIG, providerId: 'fehlt', model: 'fehlt' })
  eq(fallback, { providerId: 'nvidia', model: 'nvidia/nemotron-3.5-super-vl-120b-a12b' })
  const unknownModel = initialSelection({ ...CONFIG, model: 'gibt-es-nicht' })
  eq(unknownModel, { providerId: 'agnes', model: 'agnes-3.0-flash' })
  eq(initialSelection({ providers: [] }), { providerId: '', model: '' })
})

test('ui.evolution.validate_selection', () => {
  eq(validateSelection(CONFIG, 'agnes', 'agnes-3.0-flash'), { ok: true, error: '' })
  const noProvider = validateSelection(CONFIG, 'fehlt', 'agnes-3.0-flash')
  eq(noProvider.ok, false)
  includes(noProvider.error, 'Anbieter')
  const noModel = validateSelection(CONFIG, 'agnes', '')
  eq(noModel.ok, false)
  includes(noModel.error, 'Modell')
  const wrongModel = validateSelection(CONFIG, 'agnes', 'nvidia/nemotron-3.5-lightning-30b-a3b')
  eq(wrongModel.ok, false)
  includes(wrongModel.error, 'Modell unbekannt bei agnes')
})

test('ui.evolution.status_and_source_labels', () => {
  eq(statusLabel('queued'), 'Wartet')
  eq(statusLabel('running'), 'Laeuft')
  eq(statusLabel('complete'), 'Fertig')
  eq(statusLabel('failed'), 'Gescheitert')
  eq(statusLabel('custom'), 'custom')
  eq(statusLabel(''), 'Unbekannt')
  eq(sourceLabel('settings'), 'Gespeichert')
  eq(sourceLabel('env'), 'Umgebung')
  eq(sourceLabel('config'), 'Konfiguration')
  eq(sourceLabel('auto'), 'Automatisch (Pool)')
  eq(sourceLabel('default'), 'Standard')
  eq(sourceLabel(''), 'Unbekannt')
})

test('ui.evolution.timestamps_and_errors', () => {
  eq(formatTimestamp(1790000000000), '2026-09-21 14:13 UTC')
  eq(formatTimestamp(-1), '')
  eq(formatTimestamp('gestern'), '')
  eq(formatTimestamp(null), '')
  eq(errorMessage({ code: 'evolution_disabled' }), 'Die Evolution-Routine ist in dieser Runtime nicht aktiv.')
  eq(errorMessage({ status: 401 }), 'Anmeldung fehlgeschlagen. Token pruefen.')
  eq(errorMessage({ code: 'invalid_response' }), 'Antwort der Evolution-API war unvollstaendig.')
  eq(errorMessage({ code: 'bad_request', message: 'Modell unbekannt' }), 'Modell unbekannt')
  eq(errorMessage({ status: 404 }), 'Evolution-Endpunkt nicht gefunden.')
  eq(errorMessage({ status: 500 }), 'Serverfehler der Evolution-API.')
  eq(errorMessage({ message: 'Netz weg' }), 'Netz weg')
  eq(errorMessage(null), 'Unbekannter Fehler.')
})

test('ui.evolution.provider_badges_and_counts', () => {
  eq(providerBadges({ free: true, available: true }), ['frei', 'verfuegbar'])
  eq(providerBadges({ free: false, available: false }), ['kostenpflichtig', 'kein Key'])
  eq(providerBadges(null), [])
  const view = normalizeEvolution(SNAPSHOT)
  eq(evolutionCounts(view), { runs: 2, promptBlocks: 1, skillBlocks: 1, intents: 1, notes: 1 })
  eq(evolutionCounts(null), { runs: 0, promptBlocks: 0, skillBlocks: 0, intents: 0, notes: 0 })
})

test('ui.evolution.phase_summary', () => {
  const view = normalizeEvolution(SNAPSHOT)
  const summary = phaseSummary(view.runs[0])
  includes(summary, 'Ein Lauf ohne Beleg.')
  includes(summary, 'Anomalien: missing_evidence')
  includes(summary, 'Phase 2: 1 Prompt, 1 Skill, 1 Intent')
  eq(phaseSummary(view.runs[1]), '')
  eq(phaseSummary(null), '')
})

test('ui.evolution.note_summary', () => {
  const summary = noteSummary('{"summary":"Ein Lauf ohne Pfad.","task":"Prompt schaerfen.","promptBlocks":["a"],"skillBlocks":["b","c"],"intents":[]}')
  includes(summary, 'Ein Lauf ohne Pfad.')
  includes(summary, 'Auftrag: Prompt schaerfen.')
  includes(summary, '1 Prompt')
  includes(summary, '2 Skill')
  includes(summary, '0 Intent')
  eq(noteSummary('Klartext-Notiz'), 'Klartext-Notiz')
  eq(noteSummary(''), 'Leere Notiz.')
  eq(noteSummary('{kaputt'), '{kaputt')
})

test('ui.evolution.no_keys_leak', () => {
  const raw = {
    evolution: {
      ...SNAPSHOT.evolution,
      apiKey: 'secret-evolution-key',
      config: { ...CONFIG, apiKey: 'secret-config-key', token: 'secret-token' },
      runs: [{ ...SNAPSHOT.evolution.runs[0], apiKey: 'secret-run-key' }],
      promptBlocks: [{ ...SNAPSHOT.evolution.promptBlocks[0], apiKey: 'secret-block-key' }],
    },
  }
  const text = JSON.stringify(normalizeEvolution(raw))
  notOk(text.includes('secret-evolution-key'))
  notOk(text.includes('secret-config-key'))
  notOk(text.includes('secret-token'))
  notOk(text.includes('secret-run-key'))
  notOk(text.includes('secret-block-key'))
})

test('ui.evolution.empty_and_invalid_inputs', () => {
  const view = normalizeEvolution({ evolution: { config: null, runs: 'kaputt', promptBlocks: [null, {}], skillBlocks: [], intents: null, notes: [{}] } })
  eq(view.config.providers, [])
  eq(view.runs, [])
  eq(view.promptBlocks, [])
  eq(view.skillBlocks, [])
  eq(view.intents, [])
  eq(view.notes, [])
  eq(providerOptions({ providers: 'x' }), [])
  eq(modelOptions(null, 'x'), [])
  ok(validateSelection(null, 'x', 'y').ok === false)
})

test('ui.evolution.history_note_reads_plain', () => {
  // History-Notizen sind Klartext, kein JSON-Blob im Werkstatt-Feed.
  const history = noteSummary(JSON.stringify({ threadId: 't1', title: 'Umfrage-Chat', learnings: ['Spur A', 'Spur B'], purged: true }))
  includes(history, 'Chat: Umfrage-Chat')
  includes(history, '2 Spur(en)')
  notOk(history.includes('{'), 'kein rohes JSON')
  const failed = noteSummary(JSON.stringify({ failed: 2, due: 3, note: 'Chats verbleiben im Archiv und werden beim naechsten Lauf erneut gelesen.' }))
  includes(failed, '2 Chats nicht gelesen')
  includes(failed, 'Chats verbleiben im Archiv')
})
