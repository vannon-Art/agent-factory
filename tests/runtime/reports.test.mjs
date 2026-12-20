// Pflichtfall fuer die Berichte in Prosa: distill fasst echte Jobs im Ton des
// schreibenden Agenten zusammen, der Zeitpunkt bestimmt den Autor, compact
// greift bei zu viel Kontext, und Fehler kommen ohne Code-Zitat.
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import {
  COMPACT_CONTEXT_CHARS, REPORT_VOICES, compactDue, distillReport, finalReportFor, humanError,
  reportAuthorFor, voiceForRole,
} from '../../factory/runtime/reports.mjs'

export const required = ['runtime.reports.prose_voice_and_compact']

test('runtime.reports.prose_voice_and_compact', () => {
  includes(Object.keys(REPORT_VOICES), 'distill')
  includes(Object.keys(REPORT_VOICES), 'compress')
  eq(voiceForRole('editor').name, 'Lhytaria')
  eq(voiceForRole('  Editor ').role, 'editor')
  eq(voiceForRole('unbekannt-rolle').name, 'Die Werkstatt')
  eq(reportAuthorFor({ moment: 'compact', job: { role: 'editor' } }), 'compress')
  eq(reportAuthorFor({ moment: 'distill', job: { role: 'editor' } }), 'distill')
  eq(reportAuthorFor({ moment: 'chain' }), 'distill')
  eq(reportAuthorFor({ moment: 'job', job: { role: 'editor' } }), 'editor')
  eq(reportAuthorFor({ moment: 'job' }), 'orchestrator')
  ok(compactDue({ promptPlan: { droppedParts: ['skills'] } }))
  ok(compactDue({ promptPlan: { droppedBlocks: ['b1'] } }))
  ok(compactDue({ promptPlan: { truncatedParts: ['skills'] } }))
  ok(compactDue({ budgetChars: 1000, contextChars: 1001 }))
  notOk(compactDue({ budgetChars: 1000, contextChars: 999 }))
  ok(compactDue({ contextChars: COMPACT_CONTEXT_CHARS + 1 }))
  notOk(compactDue({ contextChars: COMPACT_CONTEXT_CHARS }))
  notOk(compactDue())
  eq(humanError({ code: 'no_key', error: 'kein Schluessel' }), 'Es fehlt ein gueltiger Schluessel fuer den Anbieter. kein Schluessel')
  eq(humanError({ code: 'provider_unavailable', error: 'provider_unavailable: Zeitlimit' }), 'Der Anbieter war nicht erreichbar. Zeitlimit')
  eq(humanError({ code: 'no_key' }), 'Es fehlt ein gueltiger Schluessel fuer den Anbieter.')
  eq(humanError({ code: 'runtime_error', error: 'Kaputt' }), 'Das hat nicht geklappt: Kaputt')
  eq(humanError({}), 'Das hat nicht geklappt.')
  eq(humanError({ error: 'irgendwas' }), 'Das hat nicht geklappt: irgendwas')
  notOk(humanError({ code: 'runtime_error', error: 'Kaputt' }).includes('runtime_error'), 'kein Code-Zitat')
  eq(finalReportFor({ state: 'complete', result: { contract: { summary: 'Fertig.' } } }), { text: 'Fertig.', status: 'ok' })
  eq(finalReportFor({ state: 'complete' }), { text: 'Fertig.', status: 'ok' })
  eq(finalReportFor({ state: 'blocked', result: { contract: { blockedReason: 'Wartet auf Freigabe.' } } }), { text: 'Wartet auf Freigabe.', status: 'error' })
  eq(finalReportFor({ state: 'partial', result: { contract: { missingInput: 'Datei fehlt.' } } }), { text: 'Datei fehlt.', status: 'error' })
  eq(finalReportFor({ state: 'failed', result: { error: 'Kaputt', code: 'runtime_error' } }), { text: 'Das hat nicht geklappt: Kaputt', status: 'error' })
  eq(finalReportFor({ state: 'failed', result: null }), { text: 'Noch kein Ergebnis: gescheitert.', status: 'error' })
  notOk(finalReportFor(null).status === 'ok')
  const jobs = [
    { role: 'editor', state: 'complete', result: { contract: { summary: 'Datei geaendert.' } } },
    { role: 'gate', state: 'blocked', result: { contract: { blockedReason: 'Test rot.' } } },
    null,
    { role: 'crosscheck', state: 'failed', result: { error: 'Zeit weg.' } },
  ]
  const report = distillReport({ jobs, author: 'orchestrator' })
  includes(report, 'Shinon')
  includes(report, 'ruhig und fuehrend')
  includes(report, 'editor: Datei geaendert.')
  includes(report, 'gate: Test rot.')
  includes(report, 'crosscheck: Zeit weg.')
  includes(distillReport({ jobs: [] }), 'Noch liegt kein Ergebnis vor.')
})
