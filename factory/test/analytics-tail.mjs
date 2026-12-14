// Abnahme: sagt CVaR etwas anderes als der Median?
//
// Die Zeilen entstehen durch dieselbe Buchung wie im Betrieb
// (`recordAgentWorkTelemetry`), nicht durch direktes INSERT. Ohne API-Key
// liefert die Fabrik keine echten Modell-Laeufe; das hier sind also
// **synthetische Laeufe durch den echten Pfad** — keine Betriebsmessung.
// Genau deshalb steht das Ergebnis im Audit und nicht als Kennzahl in der Doku.
//
// Die Mischung ist absichtlich gemischt (drei schlechte Sorten, zwei gute),
// damit der Tail nicht aus identischen Werten besteht: ein konstanter Tail
// koennte per Konstruktion nicht schwanken.
import path from 'node:path'
import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'

const TMP = mkdtempSync(path.join(os.tmpdir(), 'factory-tail-'))
process.env.FACTORY_DATA_DIR = TMP
process.env.FACTORY_DB = path.join(TMP, 'tail.db')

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

const { get, run, closeDb } = await import('../lib/db.mjs')
const { recordAgentWorkTelemetry } = await import('../lib/skill-telemetry.mjs')
const {
  CVAR_MIN_SAMPLES,
  CVAR_STABILITY_EPSILON,
  CVAR_STABILITY_MIN_SAMPLES,
  cvarLowerTail,
  wilsonLower,
  cvarStability,
} = await import('../lib/analytics/risk.mjs')

const now = new Date().toISOString()
const CASES = 40
const BAD_EVERY = 4
// Die drei Sorten liegen laut Signalformel auf verschiedenen Grundwerten:
// gesperrt 0.20, Warnung 0.34 + Contract 0.08, fehlgeschlagen 0.06.
const BAD_VARIANTS = [
  { state: 'blocked', status: 'blocked', exit: 96, contract: '' },
  { state: 'complete', status: 'complete_with_errors', exit: 0, contract: { role: 'editor', status: 'complete_with_errors' } },
  { state: 'failed', status: 'failed', exit: 1, contract: '' },
]
const scores = []

try {
  run("INSERT INTO agents (id, role, owner, state, jobs, tokens, created_at) VALUES ('ag-tail', 'editor', 'test', 'active', 0, 0, ?)", now)
  for (let index = 1; index <= CASES; index += 1) {
    const bad = index % BAD_EVERY === 0
    const variant = BAD_VARIANTS[(index / BAD_EVERY - 1) % BAD_VARIANTS.length]
    const thinGood = index % 7 === 0
    const job = bad
      ? {
          id: `tail-job-${index}`, agent_id: 'ag-tail', role: 'editor', job_kind: 'work',
          ...variant,
          task: 'Synthetischer Sperrfall fuer die Tail-Messung.',
          started_at: now, finished_at: now, created_at: now,
          contract: JSON.stringify(variant.contract),
        }
      : {
          id: `tail-job-${index}`, agent_id: 'ag-tail', role: 'editor', job_kind: 'work',
          state: 'complete', status: 'complete', exit: 0,
          task: 'Auftrag mit Nachweis in factory/lib/analytics/risk.mjs.',
          started_at: now, finished_at: now, created_at: now,
          contract: JSON.stringify({
            role: 'editor', status: 'complete', summary: 'Sauberer Lauf.',
            evidence: thinGood
              ? ['factory/lib/analytics/risk.mjs:1']
              : ['factory/lib/analytics/risk.mjs:1', 'npm run test', 'suite gruen', 'log sauber'],
          }),
        }
    const booked = recordAgentWorkTelemetry(job, { agentId: 'ag-tail' })
    scores.push(Number(booked.quality_score))
  }

  const sorted = [...scores].sort((a, b) => a - b)
  const median = (sorted[CASES / 2 - 1] + sorted[CASES / 2]) / 2
  const overall = cvarLowerTail(scores)
  const completed = CASES - Math.floor(CASES / BAD_EVERY)
  const wilson = wilsonLower(completed, Math.floor(CASES / BAD_EVERY))
  const rawRate = completed / CASES

  ok('tail.rows_booked', scores.length === CASES && scores.every((score) => score > 0), `${scores.length} Zeilen, min ${Math.min(...scores)}, max ${Math.max(...scores)}`)
  ok('tail.cvar_below_median', overall.value !== null && overall.value < median - 0.2,
    `cvar=${overall.value} < median=${median}`)
  ok('tail.cvar_is_tail', overall.tail === Math.ceil(CASES * overall.alpha) && overall.n === CASES, `tail=${overall.tail} von ${overall.n}`)
  ok('tail.cvar_tail_mixed', new Set(sorted.slice(0, overall.tail)).size > 1, `Tail-Werte ${sorted.slice(0, overall.tail).join('/')}`)
  ok('tail.wilson_below_rate', wilson.value !== null && wilson.value < rawRate - 0.05,
    `wilson=${wilson.value} < roh=${rawRate}`)
  ok('tail.signals_written', Number(get("SELECT COUNT(*) AS n FROM agent_work_telemetry WHERE agent_id = 'ag-tail' AND quality_signals = '{}'")?.n) === 0,
    'keine Zeile ohne Signale')

  const stability = cvarStability(scores)
  ok('tail.stability_rows', stability.rows.length === CASES && stability.measured[0]?.n === CVAR_STABILITY_MIN_SAMPLES,
    `${stability.rows.length} Zeilen, erster Wert bei n=${stability.measured[0]?.n}`)
  // Die Messung darf nicht erst ab der Schwelle anfangen, sonst bestaetigt
  // sie nur sich selbst. Ab dem eigenen Mindest-n hat jede Zeile einen Wert.
  ok('tail.stability_independent_of_recommendation',
    stability.minSamples === CVAR_STABILITY_MIN_SAMPLES &&
    stability.minSamples < CVAR_MIN_SAMPLES &&
    stability.rows.every((row) => row.cvar !== null),
    `min=${stability.minSamples}, Schwelle=${CVAR_MIN_SAMPLES}`)
  ok('tail.stability_epsilon_named', CVAR_STABILITY_EPSILON > 0 && CVAR_STABILITY_EPSILON <= 0.05, `epsilon=${CVAR_STABILITY_EPSILON}`)
  ok('tail.stability_property',
    stability.stableFrom === null || (Number.isInteger(stability.stableFrom) && stability.measured
      .filter((row) => row.n > stability.stableFrom)
      .every((row) => row.delta !== null && row.delta < CVAR_STABILITY_EPSILON)),
    `stabil ab n=${stability.stableFrom === null ? 'nicht erreicht' : stability.stableFrom}`)

  console.log(`TAIL  cvar=${overall.value} median=${median} wilson=${wilson.value} roh=${rawRate} stabil=${stability.stableFrom}`)
} finally {
  closeDb()
  // Testaufbau: Fehler absichtlich ignoriert
  try { rmSync(TMP, { recursive: true, force: true }) } catch {}
}

console.log(`analytics-tail: ${checks} Pruefungen, ${failed} Fehler`)
process.exitCode = failed ? 1 : 0
