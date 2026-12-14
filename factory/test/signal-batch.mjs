import { coalesceSignals } from '../ui/signal-batch.mjs'
let failed = 0
function ok(name, condition, detail = '') {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}
const events = Array.from({ length: 50 }, (_, i) => ({ id: i + 1 }))
const r = coalesceSignals(events, { max: 10 })
ok('signal.coalesce_kept', r.kept.length === 10)
ok('signal.coalesce_dropped', r.dropped === 40)
ok('signal.coalesce_summary', typeof r.summary === 'string' && r.summary.length > 0)
ok('signal.coalesce_keeps_latest', r.kept[0].id === 41)
const small = coalesceSignals([{ id: 1 }, { id: 2 }], { max: 10 })
ok('signal.small_no_drop', small.dropped === 0 && small.kept.length === 2 && small.summary === null)
const empty = coalesceSignals(null)
ok('signal.empty', empty.kept.length === 0 && empty.dropped === 0)
if (failed) { console.log(`${failed} Pruefung(en) rot`); process.exitCode = 1 }
else console.log('Signal-Batch gruen')
