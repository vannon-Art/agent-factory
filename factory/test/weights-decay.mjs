// Entscheidung statt halber Gap-Notiz: der Notiz-Decay ist ein Lese-Rang
// (noteScore, Halbwertszeit 7 Tage), kein Schreib-Decay auf der Spalte.
// Dieser Test haelt Eintrag, Code-Verweis und Report-Darstellung fest, damit
// die Entscheidung nicht still kippt.
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { NOTE_HALF_LIFE_MS, noteScore, weightCoverage } from '../lib/weighting.mjs'

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const decisionPath = 'factory/lib/weighting.mjs'
const coverage = weightCoverage()
const entry = coverage.find((spot) => spot.id === 'context.note')

ok('decay.entry_present', Boolean(entry), entry?.state || 'fehlt')
ok('decay.state_decided', entry?.state === 'decided', entry?.state || 'fehlt')
ok('decay.decision_pointer', entry?.decision === decisionPath, entry?.decision || 'fehlt')
ok('decay.file_exists', existsSync(path.join(root, decisionPath)), decisionPath)
ok('decay.gap_states_read_time',
  /noteScore/.test(entry?.gap || '') && /Decay/.test(entry?.gap || ''),
  entry?.gap || 'fehlt')

// Jeder entschiedene Punkt zeigt auf eine Datei, die es gibt. Ein toter
// Verweis waere dieselbe halbe Notiz in neuer Form.
const decided = coverage.filter((spot) => spot.state === 'decided')
ok('decay.decided_have_files',
  decided.length > 0 && decided.every((spot) => spot.decision && existsSync(path.join(root, spot.decision))),
  decided.map((spot) => spot.decision).join(','))

const allowed = new Set(['connected', 'partial', 'missing', 'decided'])
ok('decay.states_known', coverage.every((spot) => allowed.has(spot.state)),
  coverage.map((spot) => spot.state).join(','))

// Die Begruendung der Entscheidung ist keine Prosa: der Lese-Rang rechnet
// tatsaechlich mit Alter. Faellt das weg, ist die Entscheidung falsch.
const fresh = noteScore({ weight: 1, ageMs: 0, hasEvidence: false })
const aged = noteScore({ weight: 1, ageMs: NOTE_HALF_LIFE_MS, hasEvidence: false })
ok('decay.read_time_rank_exists', fresh > aged, `${fresh} > ${aged}`)
ok('decay.half_life_documented', NOTE_HALF_LIFE_MS === 7 * 24 * 60 * 60 * 1000, String(NOTE_HALF_LIFE_MS))

// Der Report druckt die Entscheidung mit, statt sie als Mangel zu zeigen.
const report = readFileSync(path.join(root, 'factory/report-weights.mjs'), 'utf8')
ok('decay.report_prints_decision', /spot\.decision/.test(report) && /Entscheidung:/.test(report))
ok('decay.report_keeps_state', /spot\.state/.test(report), 'Zustand bleibt sichtbar')

if (failed) {
  console.error(`${failed} Decay-Pruefung(en) rot`)
  process.exit(1)
}
console.log('Decay-Entscheidung gruen')
