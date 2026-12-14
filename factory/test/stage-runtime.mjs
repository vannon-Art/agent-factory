// Ein vollstaendiger Job durch pump()/runJob mit Provider-Stub: alle sieben
// Stufen muessen als stage.timing entstehen und ueber den SSE-/Replay-Pfad
// (trace.stream, dieselbe Funktion wie /api/events) fuer die Job-ID ankommen.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = mkdtempSync(path.join(os.tmpdir(), 'factory-stage-test-'))
const DB = path.join(TMP, 'stages.db')
const run = spawnSync(process.execPath, [path.join(ROOT, 'factory', 'benchmark-stages.mjs'), '--db', DB], {
  cwd: ROOT, encoding: 'utf8', timeout: 90000,
})
const out = String(run.stdout || '') + String(run.stderr || '')
let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}
try {
  ok('stage.job_completes', /state=complete exit=0/.test(out), (out.match(/Job stage-parent:[^\n]*/) || ['-'])[0])
  const stages = ['queue_wait', 'contract_resolve', 'prompt_build', 'provider_call', 'tool', 'handoff', 'validation']
  const rows = stages.map((stage) => {
    const line = out.split('\n').find((entry) => entry.startsWith(`| ${stage} |`)) || ''
    const cells = line.split('|').map((cell) => cell.trim())
    return { stage, n: Number(cells[2]), avg: cells[3] }
  })
  ok('stage.all_seven_have_events', rows.every((row) => row.n > 0), rows.map((row) => `${row.stage}=${row.n}`).join(','))
  const sse = (out.match(/SSE\/Replay-Abruf[^\n]*/) || ['-'])[0]
  ok('stage.sse_replay_delivers_events', /7 stage\.timing/.test(sse) && /7 Events/.test(out), sse)
  ok('stage.prompt_table_present', /capability-gefiltert \(plan\)/.test(out) && /Ersparnis/.test(out), 'Prompt-Tabelle gedruckt')
  const raw = readFileSync(DB)
  ok('stage.db_persisted', raw.length > 0, `${raw.length} Bytes`)
} finally {
  rmSync(TMP, { recursive: true, force: true })
}
console.log(`${failed ? 'FAIL' : 'PASS'}  stageRuntime (5 Pruefungen, ${failed} Fehler)`)
process.exitCode = failed ? 1 : 0
