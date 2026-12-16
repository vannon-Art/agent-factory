// Skill-Schritt-Runner auf Job-Basis: Ein Skill mit Schritten wird bei
// der Aktivierung in abhaengige Folge-Jobs uebersetzt — kein zweiter
// Ausfuehrungsmotor. Schritt 1 (und parallele Schritte ohne
// Abhaengigkeit) starten sofort als queued Jobs, abhaengige Schritte
// warten und werden beim Abschluss ihres Vorgaengers freigegeben
// (`advanceSkillSteps` im Finish-Pfad). Fehlgeschlagene Schritte
// laufen ueber die bestehende Continuation weiter (neuer Job unter
// demselben Auftrag, `replaces_job_id`-Kette) — die Kette wird bei
// der Freigabe ueber die Ersatz-Jobs zurueckverfolgt, sodass nie die
// ganze Skill-Ausfuehrung wiederholt wird.
import { all, get, run, tx } from '../db.mjs'
import { nowIso, newId } from '../store.mjs'
import { cleanPlainText } from './shared.mjs'
import { sanitizeSkillDirective } from './sanitize.mjs'

const TERMINAL = new Set(['complete', 'done', 'failed', 'cancelled', 'blocked'])

// Schritt-Spezifikation aus dem Outjob-Modell saeubern: hoechstens
// fuenf Schritte, eindeutige Keys, Abhaengigkeit nur auf fruehere
// Schritte. `dependsOn: null` im Modell heisst parallel (keine
// Warte-Abhaengigkeit); fehlt das Feld, haengt der Schritt am
// vorherigen (sequentielle Grundform).
export function sanitizeSkillSteps(raw) {
  if (!Array.isArray(raw)) return []
  const seen = new Set()
  const out = []
  for (const item of raw.slice(0, 5)) {
    if (!item || typeof item !== 'object') continue
    const key = cleanPlainText(String(item.key || item.title || ''), 40)
      .toLowerCase().replace(/[^a-z0-9äöüß-]+/g, '-').replace(/^-+|-+$/g, '')
    if (!key || seen.has(key)) continue
    seen.add(key)
    const title = cleanPlainText(String(item.title || key), 80) || key
    const directive = sanitizeSkillDirective(String(item.directive || ''), {})
    let dependsOn = ''
    if ('dependsOn' in item && item.dependsOn !== null && item.dependsOn !== undefined) {
      const want = cleanPlainText(String(item.dependsOn), 40).toLowerCase()
      if (want && want !== key && seen.has(want)) dependsOn = want
    }
    if (!('dependsOn' in item) && out.length) dependsOn = out[out.length - 1].key
    out.push({ key, title, directive, dependsOn })
  }
  return out
}

export function persistSkillSteps(skillId, agentId, rawSteps) {
  const steps = sanitizeSkillSteps(rawSteps)
  if (!skillId || !steps.length) return steps
  const at = nowIso()
  tx(() => {
    run('DELETE FROM skill_steps WHERE skill_id = ?', skillId)
    steps.forEach((step, index) => {
      run(
        `INSERT INTO skill_steps (id, skill_id, agent_id, step_index, step_key, title, directive, depends_on_key, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        newId('step'), skillId, agentId, index, step.key, step.title, step.directive,
        step.dependsOn || null, at, at,
      )
    })
  })
  return steps
}

export function stepsForSkill(skillId) {
  if (!skillId) return []
  return all('SELECT * FROM skill_steps WHERE skill_id = ? ORDER BY step_index ASC', skillId)
    .map((row) => ({
      id: row.id, key: row.step_key, title: row.title, directive: row.directive || '',
      dependsOn: row.depends_on_key || '',
    }))
}

// Plant die Schritt-Jobs zu einem Quell-Job. Idempotent je
// (Quell-Job, Schritt): ein zweiter Aufruf erzeugt keine Duplikate.
export function planSkillStepJobs(sourceJob, agentId, activations = []) {
  const sourceId = sourceJob?.id
  if (!sourceId || !agentId || !Array.isArray(activations)) return []
  const role = String(sourceJob.role || '')
  const created = []
  tx(() => {
    for (const activation of activations) {
      const skillId = activation?.skillId || activation?.skill_id
      if (!skillId) continue
      const steps = stepsForSkill(skillId)
      if (!steps.length) continue
      const jobByKey = new Map()
      for (const step of steps) {
        const existing = get(
          'SELECT * FROM skill_step_runs WHERE source_job_id = ? AND step_id = ?',
          sourceId, step.id,
        )
        if (existing) {
          jobByKey.set(step.key, existing.job_id)
          continue
        }
        const depJobId = step.dependsOn ? jobByKey.get(step.dependsOn) : null
        const waiting = Boolean(step.dependsOn && depJobId)
        const runId = newId('srun')
        const jobId = newId('job')
        const at = nowIso()
        run(
          `INSERT INTO jobs (id, role, task, context, agent_id, parent_id, state, status, job_kind, session_id, workspace, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'work', ?, ?, ?)`,
          jobId, role,
          `Skill-Schritt „${step.title}“ (${activation.skillName || 'Skill'}): ${step.directive || step.title}`,
          JSON.stringify({ skillStep: { runId, stepId: step.id, skillId, sourceJobId: sourceId } }),
          agentId, sourceId, waiting ? 'waiting' : 'queued', waiting ? 'waiting' : 'queued',
          sourceJob.sessionId || sourceJob.session_id || null,
          sourceJob.workspace || null, at,
        )
        run(
          `INSERT INTO skill_step_runs (id, step_id, skill_id, agent_id, source_job_id, job_id, state, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          runId, step.id, skillId, agentId, sourceId, jobId, waiting ? 'waiting' : 'queued', at,
        )
        jobByKey.set(step.key, jobId)
        created.push(jobId)
      }
    }
  })
  return created
}

function findRunForJob(finishedJobId) {
  let runRow = get('SELECT * FROM skill_step_runs WHERE job_id = ?', finishedJobId)
  let cursor = finishedJobId
  for (let hop = 0; hop < 4 && !runRow && cursor; hop += 1) {
    const next = get('SELECT replaces_job_id FROM jobs WHERE id = ?', cursor)?.replaces_job_id
    if (!next) break
    cursor = next
    runRow = get('SELECT * FROM skill_step_runs WHERE job_id = ?', cursor)
  }
  return runRow || null
}

// Nach dem Abschluss eines Schritt-Jobs: Lauf auf den echten Zustand
// ziehen und abhaengige Schritte desselben Quell-Jobs freigeben.
// Fehlgeschlagene Schritte geben nichts frei — ihre Abhaengigen
// bleiben sichtbar wartend, bis die Continuation den Schritt
// erfolgreich wiederholt.
export function advanceSkillSteps(finishedJobId) {
  if (!finishedJobId) return 0
  const runRow = findRunForJob(finishedJobId)
  if (!runRow) return 0
  const jobRow = get('SELECT state FROM jobs WHERE id = ?', finishedJobId)
  const state = String(jobRow?.state || runRow.state || '')
  let advanced = 0
  tx(() => {
    if (TERMINAL.has(state)) {
      run(
        'UPDATE skill_step_runs SET state = ?, finished_at = COALESCE(finished_at, ?) WHERE id = ?',
        state, nowIso(), runRow.id,
      )
    }
    if (state !== 'complete' && state !== 'done') return
    const step = get('SELECT * FROM skill_steps WHERE id = ?', runRow.step_id)
    if (!step) return
    const dependents = all(
      'SELECT * FROM skill_steps WHERE skill_id = ? AND depends_on_key = ?',
      runRow.skill_id, step.step_key,
    )
    for (const dep of dependents) {
      const depRun = get(
        'SELECT * FROM skill_step_runs WHERE source_job_id = ? AND step_id = ?',
        runRow.source_job_id, dep.id,
      )
      if (!depRun || depRun.state !== 'waiting') continue
      const res = run(
        "UPDATE jobs SET state = 'queued', status = 'queued' WHERE id = ? AND state = 'waiting'",
        depRun.job_id,
      )
      if (res.changes) {
        run("UPDATE skill_step_runs SET state = 'queued' WHERE id = ?", depRun.id)
        advanced += 1
      }
    }
  })
  return advanced
}

// Sicht je Agent: Schritte mit dem Zustand ihres juengsten Laufs
// (Job-Zustand vor Run-Zustand). Ohne Lauf: 'offen'.
export function skillStepsView(agentId) {
  const bySkill = new Map()
  if (!agentId) return bySkill
  const rows = all(
    `SELECT s.skill_id, s.step_key, s.title, s.depends_on_key, r.state AS run_state, j.state AS job_state
     FROM skill_steps s
     JOIN agent_skills sk ON sk.id = s.skill_id
     LEFT JOIN skill_step_runs r ON r.step_id = s.id AND r.agent_id = ?
     LEFT JOIN jobs j ON j.id = r.job_id
     WHERE sk.agent_id = ?
     ORDER BY s.step_index ASC, r.created_at DESC, r.rowid DESC`,
    agentId, agentId,
  )
  const seen = new Set()
  for (const row of rows) {
    const dedupe = `${row.skill_id}:${row.step_key}`
    if (seen.has(dedupe)) continue
    seen.add(dedupe)
    if (!bySkill.has(row.skill_id)) bySkill.set(row.skill_id, [])
    bySkill.get(row.skill_id).push({
      key: row.step_key,
      title: row.title,
      dependsOn: row.depends_on_key || '',
      state: String(row.job_state || row.run_state || 'offen'),
    })
  }
  return bySkill
}
