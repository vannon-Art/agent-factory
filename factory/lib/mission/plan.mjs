// Der Erwartungsplan einer Mission: Schritte, Abhaengigkeiten, pruefbares
// Ergebnis. Persistiert in mission_steps, versioniert in mission_revisions.
// Kein Modellaufruf, kein Lock — der Aufrufer haelt den Missions-Lock oder ist
// der Heartbeat.
//
// Zuordnung Schritt -> Stufe: Die Schritt-ID traegt die Stufe als Praefix
// (`implement:api`, `harden:doku`). Ohne Praefix gehoert der Schritt zur
// Implementierung. Damit braucht die Plantabelle keine zweite Stufenspalte,
// und ein unbekanntes Praefix faellt in der Validierung auf.
import { all, get, run, tx } from '../db.mjs'
import { nowIso } from '../store.mjs'
import { planProblem } from '../domain/contract.mjs'
import { MISSION_STAGES } from './stages.mjs'

const STAGE_IDS = MISSION_STAGES.map((stage) => stage.id)
export const DEFAULT_STEP_STAGE = 'implement'

// Endabnahme und Push sind der Vertrag der Mission, keine Arbeitspakete:
// sie laufen auch dann, wenn der Plan fuer sie keinen Schritt nennt.
const MANDATORY_STAGES = new Set(['final-gate', 'push'])

export function stepStage(id) {
  const text = String(id || '')
  const cut = text.indexOf(':')
  if (cut <= 0) return DEFAULT_STEP_STAGE
  const prefix = text.slice(0, cut)
  return STAGE_IDS.includes(prefix) ? prefix : DEFAULT_STEP_STAGE
}

// Die Stufe eines Schritts ist persistierter Zustand. Das ID-Praefix ist nur
// noch Herkunft und Validierung; wenn beides auseinanderlaeuft, gewinnt die
// Spalte. `stepStage()` bleibt der Fallback fuer Zeilen aus der Zeit davor.
function stageOfStep(step) {
  const stored = String(step?.stage_kind || '').trim()
  return STAGE_IDS.includes(stored) ? stored : stepStage(step?.id)
}

export function validatePlan(plan) {
  return planProblem(plan, STAGE_IDS)
}

export function normalizePlan(plan) {
  return {
    steps: plan.steps.map((step, index) => ({
      id: String(step.id).trim(),
      ordinal: index,
      title: String(step.title).trim(),
      purpose: String(step.purpose || '').trim(),
      depends_on: [...new Set(step.depends_on.map((dep) => String(dep).trim()))],
      expected_result: String(step.expected_result).trim(),
      acceptance: String(step.acceptance).trim(),
    })),
  }
}

// mission_steps.id ist ein globaler PK. Schritt-IDs sind es nicht — zwei
// Missionen und zwei Revisionen duerfen beide `implement:api` planen. Deshalb
// wird der Zeilen-PK mit Mission UND Revision namespaced und beim Lesen wieder
// abgeschnitten.
const rowId = (missionId, revision, stepId) => `${missionId}:${revision}:${stepId}`
const stepIdFromRow = (missionId, revision, id) => {
  const prefix = `${missionId}:${revision}:`
  return String(id).startsWith(prefix) ? String(id).slice(prefix.length) : String(id)
}

function parseDependencies(missionId, revision, raw) {
  try {
    const parsed = JSON.parse(String(raw || '[]'))
    return Array.isArray(parsed)
      ? parsed.map((dep) => stepIdFromRow(missionId, revision, dep))
      : []
  } catch {
    return []
  }
}

// Backfill NUR fuer Zeilen von vor B1b (Spalte damals NULL). Sie werden aus dem
// Praefix einmalig nachgetragen; danach ist die Spalte die Wahrheit und wird
// nie wieder ueberschrieben. Bewusst nicht in migrate.mjs: dort liefe der
// Import von stages.mjs in die TDZ (db -> migrate -> stages -> db), weil db.mjs
// migrate schon beim Laden ausfuehrt.
let stageKindsChecked = false
function backfillStageKinds() {
  if (stageKindsChecked) return
  stageKindsChecked = true
  const rows = all('SELECT id, mission_id, revision FROM mission_steps WHERE stage_kind IS NULL')
  for (const row of rows) {
    const prefix = `${row.mission_id}:${row.revision}:`
    const stepId = String(row.id).startsWith(prefix) ? String(row.id).slice(prefix.length) : String(row.id)
    const cut = stepId.indexOf(':')
    const kind = cut > 0 && STAGE_IDS.includes(stepId.slice(0, cut)) ? stepId.slice(0, cut) : DEFAULT_STEP_STAGE
    run('UPDATE mission_steps SET stage_kind = ? WHERE id = ? AND stage_kind IS NULL', kind, row.id)
  }
}

export function loadPlan(missionId, revision) {
  backfillStageKinds()
  const rev = Number(revision) || 1
  const rows = all(
    'SELECT * FROM mission_steps WHERE mission_id = ? AND revision = ? ORDER BY ordinal ASC',
    missionId,
    rev,
  )
  if (!rows.length) return null
  return {
    mission_id: missionId,
    revision: rev,
    steps: rows.map((row) => ({
      id: stepIdFromRow(missionId, rev, row.id),
      ordinal: row.ordinal,
      title: row.title,
      purpose: row.purpose,
      depends_on: parseDependencies(missionId, rev, row.depends_on),
      expected_result: row.expected_result,
      acceptance: row.acceptance,
      stage_kind: stageOfStep({ id: stepIdFromRow(missionId, rev, row.id), stage_kind: row.stage_kind }),
      state: row.state,
      job_id: row.job_id,
    })),
  }
}

export function planSteps(mission) {
  if (!mission?.id) return null
  return loadPlan(mission.id, mission.revision)
}

// Der Plan-Job der Mission. Eine Adresse, zwei Leser: der Replan holt hier den
// Plan zur Uebernahme, der Pruefer-Prompt dieselbe Quelle. Ein zweiter
// SELECT mit anderem Filter waere eine zweite Wahrheit.
export function planStageJob(mission) {
  if (!mission?.id) return null
  const row = get("SELECT job_id FROM mission_stages WHERE mission_id = ? AND stage = 'plan'", mission.id)
  return row?.job_id ? get('SELECT * FROM jobs WHERE id = ?', row.job_id) : null
}

// Der maschinenlesbare Plan aus dem Contract eines Jobs. Validierung ist Sache
// des Aufrufers — hier wird nur gelesen, was der Job behauptet.
export function planFromContract(job) {
  if (!job?.contract) return null
  let contract = null
  try {
    contract = typeof job.contract === 'string' ? JSON.parse(job.contract) : job.contract
  } catch {
    return null
  }
  const plan = contract?.plan
  return plan && typeof plan === 'object' && Array.isArray(plan.steps) ? plan : null
}

// Ein Plan aus dem Contract ist noch keine Tabellenzeile. Fuer die Wegewahl
// braucht er dieselben Felder wie `loadPlan`: ordinal aus der Position,
// depends_on als Array, kein Schritt erledigt.
export function pendingPlanSteps(plan) {
  const steps = Array.isArray(plan?.steps) ? plan.steps : []
  return steps.map((step, index) => ({
    id: String(step?.id ?? '').trim(),
    ordinal: index,
    title: String(step?.title ?? ''),
    purpose: String(step?.purpose ?? ''),
    depends_on: Array.isArray(step?.depends_on) ? step.depends_on.map((dep) => String(dep).trim()) : [],
    expected_result: String(step?.expected_result ?? ''),
    acceptance: String(step?.acceptance ?? ''),
    state: 'pending',
  }))
}

// Schreibt den Plan einer Revision. Dieselbe Revision wird ersetzt (Replanning
// ist ein Update, keine zweite Wahrheit); aeltere Revisionen bleiben lesbar.
export function writePlan(missionId, revision, plan, meta = {}) {
  const issue = validatePlan(plan)
  if (issue) throw Object.assign(new Error(issue), { code: 'invalid_plan' })
  const normalized = normalizePlan(plan)
  // Ein Modell benennt gelegentlich alle Schritte mit `plan:` und meint die
  // Ausfuehrung. Sonst sind nach der Planstufe alle Schritte erledigt und
  // Implementierung, Review und Haertung werden uebersprungen.
  const onlyPlan = normalized.steps.length > 0 && normalized.steps.every((step) => stepStage(step.id) === 'plan')
  const stageKind = (step) => onlyPlan ? DEFAULT_STEP_STAGE : stepStage(step.id)
  const rev = Number(revision) || 1
  const at = nowIso()
  tx(() => {
    run('DELETE FROM mission_steps WHERE mission_id = ? AND revision = ?', missionId, rev)
    for (const step of normalized.steps) {
      run(
        `INSERT INTO mission_steps(id, mission_id, revision, ordinal, title, purpose, depends_on,
           expected_result, acceptance, stage_kind, state, job_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', NULL, ?)`,
        rowId(missionId, rev, step.id),
        missionId,
        rev,
        step.ordinal,
        step.title,
        step.purpose,
        JSON.stringify(step.depends_on.map((dep) => rowId(missionId, rev, dep))),
        step.expected_result,
        step.acceptance,
        stageKind(step),
        at,
      )
    }
    run(
      `INSERT INTO mission_revisions(mission_id, revision, scope, acceptance, plan_json, author, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(mission_id, revision) DO UPDATE SET
         scope = excluded.scope,
         acceptance = excluded.acceptance,
         plan_json = excluded.plan_json,
         author = excluded.author`,
      missionId,
      rev,
      String(meta.scope || ''),
      String(meta.acceptance || ''),
      JSON.stringify(normalized.steps),
      String(meta.author || 'orchestrator'),
      at,
    )
  })
  return loadPlan(missionId, rev)
}

// Historie ohne Plan: eine Scope-Revision ist auch dann eine Revision, wenn
// (noch) kein Plan dazu existiert. Alte Planstaende werden nicht ueberschrieben.
export function recordRevision(missionId, { revision, scope = '', acceptance = '', author = 'user' } = {}) {
  const rev = Number(revision) || 1
  run(
    `INSERT INTO mission_revisions(mission_id, revision, scope, acceptance, plan_json, author, created_at)
     VALUES (?, ?, ?, ?, '[]', ?, ?)
     ON CONFLICT(mission_id, revision) DO UPDATE SET
       scope = excluded.scope,
       acceptance = excluded.acceptance,
       author = excluded.author`,
    missionId,
    rev,
    String(scope || ''),
    String(acceptance || ''),
    String(author || 'user'),
    nowIso(),
  )
  return get('SELECT * FROM mission_revisions WHERE mission_id = ? AND revision = ?', missionId, rev)
}

export function revisionHistory(missionId) {
  return all(
    'SELECT revision, scope, acceptance, plan_json, author, created_at FROM mission_revisions WHERE mission_id = ? ORDER BY revision ASC',
    missionId,
  )
}

function dependenciesComplete(step, byId) {
  return (step.depends_on || []).every((dep) => byId.get(dep)?.state === 'complete')
}

// Naechste ausfuehrbare Stufe, adressiert ueber die persistierte Stufe und
// den Plan-Schritt — nicht ueber den Array-Index. Ein Replan mit anderer
// Zeilenzahl verschiebt Indizes; `stage` und `stepId` bleiben gueltig.
// Rueckgabe: null (Abhaengigkeit nicht erfuellt) | { done: true } |
// { stage, stepId }.
export function nextStage(missionId, revision, currentStageId, { completedStage = null, plan: pending = null, falsify = false } = {}) {
  const start = STAGE_IDS.indexOf(String(currentStageId || ''))
  if (start === -1) return null
  // `pending` ist der Plan aus dem Contract, der noch nicht in
  // `mission_steps` steht. Er entscheidet die Wegewahl mit, damit die
  // Uebernahme erst mit dem Stufenabschluss faellt (advance.mjs).
  const plan = pending ? { steps: pendingPlanSteps(pending) } : loadPlan(missionId, revision)
  if (!plan) {
    // Alter Pfad ohne Plan: die feste Sieben-Stufen-Folge bleibt Default.
    const next = MISSION_STAGES[start + 1]
    return next ? { stage: next.id, stepId: null } : { done: true }
  }
  // Die Stufe, die gerade abgenommen wird, zaehlt fuer die Abhaengigkeiten
  // schon als complete — sonst blockt eine Kette, die nur von dieser Stufe
  // abhaengt, im selben Uebergang, in dem sie erfuellt wurde.
  const steps = plan.steps.map((step) =>
    completedStage && stageOfStep(step) === completedStage ? { ...step, state: 'complete' } : step,
  )
  const byId = new Map(steps.map((step) => [step.id, step]))
  const byStage = new Map()
  for (const step of steps) {
    const stage = stageOfStep(step)
    if (!byStage.has(stage)) byStage.set(stage, [])
    byStage.get(stage).push(step)
  }
  for (let index = start + 1; index < MISSION_STAGES.length; index += 1) {
    const stage = MISSION_STAGES[index].id
    const own = (byStage.get(stage) || []).slice().sort((a, b) => a.ordinal - b.ordinal)
    // Die Pruefstufe ist mit Falsifizierung Pflicht, auch ohne eigenen
    // Plan-Schritt: sonst ueberspringt ein persistierter Plan die Pruefung
    // und der Lauf geht am Urteil vorbei (Audit Missionskette).
    if (stage === 'plan-review' && falsify && !own.length) return { stage, stepId: null }
    if (!own.length) {
      if (MANDATORY_STAGES.has(stage)) return { stage, stepId: null }
      continue
    }
    if (own.every((step) => step.state === 'complete')) continue
    const ready = own.find((step) => dependenciesComplete(step, byId))
    return ready ? { stage, stepId: ready.id } : null
  }
  return { done: true }
}

// Kompatibilitaet fuer Aufrufer, die noch einen Index erwarten. Die Wahrheit
// liegt in nextStage(); hier wird nur uebersetzt.
export function nextStageIndex(missionId, revision, currentIndex, options = {}) {
  const current = MISSION_STAGES[Number(currentIndex) || 0]
  if (!current) return null
  const result = nextStage(missionId, revision, current.id, options)
  if (!result) return null
  return result.done ? MISSION_STAGES.length : STAGE_IDS.indexOf(result.stage)
}

// Eine abgenommene Stufe schliesst ihre Schritte ab — nur so werden
// Abhaengigkeiten spaeterer Schritte ueberhaupt erfuellbar.
export function completeStepsForStage(missionId, revision, stageId, jobId = null) {
  const steps = (loadPlan(missionId, revision)?.steps || []).filter((step) => stageOfStep(step) === stageId)
  if (!steps.length) return 0
  let changed = 0
  for (const step of steps) {
    if (step.state === 'complete') continue
    const result = run(
      `UPDATE mission_steps SET state = 'complete', job_id = COALESCE(job_id, ?)
       WHERE id = ? AND mission_id = ? AND revision = ?`,
      jobId,
      rowId(missionId, Number(revision) || 1, step.id),
      missionId,
      Number(revision) || 1,
    )
    changed += Number(result.changes || 0)
  }
  return changed
}
