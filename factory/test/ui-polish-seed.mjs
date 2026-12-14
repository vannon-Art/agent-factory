// Pruefstand-Daten fuer die UI-Messung. Kein Produktpfad, kein Demo-Modus:
// das Skript fuellt eine Wegwerf-DB, damit die Buehne Figuren, eine Mission und
// einen laufenden Job hat. Ohne diese Zeilen messen `ui-polish-audit.mjs` und
// jeder Screenshot nur leere Flaeche — und eine leere Flaeche beweist keine
// Plakette und keinen abgeschnittenen Hinweis.
//
// Aufruf: node factory/test/ui-polish-seed.mjs <datenverzeichnis>
// Danach den Daemon auf dasselbe Verzeichnis zeigen lassen.
import path from 'node:path'

const dir = path.resolve(process.argv[2] || '')
if (!process.argv[2]) {
  console.log('Aufruf: node factory/test/ui-polish-seed.mjs <datenverzeichnis>')
  process.exit(2)
}
process.env.FACTORY_DATA_DIR = dir
process.env.FACTORY_DB = path.join(dir, 'factory.db')

const { run, get, closeDb } = await import('../lib/db.mjs')

const now = new Date().toISOString()

// Sechs Figuren aus der echten Besetzungsliste. Kein erfundener Live-Betrieb:
// die Agenten sind `idle`, kein Job laeuft auf ihnen.
const agents = [
  ['ag-shinon', 'shinon'],
  ['ag-vannon', 'vannon'],
  ['ag-lhytaria', 'lhytaria'],
  ['ag-lillith', 'lillith'],
  ['ag-jenova', 'jenova'],
  ['ag-editor', 'editor'],
]
for (const [id, role] of agents) {
  run(
    `INSERT OR REPLACE INTO agents (id, agent_key, team, role, owner, state, created_at, updated_at, jobs, tokens)
     VALUES (?, ?, 'project', ?, 'main', 'idle', ?, ?, 0, 0)`,
    id, role, role, now, now,
  )
}

// Eine Session, eine blockierte Mission mit vier Stufen. Der Hinweis im
// Missionskopf ist damit so lang wie im Audit belegt: Zustand, Form, Revision,
// Stufe. Ohne Mission steht dort nur "0 laufen · 0 blockiert" und schneidet
// nichts ab — die Messung waere blind fuer den Befund.
run(
  `INSERT OR REPLACE INTO sessions (id, name, project, state, budget_bytes, skill_outjob, compress_enabled, compress_budget_bytes, created_at, updated_at)
   VALUES ('sess-ui-polish', 'UI-Politur', 'agent-factory', 'active', 64000, 1, 1, 0, ?, ?)`,
  now, now,
)
run(
  `INSERT OR REPLACE INTO missions (id, session_id, goal, state, stage, stage_index, scope, acceptance, work_shape, revision, replan_pending, created_at, updated_at)
   VALUES ('mis-ui-polish', 'sess-ui-polish', 'UI-Politur 0.0.14: Clip, Skeleton, Lesbarkeit, Crop, Fokus', 'blocked', 'plan-review', 1, 'repo', 'Gates Exit 0', 'small', 1, 0, ?, ?)`,
  now, now,
)
const stages = [['plan', 'complete'], ['plan-review', 'blocked'], ['implement', 'pending'], ['final-gate', 'pending']]
for (const [stage, state] of stages) {
  run(
    `INSERT OR REPLACE INTO mission_stages (mission_id, stage, state, job_id, step_id, error, report, started_at, updated_at)
     VALUES ('mis-ui-polish', ?, ?, NULL, NULL, NULL, '', ?, ?)`,
    stage, state, now, now,
  )
}

// Ein ruhender Job und ein offener Forumsfaden: Kopfzeile, Verlauf und Board
// sollen nicht leer aussehen, ohne dass ein Lauf behauptet wird.
run(
  `INSERT OR REPLACE INTO jobs (id, role, task, context, state, status, agent_id, session_id, created_at, finished_at)
   VALUES ('job-ui-polish-0001', 'main', 'UI-Politur messen', '', 'complete', 'complete', 'ag-editor', 'sess-ui-polish', ?, ?)`,
  now, now,
)
run(
  `INSERT OR REPLACE INTO threads (id, title, author, role, status, mentions, created_at)
   VALUES ('thread-ui-polish', 'Clip bei 900 px', 'main', 'main', 'open', '[]', ?)`,
  now,
)

const counts = {
  agents: get('SELECT COUNT(*) AS n FROM agents')?.n,
  missions: get('SELECT COUNT(*) AS n FROM missions')?.n,
  jobs: get('SELECT COUNT(*) AS n FROM jobs')?.n,
}
closeDb()
console.log(`Seed geschrieben: ${JSON.stringify(counts)} in ${path.join(dir, 'factory.db')}`)
