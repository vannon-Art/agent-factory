// Jedes Ereignis aus dem Baum muss einen Satz bekommen, der ohne den Rest der
// Seite verstaendlich ist — und zwar denselben Satz, den die Ansicht zeigt.
//
// Die Fallliste ist nicht handgeschrieben: sie wird aus den Produzenten
// (`trace('x.y', ...)` und `emitEvent('x.y', ...)`) gelesen. Ein neuer
// Ereignistyp ohne Satz macht diesen Lauf rot, statt still als leere Zeile im
// Strom zu landen.
//
// Die Messwerte unten stammen aus einem echten Lauf
// (`node factory/test/demo.mjs`, DB `factory/test/.tmp/demo.db`, 12.12.2026);
// sie sind Rohdaten, nicht ausgedacht.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  EVENT_FALLBACK, eventLanguageFaults, hasTextDebris, narrateEventParts, narrateTraceEvent, roleName, spokenClause, spokenSentence,
} from '../shared/ereignis-sprache.mjs'
import { narrateActivityPulse } from '../shared/domain.mjs'
import { nameFor } from '../ui/cast.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

// --- 1. Ereignistypen aus den Produzenten lesen ----------------------------
const producers = []
const walk = (dir) => {
  for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = `${dir}/${entry.name}`
    if (entry.isDirectory()) {
      if (!['node_modules', 'ui-dist', '.git', 'test', '.tmp'].includes(entry.name)) walk(rel)
      continue
    }
    if (entry.name.endsWith('.mjs')) producers.push(rel)
  }
}
walk('factory')
const types = new Set()
for (const rel of producers) {
  const source = fs.readFileSync(path.join(ROOT, rel), 'utf8')
  for (const match of source.matchAll(/(?:trace|emitEvent)\(\s*'([a-zA-Z_.]+)'/g)) types.add(match[1])
}
ok('ereignis.producer_scan', types.size >= 150, `${types.size} Ereignistypen aus ${producers.length} Dateien`)

// --- 2. Jeder Typ bekommt eine Aussage, keiner faellt auf den Notfall -----
const gaps = [...types].filter((type) => narrateEventParts({ type }).gap)
ok('ereignis.no_gap', gaps.length === 0, gaps.length ? `ohne Satz: ${gaps.slice(0, 8).join(', ')}` : 'alle Typen erklaert')

// --- 3. Sprachform fuer jeden Typ, mit leerem und mit gefuelltem Datensatz -
const blank = [...types].map((type) => [type, narrateTraceEvent({ type })])
const blankFaults = blank.filter(([, line]) => eventLanguageFaults(line).length)
const filled = [...types].map((type) => [type, narrateTraceEvent({
  type, role: 'thinker', jobId: 'job-abc123def', exit: 94, status: 'failed', stage: 'queue_wait', body: 'Ein Satz.',
})])
const filledFaults = filled.filter(([, line]) => eventLanguageFaults(line).length)
ok('ereignis.language_blank', blankFaults.length === 0,
  blankFaults.length ? blankFaults.slice(0, 5).map(([t, l]) => `${t}: ${eventLanguageFaults(l).join(', ')} — ${l}`).join(' | ') : `${blank.length} Zeilen ohne Verstoss`)
ok('ereignis.language_filled', filledFaults.length === 0,
  filledFaults.length ? filledFaults.slice(0, 5).map(([t, l]) => `${t}: ${eventLanguageFaults(l).join(', ')} — ${l}`).join(' | ') : `${filled.length} Zeilen ohne Verstoss`)

// --- 4. Echte Zeilen aus dem Lauf: Rohdaten rein, Satz raus ---------------
const real = [
  {
    name: 'job.queued',
    event: { id: 8, t: '2026-12-12T06:55:29.000Z', type: 'job.queued', jobId: 'job-mxk28yf1-4d73da', role: 'thinker', threadId: null, parentId: null, workspace: null },
    want: 'Ein Auftrag für Sora ist eingegangen und wartet auf einen freien Platz. Erst wenn Arbeit frei wird, beginnt die Rolle.',
  },
  {
    name: 'job.end',
    event: { id: 11, t: '2026-12-12T06:55:30.000Z', type: 'job.end', jobId: 'job-mxk28yf1-4d73da', role: 'thinker', status: 'failed', exit: 94, fehler: 'kein routbares Pool-Modell: Pool-Auswahl, Gewicht, stale, Kontext oder Kapazitaet pruefen' },
    want: 'Sora hat den Auftrag abgebrochen, weil kein Modell verfügbar war. Ohne fertigen Auftrag fehlt dieser Schritt im Ergebnis. Ordne der Rolle ein Modell zu, dann kann der Auftrag neu starten.',
  },
  {
    name: 'job.end.exit3',
    event: { id: 31, t: '2026-12-12T06:55:31.000Z', type: 'job.end', jobId: 'job-mxk28yf1-4d73da', role: 'thinker', status: 'failed', exit: 3, fehler: 'keine Schlüssel konfiguriert' },
    want: 'Sora hat den Auftrag abgebrochen, weil keine Schlüssel für das Modell konfiguriert waren. Ohne fertigen Auftrag fehlt dieser Schritt im Ergebnis. Prüfe den Provider-Zugang, dann kann der Auftrag neu starten.',
  },
  {
    name: 'stage.timing',
    event: { id: 9, t: '2026-12-12T06:55:29.500Z', type: 'stage.timing', stage: 'queue_wait', ms: 6, jobId: 'job-mxk28yf1-4d73da', sessionId: null, role: 'thinker' },
    want: 'Sora hat den Abschnitt „Warten auf einen freien Platz“ beendet.',
  },
  {
    name: 'board.comment',
    event: { id: 26, t: '2026-12-12T06:55:57.000Z', type: 'board.comment', threadId: 'thread-mxk28zdz-034b16', author: 'crosscheck', automatisch: true, body: 'Reicht für den MVP: context + task sind unveränderlich im job.json.' },
    want: 'Jenova hat im Forum geantwortet. Der Wortlaut ist „Reicht für den MVP: context + task sind unveränderlich im job.json“.',
  },
  {
    name: 'board.delivered',
    event: { id: 24, t: '2026-12-12T06:55:57.100Z', type: 'board.delivered', threadId: 'thread-mxk28zdz-034b16', role: 'editor', von: 'harvest' },
    want: 'Harvest hat Lhytaria eine Frage geschickt.',
  },
  {
    name: 'event.dispatch',
    event: { id: 12, t: '2026-12-12T06:55:31.000Z', type: 'event.dispatch', claimed: 1, done: 1, retry: 0, failed: 0, deduped: 0, ignored: 5 },
    want: 'Die Fabrik hat 1 Meldung zugestellt und 5 übersprungen, weil sie schon erledigt waren.',
  },
  {
    name: 'manager.heartbeat',
    event: { id: 28, t: '2026-12-12T06:55:57.771Z', type: 'manager.heartbeat', orchestrator: 'agent-mxk28y9q-0ae97c', orchestratorState: 'active', activity: 11, waiting: 0, woken: 0, timedOut: 0 },
    want: 'Der Leitstand ist wach und hält 11 Meldungen im Blick.',
  },
  {
    name: 'capabilities.sync',
    event: { id: 6, t: '2026-12-12T06:55:20.000Z', type: 'capabilities.sync', rows: 22 },
    want: 'Die Fabrik hat die Liste der Modelle und ihrer Fähigkeiten abgeglichen. 22 Einträge sind jetzt bekannt.',
  },
]
const misses = real.filter(({ event, want }) => narrateTraceEvent(event) !== want)
ok('ereignis.real_lines', misses.length === 0,
  misses.length
    ? misses.map(({ name, event, want }) => `${name}: "${narrateTraceEvent(event)}" statt "${want}"`).join(' | ')
    : `${real.length} echte Zeilen wortgleich`)
const realFaults = real.filter(({ event }) => eventLanguageFaults(narrateTraceEvent(event)).length)
ok('ereignis.real_language', realFaults.length === 0,
  realFaults.length
    ? realFaults.map(({ name, event }) => `${name}: ${eventLanguageFaults(narrateTraceEvent(event)).join(', ')}`).join(' | ')
    : `${real.length} echte Zeilen in Sprachform`)

// --- 5. Die drei Fragen: was, warum, was tun -----------------------------
const parts = narrateEventParts({
  type: 'escalation.open', escalationId: 'esc-1', missionId: 'mission-1', cause: 'board_blocked', owner: 'crosscheck',
})
ok('ereignis.three_questions',
  Boolean(parts.was && parts.warum && parts.dann),
  `${parts.was} / ${parts.warum} / ${parts.dann}`)
const failedParts = narrateEventParts({ type: 'job.end', role: 'thinker', exit: 93 })
ok('ereignis.action_for_owner',
  failedParts.dann.includes('kleiner') && failedParts.was.includes('zu groß'),
  `${failedParts.was} ${failedParts.dann}`)

// --- 6. Keine Kennung, kein Entwicklerwert in der Zeile ------------------
const leaky = narrateTraceEvent({
  type: 'job.end', jobId: 'job-mxk28yf1-4d73da', agentId: 'agent-mxk28yfy-2b1b0c', role: 'thinker', exit: 0, status: 'complete',
})
ok('ereignis.no_identifiers',
  !/job-|agent-|thread-/.test(leaky) && !/Exit|Session|Worker|Gate/.test(leaky),
  leaky)

// --- 7. Namen kommen aus der Besetzung, nicht aus dem Ermessen -----------
const missingNames = ['orchestrator', 'main', 'editor', 'evil-twin', 'crosscheck', 'department-manager',
  'team-lead', 'thinker', 'atomizer', 'static-analyst', 'test-agent', 'art-director', 'runner']
  .filter((role) => roleName(role) !== nameFor(role))
ok('ereignis.cast_names', missingNames.length === 0,
  missingNames.length ? `abweichend: ${missingNames.map((r) => `${r}: ${roleName(r)} statt ${nameFor(r)}`).join(', ')}` : '13 Rollen gleich zur Besetzung')
ok('ereignis.alias_names',
  roleName('legacy-shinon') === 'Shinon' && roleName('kuro') === 'Shinon' && roleName('harvest') === 'Harvest',
  `${roleName('legacy-shinon')} / ${roleName('kuro')} / ${roleName('harvest')}`)

// --- 8. Unbekannter Typ wird ehrlich als Luecke benannt ------------------
const unknown = narrateEventParts({ type: 'erfunden.neuer_typ' })
ok('ereignis.unknown_is_honest',
  unknown.gap === true && narrateTraceEvent({ type: 'erfunden.neuer_typ' }) === EVENT_FALLBACK &&
    eventLanguageFaults(EVENT_FALLBACK).length === 0,
  EVENT_FALLBACK)

// --- 9. Eine Verdichtungsstelle: domain.mjs liefert, was hier steht ------
const domain = fs.readFileSync(path.join(ROOT, 'factory', 'shared', 'domain.mjs'), 'utf8')
ok('ereignis.single_source',
  domain.includes("from './ereignis-sprache.mjs'") && !domain.includes('Exit 0'),
  'domain.mjs re-exportiert, keine zweite Fassung')

// --- 10. Der Server-Puls benutzt denselben Satz -------------------------
const pulse = narrateActivityPulse({
  latestEvent: { id: 11, t: '2026-12-12T06:55:30.000Z', type: 'job.end', role: 'thinker', status: 'failed', exit: 94 },
  nowMs: 0,
})
ok('ereignis.pulse_carries_language',
  pulse.summary.includes('kein Modell') && !pulse.summary.startsWith('job-') && eventLanguageFaults(pulse.summary).length === 0,
  `${pulse.tagText} · ${pulse.summary}`)

// --- 11. Gesprochene Zeile: Schutt wird zu Fakten, Sauberes bleibt --------
const OFFENDER = 'Atomizer-Plan sb-01..sb-06 in 3 Teamaufträge (static-analyst ×2, team-lead ×1) zerlegt; out/storyboard-check-report.json fehlt (ENOENT), 5/6 Steps haben Kontext-Verifikation, build-graph.mjs-Zeilenanker und out/-Schreibzugriff offen.'
const spokenOffender = spokenSentence(OFFENDER, '')
ok('ereignis.spoken_strips_debris',
  Boolean(spokenOffender) && !hasTextDebris(spokenOffender) && spokenOffender.includes('drei') && spokenOffender.includes('Blatt liegt noch nicht'),
  spokenOffender)
ok('ereignis.spoken_clause_from_debris',
  spokenClause(OFFENDER).startsWith('den Plan in drei'),
  spokenClause(OFFENDER))
ok('ereignis.spoken_keeps_clean',
  spokenSentence('Der Schnitt ist gesetzt.') === 'Der Schnitt ist gesetzt.' &&
    spokenClause('die Tests sind gruen') === 'die Tests sind gruen' &&
    spokenClause('Der Pool ist leer.') === 'der Pool ist leer',
  'saubere Prosa woertlich')
ok('ereignis.spoken_no_facts_no_invention',
  spokenSentence('out/x.json fehlt (ENOENT)', '') === 'Ein Blatt liegt noch nicht auf dem Tisch.' &&
    spokenSentence('sb-01..sb-06 exportiert', '') === '',
  'ohne Befund leer statt erfunden')

if (failed) process.exitCode = 1
else console.log(`Ereignis-Sprache gruen: ${types.size} Typen, ${real.length} echte Zeilen`)
