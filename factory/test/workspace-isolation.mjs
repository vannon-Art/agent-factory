// Isolation der Datenschichten: Projektzeilen bleiben im Workspace, auch
// wenn zwei Aufgaben parallel laufen. Gelerntes (Gewichte, Skills,
// Identitaeten) liegt global und ist aus jedem Workspace lesbar.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-isolation-'))
process.env.FACTORY_DB = path.join(work, 'factory.db')

const {
  all, closeDb, get, registerStoreIds, run, storeConnection,
  withGlobal, withWorkspace, GLOBAL_STORE,
} = await import('../lib/db.mjs')

registerStoreIds(['IsoA', 'IsoB'])

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  isolation.${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  isolation.${name}${detail ? ` — ${detail}` : ''}`) }
}
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const stamp = new Date().toISOString()

const insertSession = (id, name) => run(
  'INSERT INTO sessions(id, name, created_at, updated_at) VALUES (?, ?, ?, ?)',
  id, name, stamp, stamp,
)

try {
  const [a, b] = await Promise.all([
    withWorkspace('IsoA', async () => {
      await delay(10)
      insertSession('session-a', 'Projekt A')
      await delay(25)
      return {
        own: get('SELECT name FROM sessions WHERE id = ?', 'session-a'),
        foreign: get('SELECT name FROM sessions WHERE id = ?', 'session-b'),
        rows: all('SELECT id FROM sessions ORDER BY id').map((row) => row.id),
      }
    }),
    withWorkspace('IsoB', async () => {
      await delay(5)
      insertSession('session-b', 'Projekt B')
      await delay(30)
      return {
        own: get('SELECT name FROM sessions WHERE id = ?', 'session-b'),
        foreign: get('SELECT name FROM sessions WHERE id = ?', 'session-a'),
        rows: all('SELECT id FROM sessions ORDER BY id').map((row) => row.id),
      }
    }),
  ])

  ok('parallel_no_mix',
    a.own?.name === 'Projekt A' && b.own?.name === 'Projekt B' &&
    a.foreign === null && b.foreign === null &&
    JSON.stringify(a.rows) === '["session-a"]' && JSON.stringify(b.rows) === '["session-b"]',
    `${JSON.stringify(a.rows)} / ${JSON.stringify(b.rows)}`)

  ok('workspace_files_separate',
    storeConnection('IsoA').prepare('SELECT COUNT(*) AS n FROM sessions').get().n === 1 &&
    storeConnection('IsoB').prepare('SELECT COUNT(*) AS n FROM sessions').get().n === 1 &&
    storeConnection(GLOBAL_STORE).prepare('SELECT COUNT(*) AS n FROM sessions').get().n === 0)

  const legacyGlobal = withWorkspace('', () => all('SELECT id FROM sessions').map((row) => row.id))
  ok('explicit_global_context_isolated',
    !legacyGlobal.includes('session-a') && !legacyGlobal.includes('session-b'),
    JSON.stringify(legacyGlobal))

  withWorkspace('IsoA', () => run(
    'INSERT INTO weight_history(id, provider, model, weight, created_at) VALUES (?, ?, ?, ?, ?)',
    'weight-a', 'provider', 'model', 0.5, stamp,
  ))
  const learnedFromB = withWorkspace('IsoB', () => get('SELECT weight FROM weight_history WHERE id = ?', 'weight-a'))
  ok('learning_global', Number(learnedFromB?.weight) === 0.5)

  const localLearning = storeConnection('IsoA')
    .prepare('SELECT COUNT(*) AS n FROM weight_history').get().n
  ok('learning_not_copied_to_workspace', Number(localLearning) === 0, String(localLearning))

  withWorkspace('IsoA', () => run(
    "INSERT INTO meta(key, value) VALUES ('isolation:context', 'A')",
  ))
  const metaInB = withWorkspace('IsoB', () => get("SELECT value FROM meta WHERE key = 'isolation:context'"))
  const metaGlobal = withGlobal(() => get("SELECT value FROM meta WHERE key = 'isolation:context'"))
  ok('meta_stays_local', metaInB === null && metaGlobal === null)

  ok('global_has_no_project_rows',
    storeConnection(GLOBAL_STORE).prepare('SELECT COUNT(*) AS n FROM sessions').get().n === 0)

  // Schichtgrenze: Job im Workspace, Ledger/Telemetrie global. Die
  // Gilden-Metrik und die Gamma-Sammlung verbinden im Speicher; ein
  // SQL-JOIN ueber die Grenze lieferte still 0 Zeilen.
  const atoms = JSON.stringify([{ atom_id: 'a1', position_x: 0.5, format_flags: { whitespace: 'none', casing: 'none' }, priority: 1, found: true }])
  withWorkspace('IsoA', () => run(
    `INSERT INTO jobs(id, role, task, state, created_at, provider, model, guild_identity_id, exit, usage, finished_at)
     VALUES ('iso-job-1', 'editor', 'Isolation', 'complete', ?, 'prov', 'mod', 'id-iso', 0, '{"prompt_tokens":10,"completion_tokens":5}', ?)`,
    stamp, stamp,
  ))
  withGlobal(() => {
    run(`INSERT INTO progression_ledger(source_key, role, ref_id, category, xp_delta, outcome, reason, created_at) VALUES ('iso-led-1', 'editor', 'iso-job-1', 'job_success', 10, 'ok', 'isolation', ?)`, stamp)
    run(`INSERT INTO agent_work_telemetry(job_id, agent_id, role, composite_score, quality_score, efficiency_score, tokens, context_atoms, created_at)
         VALUES ('iso-job-1', 'agent-iso', 'editor', 0.9, 0.8, 0.7, 100, ?, ?)`, atoms, stamp)
  })
  const { metricsForIdentities } = await import('../lib/guild/metrics.mjs')
  const isoMetric = metricsForIdentities([{ id: 'id-iso', provider: 'prov', model: 'mod', seat: 1 }]).get('id-iso')
  ok('guild_metrics_across_layers',
    isoMetric?.jobs === 1 && isoMetric?.xp === 10 && isoMetric?.competence?.samples === 1,
    JSON.stringify({ jobs: isoMetric?.jobs, xp: isoMetric?.xp, samples: isoMetric?.competence?.samples }))
  const { collectGammaCases } = await import('../lib/analytics/gamma-calibration.mjs')
  const isoCases = collectGammaCases('prov')
  ok('gamma_cases_across_layers', isoCases.length === 1 && isoCases[0].provider === 'prov', String(isoCases.length))
} finally {
  closeDb()
  fs.rmSync(work, { recursive: true, force: true })
}

if (failed) {
  console.log(`${failed} Isolation-Pruefung(en) rot`)
  process.exitCode = 1
} else {
  console.log('Isolation der Datenschichten gruen')
}
