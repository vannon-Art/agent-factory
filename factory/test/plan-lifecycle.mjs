// Planobjekt (B1): persistieren, validieren, revisionieren, rekonstruieren.
// Eigene Temp-DB, kein Provider, kein Netz. Der "Neustart" ist ein echter
// zweiter Node-Prozess auf derselben Datei — kein Modul-Cache-Trick.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'

const dir = mkdtempSync(path.join(os.tmpdir(), 'factory-plan-'))
const dbFile = path.join(dir, 'plan.db')
process.env.FACTORY_DB = dbFile
// Auch der Datenordner muss temporaer sein: unter `spawnSync` erbt der Prozess
// sonst die echte Umgebung und schreibt neben der Temp-DB in echte Daten.
process.env.FACTORY_DATA_DIR = dir
process.env.FACTORY_WORKERS = '0'

const { run, get, closeDb } = await import('../lib/db.mjs')
const {
  writePlan,
  loadPlan,
  nextStage,
  nextStageIndex,
  completeStepsForStage,
  recordRevision,
  revisionHistory,
} = await import('../lib/mission/plan.mjs')
const { validateContract } = await import('../lib/domain/contract.mjs')
const { MISSION_STAGES } = await import('../lib/mission/stages.mjs')

const results = []
const ok = (name, condition, detail = '') => {
  results.push({ name, ok: Boolean(condition) })
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`)
}

const at = new Date().toISOString()
const missionId = 'mission-plan-test'
run(
  `INSERT INTO missions(id, session_id, goal, state, stage, stage_index, scope, acceptance, revision, created_at, updated_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  missionId, 'session-plan-test', 'Plan-Test', 'running', 'plan', 0, 'scope-alt', 'abnahme-alt', 1, at, at,
)

const step = (id, deps = [], extra = {}) => ({
  id,
  title: `Titel ${id}`,
  purpose: `Zweck ${id}`,
  depends_on: deps,
  expected_result: `Ergebnis ${id}`,
  acceptance: `Abnahme ${id}`,
  ...extra,
})

const base = {
  steps: [step('plan:scope'), step('implement:api', ['plan:scope']), step('implement:ui')],
}

try {
  // --- 1. Schreiben und Lesen ---------------------------------------------
  const written = writePlan(missionId, 1, base, { scope: 'scope-alt', acceptance: 'abnahme-alt' })
  ok('plan.write_load', written?.steps?.length === 3 && written.steps[0].id === 'plan:scope', `${written?.steps?.length} Schritte`)
  const revisionRow = get('SELECT * FROM mission_revisions WHERE mission_id = ? AND revision = 1', missionId)
  ok('plan.revision_row', Boolean(revisionRow?.plan_json) && revisionRow.author === 'orchestrator')

  // --- 2. Stufenfolge aus dem Plan, nicht aus index+1 ----------------------
  ok('plan.next_skips_empty_stage', nextStageIndex(missionId, 1, 0) === 2, String(nextStageIndex(missionId, 1, 0)))
  ok('plan.next_respects_dependency', nextStageIndex(missionId, 1, 1) === 2, 'implement ist bereit, api wartet auf plan:scope')

  // --- 3. Contract-Validierung --------------------------------------------
  const schema = JSON.parse(readFileSync(new URL('../contracts/output.json', import.meta.url)))
  const contract = {
    role: 'orchestrator',
    status: 'complete',
    summary: 'Plan-Test',
    evidence: [],
    board: { state: 'working', summary: 'ok', openTasks: [], knownIssues: [], checked: ['orchestrator'], handoff: '' },
    scope: 'scope',
    acceptance: 'abnahme',
    plan: base,
  }
  ok('plan.contract_valid', validateContract(schema, 'orchestrator', contract) === null, String(validateContract(schema, 'orchestrator', contract)))
  const emptyPlan = { ...contract, plan: { steps: [] } }
  ok('plan.contract_empty_rejected', /plan\.steps/.test(validateContract(schema, 'orchestrator', emptyPlan) || ''), String(validateContract(schema, 'orchestrator', emptyPlan)))
  const cyclic = { ...contract, plan: { steps: [step('a', ['b']), step('b', ['a'])] } }
  ok('plan.cycle_rejected', /Zyklus/.test(validateContract(schema, 'orchestrator', cyclic) || ''), String(validateContract(schema, 'orchestrator', cyclic)))
  const unknownDep = { ...contract, plan: { steps: [step('implement:x', ['gibt-es-nicht'])] } }
  ok('plan.unknown_dep_rejected', /unbekannte id/.test(validateContract(schema, 'orchestrator', unknownDep) || ''))
  const unknownStage = { ...contract, plan: { steps: [step('quatsch:x')] } }
  ok('plan.unknown_stage_rejected', /Stufe "quatsch"/.test(validateContract(schema, 'orchestrator', unknownStage) || ''))

  // --- 3b. Die gerade abgenommene Stufe erfuellt ihre Abhaengigkeiten ------
  const chained = { steps: [step('plan:scope'), step('implement:api', ['plan:scope'])] }
  writePlan(missionId, 1, chained)
  ok('plan.chain_blocks_without_completion', nextStageIndex(missionId, 1, 0) === null, String(nextStageIndex(missionId, 1, 0)))
  ok('plan.chain_ready_after_stage', nextStageIndex(missionId, 1, 0, { completedStage: 'plan' }) === 2, String(nextStageIndex(missionId, 1, 0, { completedStage: 'plan' })))
  writePlan(missionId, 1, base)

  // --- 4. Abhaengigkeit in spaeterer Stufe: Schreiben abgelehnt, Executor blockt ---
  // Frueher wurde dieser Plan persistiert und nextStage lieferte null. Jetzt
  // lehnt die Schreibgrenze ihn ab (planProblem, Stufenrang). Der Executor
  // selbst bleibt defensiv: ein so alter/pending Plan liefert weiterhin
  // null, statt blind die naechste Stufe zu ziehen.
  const blockedByLaterStage = { steps: [step('implement:late', ['harden:fix']), step('harden:fix')] }
  let writeRejected = null
  try { writePlan(missionId, 1, blockedByLaterStage) } catch (error) { writeRejected = error }
  const deadlockStillNull = nextStage(missionId, 1, 'plan-review', { plan: blockedByLaterStage }) === null
  ok('plan.backward_dep_rejected_and_blocks',
    writeRejected?.code === 'invalid_plan' && /spaetere Stufe/.test(writeRejected.message) && deadlockStillNull,
    `${writeRejected?.message || 'kein Fehler'} · Executor: ${deadlockStillNull ? 'null' : 'nicht null'}`)
  writePlan(missionId, 1, base)

  // --- 5. Abgenommene Stufe schliesst ihre Schritte ------------------------
  const closed = completeStepsForStage(missionId, 1, 'plan', 'job-plan-1')
  ok('plan.complete_marks_steps', closed === 1, String(closed))
  ok('plan.complete_idempotent', completeStepsForStage(missionId, 1, 'plan', 'job-plan-1') === 0)

  // --- 6. Neustart: zweiter Prozess, dieselbe DB ---------------------------
  const planUrl = pathToFileURL(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../lib/mission/plan.mjs')).href
  const script = `
    import { loadPlan } from ${JSON.stringify(planUrl)}
    const plan = loadPlan(${JSON.stringify(missionId)}, 1)
    console.log(JSON.stringify({ revision: plan?.revision, ids: plan?.steps?.map((s) => s.id) }))
  `
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    env: { ...process.env, FACTORY_DB: dbFile, FACTORY_WORKERS: '0' },
    encoding: 'utf8',
  })
  let restarted = null
  try {
    restarted = JSON.parse(String(child.stdout || '').trim().split('\n').pop())
  // Testaufbau: Fehler absichtlich ignoriert
  } catch {}
  ok('plan.restart_reconstructs', child.status === 0 && restarted?.ids?.join(',') === 'plan:scope,implement:api,implement:ui', `${child.status} ${(child.stderr || '').slice(0, 120)}`)

  // --- 7. Revisionen: alt bleibt lesbar, neu ist eigenstaendig -------------
  recordRevision(missionId, { revision: 2, scope: 'scope-neu', acceptance: 'abnahme-neu', author: 'user' })
  ok('plan.old_revision_kept', loadPlan(missionId, 1)?.steps?.length === 3)
  ok('plan.revision_history', revisionHistory(missionId).length === 2, String(revisionHistory(missionId).length))
  ok('plan.new_revision_without_plan', loadPlan(missionId, 2) === null, 'neue Revision ohne Plan ist leer, nicht gelogen')

  // --- 8. Ergaenzen, teilen, entfernen -------------------------------------
  const added = writePlan(missionId, 2, { steps: [...base.steps, step('implement:docs')] })
  ok('plan.add_step', added.steps.length === 4)
  const split = writePlan(missionId, 2, {
    steps: [...base.steps, step('implement:docs'), step('implement:docs-tests', ['implement:docs'])],
  })
  ok('plan.split_step', split.steps.length === 5 && split.steps[4].depends_on[0] === 'implement:docs')
  const removed = writePlan(missionId, 2, { steps: [step('implement:ui')] })
  ok('plan.remove_steps', removed.steps.length === 1)
  ok('plan.old_revision_still_three', loadPlan(missionId, 1)?.steps?.length === 3)
  ok('plan.stages_constant', MISSION_STAGES.length === 7, 'die Stufenliste bleibt das Template, nicht die Wahrheit')

  // --- 9. B1b: Stufe ist persistierter Zustand ---------------------------
  // Rev 1 hat 3 Schritte, Rev 2 hat 5 — der Replan aendert die Zeilenzahl.
  // `implement:late` steht ordinal NACH `final-gate:abnahme`; die Stufe darf
  // trotzdem nicht aus der Reihenfolge geraten werden.
  const replanned = writePlan(missionId, 2, {
    steps: [
      step('plan:scope'),
      step('implement:api', ['plan:scope']),
      step('final-gate:abnahme', ['implement:api']),
      step('harden:fix', ['implement:api']),
      step('implement:late'),
    ],
  })
  ok('plan.replan_row_count', replanned.steps.length === 5 && loadPlan(missionId, 1).steps.length === 3,
    `${replanned.steps.length}/3`)
  const kinds = Object.fromEntries(replanned.steps.map((s) => [s.id, s.stage_kind]))
  ok('plan.stage_kind_persisted',
    kinds['plan:scope'] === 'plan' && kinds['implement:api'] === 'implement'
      && kinds['harden:fix'] === 'harden' && kinds['final-gate:abnahme'] === 'final-gate',
    JSON.stringify(kinds))
  const dbKinds = get(
    `SELECT stage_kind FROM mission_steps WHERE mission_id = ? AND revision = 2 AND id LIKE '%:harden:fix'`,
    missionId,
  )
  ok('plan.stage_kind_in_db', dbKinds?.stage_kind === 'harden', String(dbKinds?.stage_kind))

  // Die Spalte schlaegt das ID-Praefix: absichtlich verstellen, lesen, zurueck.
  run(
    `UPDATE mission_steps SET stage_kind = 'adversarial-review' WHERE mission_id = ? AND revision = 2 AND id LIKE '%:harden:fix'`,
    missionId,
  )
  const moved = loadPlan(missionId, 2).steps.find((s) => s.id === 'harden:fix')
  ok('plan.stage_kind_beats_prefix', moved?.stage_kind === 'adversarial-review', String(moved?.stage_kind))
  run(
    `UPDATE mission_steps SET stage_kind = 'harden' WHERE mission_id = ? AND revision = 2 AND id LIKE '%:harden:fix'`,
    missionId,
  )

  // Nach `implement` kommt `harden` (Schritt ordinal spaeter als final-gate).
  const afterImplement = nextStage(missionId, 2, 'implement', { completedStage: 'implement' })
  ok('plan.next_after_implement_harden',
    afterImplement?.stage === 'harden' && afterImplement?.stepId === 'harden:fix',
    JSON.stringify(afterImplement))
  const afterGate = nextStage(missionId, 2, 'final-gate', { completedStage: 'final-gate' })
  ok('plan.next_after_final_gate_push', afterGate?.stage === 'push', JSON.stringify(afterGate))
  const atEnd = nextStage(missionId, 2, 'push')
  ok('plan.next_done_after_push', atEnd?.done === true, JSON.stringify(atEnd))

  // Neustart: der Kindprozess liest Rev 2 samt `stage_kind` aus der Spalte.
  const kindScript = `
    import { loadPlan } from ${JSON.stringify(planUrl)}
    const plan = loadPlan(${JSON.stringify(missionId)}, 2)
    console.log(JSON.stringify({ count: plan?.steps?.length, kinds: Object.fromEntries((plan?.steps || []).map((s) => [s.id, s.stage_kind])) }))
  `
  const kindChild = spawnSync(process.execPath, ['--input-type=module', '-e', kindScript], {
    env: { ...process.env, FACTORY_DB: dbFile, FACTORY_WORKERS: '0' },
    encoding: 'utf8',
  })
  let restartedKinds = null
  try {
    restartedKinds = JSON.parse(String(kindChild.stdout || '').trim().split('\n').pop())
  // Testaufbau: Fehler absichtlich ignoriert
  } catch {}
  ok('plan.restart_stage_kind',
    kindChild.status === 0 && restartedKinds?.count === 5
      && restartedKinds?.kinds?.['harden:fix'] === 'harden'
      && restartedKinds?.kinds?.['final-gate:abnahme'] === 'final-gate',
    `${kindChild.status} ${String(kindChild.stderr || '').slice(0, 120)}`)

  // Beweis, dass die Spalte auch nach einem Neustart die Wahrheit ist: einen
  // vom Praefix abweichenden Wert setzen, Kindprozess lesen lassen, zurueck.
  run(
    `UPDATE mission_steps SET stage_kind = 'adversarial-review' WHERE mission_id = ? AND revision = 2 AND id LIKE '%:harden:fix'`,
    missionId,
  )
  const columnScript = `
    import { loadPlan } from ${JSON.stringify(planUrl)}
    const plan = loadPlan(${JSON.stringify(missionId)}, 2)
    console.log(JSON.stringify(plan?.steps?.find((s) => s.id === 'harden:fix')?.stage_kind || null))
  `
  const columnChild = spawnSync(process.execPath, ['--input-type=module', '-e', columnScript], {
    env: { ...process.env, FACTORY_DB: dbFile, FACTORY_WORKERS: '0' },
    encoding: 'utf8',
  })
  let columnKind = null
  try {
    columnKind = JSON.parse(String(columnChild.stdout || '').trim().split('\n').pop())
  // Testaufbau: Fehler absichtlich ignoriert
  } catch {}
  ok('plan.restart_stage_kind_is_column',
    columnChild.status === 0 && columnKind === 'adversarial-review',
    `${columnChild.status} ${String(columnChild.stdout || columnChild.stderr || '').slice(0, 120)}`)
  run(
    `UPDATE mission_steps SET stage_kind = 'harden' WHERE mission_id = ? AND revision = 2 AND id LIKE '%:harden:fix'`,
    missionId,
  )
} finally {
  closeDb()
  rmSync(dir, { recursive: true, force: true })
}

const failed = results.filter((row) => !row.ok)
console.log(`\nPlan-Lifecycle: ${results.length - failed.length}/${results.length} PASS`)
process.exit(failed.length ? 1 : 0)
