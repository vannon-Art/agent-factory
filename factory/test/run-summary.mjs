// Abnahme der Lauf-Wahrheit: `pass`, `fail`, `skip`, `not_run` und die Frage,
// ob ein Lauf als Messung zaehlt. Reine Rechnung, kein Prozess, keine Uhr.
//
// Der Fall, der vorher falsch war: ein Lauf mit vier Skips meldete "pass" und
// die alte Messung blieb stehen, als waere nichts gewesen.
import { classifyRun, parseRunStatus, SUMMARY_PREFIX } from '../lib/run-summary.mjs'

let checks = 0
let failed = 0
const ok = (name, condition, detail = '') => {
  checks += 1
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

// 1. Ein sauberer Lauf ist vollstaendig und adoptierbar.
const clean = classifyRun({ pass: 780, fail: 0, skip: 0, notRun: 0 })
ok('status.clean_complete', clean.complete === true && clean.adoptable === true && clean.verdict === 'complete')
ok('status.clean_line', clean.statusLine === `${SUMMARY_PREFIX} pass=780 fail=0 skip=0 not_run=0 run=complete` && clean.skipLine === null)

// 2. Ein FAIL ist kein Skip, egal wie rot es aussieht.
const red = classifyRun({ pass: 10, fail: 2, skip: 0, notRun: 0 })
ok('status.fail_not_adoptable', red.complete === false && red.adoptable === false && red.verdict === 'failed')

// 3. Ein Skip ist nicht gruen und nicht adoptierbar — auch ohne FAIL.
const skipped = classifyRun({
  pass: 2264, fail: 0, skip: 4, notRun: 0,
  skips: [
    { key: 'release', reason: 'gh fehlt' },
    { key: 'responsive', reason: 'Chromium startet nicht: Systembibliotheken fehlen' },
  ],
})
ok('status.skip_incomplete', skipped.complete === false && skipped.adoptable === false && skipped.verdict === 'incomplete: skip')
ok('status.skip_named', /release\(gh fehlt\)/.test(skipped.skipLine || '') && /responsive\(Chromium/.test(skipped.skipLine || ''),
  skipped.skipLine || 'keine Zeile')
ok('status.skip_line_run', /run=incomplete$/.test(skipped.statusLine))
ok('status.skip_not_green', skipped.statusLine !== clean.statusLine)

// 4. Ein Teil, der nicht lief, macht den Lauf unvollstaendig — eine PASS-Zahl
//    darf das nicht verdecken.
const partial = classifyRun({ pass: 700, fail: 0, skip: 0, notRun: 80 })
ok('status.notrun_incomplete', partial.complete === false && partial.verdict === 'incomplete: not_run')

// 5. Muell darf keine Luege erzeugen: fehlende und negative Zahlen sind 0.
const noise = classifyRun({ pass: undefined, fail: -3, skip: 'x', notRun: null })
ok('status.clamps_noise', noise.pass === 0 && noise.fail === 0 && noise.skip === 0 && noise.notRun === 0 && noise.complete === true)

// 6. Die Statuszeile ist lesbar, ohne den Lauf zu kennen.
const parsed = parseRunStatus(`irgendwas\n${skipped.statusLine}\n${skipped.skipLine}\nGATE    incomplete: skip=4`)
ok('parse.roundtrip', parsed.pass === 2264 && parsed.fail === 0 && parsed.skip === 4 && parsed.complete === false, JSON.stringify(parsed))
ok('parse.skips', parsed.skips.length === 2 && parsed.skips[0].key === 'release' && parsed.skips[1].key === 'responsive')
const legacy = parseRunStatus('SUMMARY  native_expected=2201 PASS=2201 FAIL=0 not_run=0\nGATE    pass')
ok('parse.legacy_without_status', legacy.pass === null && legacy.complete === null && legacy.skips.length === 0)
const cleanParsed = parseRunStatus(clean.statusLine)
ok('parse.clean', cleanParsed.complete === true && cleanParsed.skip === 0 && cleanParsed.notRun === 0)

console.log(`run-summary: ${checks} Pruefungen, ${failed} Fehler`)
process.exitCode = failed ? 1 : 0
