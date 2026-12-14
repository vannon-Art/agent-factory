import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildNovelLine, latestNovelLine } from '../ui/rpg/novel.mjs'

let failed = 0
function ok(name, condition, detail = '') {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

// Ein Ereignis rein, eine Zeile raus, mit Sprecher und Zeit.
const ev = { type: 'job.queued', role: 'thinker', t: '2026-12-14T00:00:00.000Z' }
const line = buildNovelLine(ev)
ok('rpg.novel_line', line && typeof line.text === 'string' && line.text.length > 0)
ok('rpg.novel_speaker', line.speaker === 'Sora', line.speaker)
ok('rpg.novel_time', line.time === ev.t)
ok('rpg.novel_no_gap', line.gap === false)

// Abgeschnittenes Ereignis: kein Typ → null, kein Crash.
ok('rpg.novel_missing_type', buildNovelLine({ role: 'thinker' }) === null)
ok('rpg.novel_null', buildNovelLine(null) === null)
ok('rpg.novel_empty', buildNovelLine({}) === null)

// Unbekannter Typ ohne Regel → null (keine Halluzination).
ok('rpg.novel_unknown', buildNovelLine({ type: 'rpg.invented', role: 'thinker' }) === null)

// latestNovelLine: reagiert auf echte Ereignisse, ueberspringt Luecken.
const events = [
  { type: 'job.queued', role: 'thinker', t: '2026-12-14T00:00:01.000Z' },
  { type: 'rpg.invented', role: 'thinker', t: '2026-12-14T00:00:02.000Z' },
  { type: 'job.start', role: 'editor', t: '2026-12-14T00:00:03.000Z' },
]
const latest = latestNovelLine(events)
ok('rpg.novel_latest', latest && latest.type === 'job.start', latest && latest.type)
ok('rpg.novel_latest_speaker', latest.speaker === 'Lhytaria', latest && latest.speaker)

// Leerer Strom → null.
ok('rpg.novel_empty_stream', latestNovelLine([]) === null && latestNovelLine(null) === null)

// Replay: gleiche Eingabe, gleiche Ausgabe.
const a = buildNovelLine(ev)
const b = buildNovelLine(ev)
ok('rpg.novel_replay', JSON.stringify(a) === JSON.stringify(b))

if (failed) { console.log(`${failed} Pruefung(en) rot`); process.exitCode = 1 }
else console.log('RPG-Novelle gruen')
