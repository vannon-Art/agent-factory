// Transition-Guard: eine Kante, ein Schreiber, ein CAS.
//
// Der Test faehrt eine echte (temporaere) SQLite-Datei, weil der Guard genau
// das pruefen soll, was In-Memory-Mocks gern verschweigen: das WHERE mit
// state + state_version und die Tatsache, dass ein verlorener CAS nichts
// schreibt. Kein Netz, keine Provider, kein Daemon.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const dir = mkdtempSync(path.join(tmpdir(), 'factory-transitions-'))
process.env.FACTORY_DATA_DIR = dir
process.env.FACTORY_DB = path.join(dir, 'test.db')

const { transition } = await import('../lib/domain/transitions.mjs')
const { run, get, closeDb } = await import('../lib/db.mjs')
const { setJob } = await import('../lib/orchestrator/prompt.mjs')

const results = []
const check = (name, faults, detail = '') => results.push({ name, ok: faults.length === 0, faults, detail })

let seq = 0
function makeJob(state = 'queued') {
  const id = `job-t${++seq}`
  run(
    "INSERT INTO jobs(id, role, task, state, created_at, state_version) VALUES (?, 'editor', 'task', ?, '2026-12-06T00:00:00Z', 1)",
    id,
    state,
  )
  return id
}
const row = (id) => get('SELECT state, state_version, exit, error FROM jobs WHERE id = ?', id)

// 1) claim: queued -> running, Version steigt
{
  const id = makeJob('queued')
  const res = transition(id, 'claim', { started_at: '2026-12-06T00:00:01Z' })
  const after = row(id)
  check('claim.allowed', [
    ...(res.changed ? [] : [`nicht geaendert: ${res.reason}`]),
    ...(after.state === 'running' ? [] : [`state=${after.state}`]),
    ...(Number(after.state_version) === 2 ? [] : [`version=${after.state_version}`]),
  ])
}

// 2) zweiter Claim auf laufendem Job: verweigert, keine zweite Startzeit
{
  const id = makeJob('running')
  const res = transition(id, 'claim', { started_at: 'spaeter' })
  const after = row(id)
  check('claim.rejected_when_running', [
    ...(res.changed ? ['zweiter Claim wurde akzeptiert'] : []),
    ...(Number(after.state_version) === 1 ? [] : ['Version wurde trotzdem erhoeht']),
  ])
}

// 3) wait: running -> waiting
{
  const id = makeJob('running')
  const res = transition(id, 'wait', { status: 'waiting' })
  check('wait.allowed', res.changed && row(id).state === 'waiting' ? [] : [`state=${row(id).state}`])
}

// 4) resume: waiting -> queued
{
  const id = makeJob('waiting')
  const res = transition(id, 'resume', { status: null, error: null }, { expectState: 'waiting' })
  check('resume.allowed', res.changed && row(id).state === 'queued' ? [] : [`state=${row(id).state}`])
}

// 5) finish: running -> complete
{
  const id = makeJob('running')
  const res = transition(id, 'finish', { state: 'complete', exit: 0, finished_at: '2026-12-06T00:00:02Z' })
  const after = row(id)
  check('finish.complete', [
    ...(res.changed ? [] : [`Grund: ${res.reason}`]),
    ...(after.state === 'complete' ? [] : [`state=${after.state}`]),
    ...(Number(after.exit) === 0 ? [] : [`exit=${after.exit}`]),
  ])
}

// 6) finish mit nicht-terminalem Ziel: verweigert
{
  const id = makeJob('running')
  const res = transition(id, 'finish', { state: 'running' })
  check('finish.rejects_non_terminal', res.changed ? ['running wurde als finish akzeptiert'] : [])
}

// 7) cancel: queued -> cancelled mit exit 98
{
  const id = makeJob('queued')
  const res = transition(id, 'cancel', { status: 'cancelled', exit: 98, error: 'abgebrochen', finished_at: '2026-12-06T00:00:03Z' })
  const after = row(id)
  check('cancel.queued', res.changed && after.state === 'cancelled' && Number(after.exit) === 98 ? [] : [`state=${after.state} exit=${after.exit}`])
}

// 8) cancel auf laufendem Job: verweigert (der Aufrufer setzt nur das Flag)
{
  const id = makeJob('running')
  const res = transition(id, 'cancel', { exit: 98 })
  const after = row(id)
  check('cancel.rejected_when_running', [
    ...(res.changed ? ['laufender Job wurde terminal geschrieben'] : []),
    ...(after.state === 'running' && after.exit === null ? [] : [`state=${after.state} exit=${after.exit}`]),
  ])
}

// 9) block: waiting -> blocked
{
  const id = makeJob('waiting')
  const res = transition(id, 'block', { exit: 96, error: 'Wartezeit' }, { expectState: 'waiting' })
  check('block.waiting', res.changed && row(id).state === 'blocked' ? [] : [`state=${row(id).state}`])
}

// 10) terminal ist klebrig: kein Rueckweg, kein Ueberschreiben
{
  const id = makeJob('complete')
  const res = transition(id, 'claim', {})
  check('terminal.sticky', res.changed ? ['terminale Zeile wurde wiederbelebt'] : [])
}

// 11) Versionskonflikt: CAS verweigert, nichts wird geschrieben
{
  const id = makeJob('queued')
  run('UPDATE jobs SET state_version = 7 WHERE id = ?', id)
  const res = transition(id, 'claim', {}, { expectVersion: 3 })
  check('cas.stale_version', [
    ...(res.changed ? ['falsche Version wurde akzeptiert'] : []),
    ...(res.reason === 'stale_version' ? [] : [`Grund: ${res.reason}`]),
    ...(row(id).state === 'queued' ? [] : ['state wurde trotz CAS geschrieben']),
  ])
}

// 12) Version zaehlt jeden erlaubten Wechsel genau einmal
{
  const id = makeJob('queued')
  transition(id, 'claim', {})
  transition(id, 'wait', {})
  transition(id, 'resume', {})
  const after = row(id)
  check('cas.version_counts', Number(after.state_version) === 4 ? [] : [`version=${after.state_version}, erwartet 4`])
}

// 13) Claim und Cancel nacheinander: genau ein terminaler Schreiber
{
  const id = makeJob('queued')
  const claimed = transition(id, 'claim', {}, { expectState: 'queued' })
  const cancelled = transition(id, 'cancel', { exit: 98 })
  const after = row(id)
  check('race.claim_then_cancel', [
    ...(claimed.changed ? [] : ['Claim ging verloren']),
    ...(cancelled.changed ? ['Cancel hat den geclaimten Job ueberschrieben'] : []),
    ...(after.state === 'running' ? [] : [`state=${after.state}`]),
  ])
}

// 14) setJob mit state laeuft durch denselben Guard
{
  const id = makeJob('queued')
  const res = setJob(id, { state: 'running', started_at: '2026-12-06T00:00:04Z' })
  const after = row(id)
  check('setJob.routes_through_guard', [
    ...(res?.changed ? [] : [`setJob aenderte nichts: ${res?.reason}`]),
    ...(after.state === 'running' ? [] : [`state=${after.state}`]),
    ...(Number(after.state_version) === 2 ? [] : [`version=${after.state_version}`]),
  ])
}

// 15) setJob ohne state bleibt ein Feld-Update (kein Versionssprung)
{
  const id = makeJob('queued')
  setJob(id, { trimmed: 1 })
  const after = row(id)
  check('setJob.fields_only', Number(after.state_version) === 1 ? [] : [`version=${after.state_version}`])
}

let failed = 0
for (const result of results) {
  if (result.ok) console.log(`PASS  ${result.name}${result.detail ? ` — ${result.detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${result.name}`)
    for (const fault of result.faults) console.log(`      ${fault}`)
  }
}
console.log(`\nTransition-Guard: ${results.length - failed}/${results.length} PASS`)
closeDb()
// Testaufbau: Fehler absichtlich ignoriert
try { rmSync(dir, { recursive: true, force: true }) } catch {}
process.exit(failed === 0 ? 0 : 1)
