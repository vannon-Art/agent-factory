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
