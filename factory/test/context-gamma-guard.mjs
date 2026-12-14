// Abnahme: Positions- und Formatsignal sind nur dann eine Messung, wenn jedes
// Atom `atom_id`, `position_x` und `format_flags` traegt. Halbe Atome werden
// verworfen, nicht mit Defaults aufgefuellt. Gamma bleibt aus dem Ranking
// heraus, solange es keine echte Kalibrierung gibt.
import path from 'node:path'
import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'

const TMP = mkdtempSync(path.join(os.tmpdir(), 'factory-gamma-guard-'))
process.env.FACTORY_DATA_DIR = TMP
process.env.FACTORY_DB = path.join(TMP, 'gamma-guard.db')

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

const { normalizeMeasuredAtoms } = await import('../lib/analytics/context-gamma.mjs')
const { recordAgentWorkTelemetry } = await import('../lib/skill-telemetry.mjs')
const { get, run, closeDb } = await import('../lib/db.mjs')
const { rankGuild } = await import('../lib/guild/ranking.mjs')

const GOOD = { atom_id: 'a1', position_x: 0.5, format_flags: { whitespace: 'none', casing: 'none' }, priority: 1, found: true }
const NO_ID = { position_x: 0.4, format_flags: {}, priority: 1, found: true }
const NO_POSITION = { atom_id: 'a2', position_x: null, format_flags: {}, priority: 1, found: false }
const OUT_OF_RANGE = { atom_id: 'a3', position_x: 1.4, format_flags: {}, priority: 1, found: true }
const NO_FLAGS = { atom_id: 'a4', position_x: 0.2, priority: 1, found: true }

const entry = (name, gamma) => ({
  key: name,
  id: name,
  xp: 100,
  stats: { completed: 10, jobs: 10, lastAt: new Date().toISOString() },
  router: { score: 0.5, attempts: 10, reliability: 0.5 },
  competence: { samples: 40, composite: 0.7, quality: 0.7, efficiency: 0.7, domains: {} },
  relation: { confirmed: 0 },
  cost: { perJob: 3000, samples: 0 },
  context: { gamma, samples: 40, atoms: 40 },
  role: 'editor',
})

const now = new Date().toISOString()
const job = (id, sections, gamma, provider = 'test') => ({
  id,
  agent_id: 'ag-gamma',
  role: 'editor',
  job_kind: 'work',
  state: 'complete',
  status: 'complete',
  exit: 0,
  provider,
  task: 'Auftrag mit Nachweis in factory/lib/analytics/context-gamma.mjs.',
  started_at: now,
  finished_at: now,
  created_at: now,
  usage: { prompt_tokens: 100, completion_tokens: 50 },
  contract: JSON.stringify({ role: 'editor', status: 'complete', summary: 'Sauber.', evidence: ['factory/lib/analytics/context-gamma.mjs:1'] }),
  contextSections: { sections, gamma },
})

try {
  const measured = normalizeMeasuredAtoms([GOOD, NO_ID, NO_POSITION, OUT_OF_RANGE, NO_FLAGS])
  ok('gamma.normalize_keeps_complete', measured.atoms.length === 1 && measured.atoms[0].atom_id === 'a1' &&
    Number.isFinite(measured.atoms[0].position_x) &&
    measured.atoms[0].format_flags && typeof measured.atoms[0].format_flags === 'object',
    JSON.stringify(measured.atoms))
  ok('gamma.normalize_drops_reason', measured.dropped.length === 4 &&
    measured.dropped.some((row) => row.reason === 'atom_id') &&
    measured.dropped.some((row) => row.reason === 'position_x') &&
    measured.dropped.some((row) => row.reason === 'position_range') &&
    measured.dropped.some((row) => row.reason === 'format_flags'),
    JSON.stringify(measured.dropped))

  run("INSERT INTO agents (id, role, owner, state, jobs, tokens, created_at) VALUES ('ag-gamma', 'editor', 'test', 'active', 0, 0, ?)", now)
  const mixed = recordAgentWorkTelemetry(job('job-gamma-mixed', [GOOD, NO_ID], { value: 0.9, reason: null }), { agentId: 'ag-gamma' })
  const mixedRow = get('SELECT context_atoms, context_gamma, context_gamma_reason FROM agent_work_telemetry WHERE job_id = ?', 'job-gamma-mixed')
  const stored = JSON.parse(mixedRow.context_atoms)
  ok('gamma.telemetry_atomic', stored.length === 1 && Boolean(stored[0].atom_id) &&
    Number.isFinite(Number(stored[0].position_x)) && Boolean(stored[0].format_flags),
    mixedRow.context_atoms)
  ok('gamma.telemetry_gamma_recomputed', Number.isFinite(Number(mixedRow.context_gamma)) && /verworfen/.test(mixedRow.context_gamma_reason || ''),
    `gamma=${mixedRow.context_gamma}, grund=${mixedRow.context_gamma_reason}`)
  ok('gamma.telemetry_returns_row', mixed?.job_id === 'job-gamma-mixed')

  recordAgentWorkTelemetry(job('job-gamma-empty', [NO_POSITION], { value: null, reason: 'kein Abschnitt im Prompt gefunden' }), { agentId: 'ag-gamma' })
  const emptyRow = get('SELECT context_atoms, context_gamma, context_gamma_reason FROM agent_work_telemetry WHERE job_id = ?', 'job-gamma-empty')
  ok('gamma.telemetry_no_fake_zero', JSON.parse(emptyRow.context_atoms).length === 0 && emptyRow.context_gamma === null &&
    /verworfen/.test(emptyRow.context_gamma_reason || ''),
    `gamma=${emptyRow.context_gamma}, grund=${emptyRow.context_gamma_reason}`)

  const rankA = rankGuild([entry('a', 1)])
  const rankB = rankGuild([entry('a', 0.4)])
  ok('gamma.ranking_ignores', rankA[0].score === rankB[0].score,
    `${rankA[0].score} == ${rankB[0].score}`)

  const columns = get("SELECT COUNT(*) AS n FROM pragma_table_info('agent_work_telemetry') WHERE name IN ('context_atoms','context_gamma','context_gamma_reason')")
  ok('gamma.schema_columns', Number(columns?.n) === 3, `spalten=${columns?.n}`)
} finally {
  closeDb()
  // Aufraeumen: der Temp-Ordner dieser Suite hat nach dem Lauf keinen Wert;
  // ein Fehler beim Loeschen darf den Befund nicht verdecken.
  try { rmSync(TMP, { recursive: true, force: true }) } catch {}
}

console.log(`context-gamma-guard: ${checks} Pruefungen, ${failed} Fehler`)
process.exitCode = failed ? 1 : 0
