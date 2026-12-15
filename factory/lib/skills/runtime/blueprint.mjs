// Zentrale Skill-Ausfuehrung v2: versionierte Blueprints mit
// Abhaengigkeitsgraph, Level-Ausfuehrung (unabhaengige Schritte einer
// Ebene laufen konkurrierend), persistente Runs und Schritte,
// Inhalts-Hash-Deduplizierung und Wiederaufnahme einzelner Schritte.
// Die Executor-Registry bleibt die statische Liste in index.mjs — ein
// Schritt kann nur registrierte Skills rufen und erzeugt nie selbst
// neue Rechte; unbekannte Refs sind benannte Verstosse, keine Wuerfe.

import { createHash } from 'node:crypto'
import { all, get, run } from '../../db.mjs'
import { nowIso } from '../../store.mjs'
import { runSkill, skillIdFromRef } from './index.mjs'
import { violation } from './_shared.mjs'

export const BLUEPRINT_MAX_STEPS = 50

function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']'
  return '{' + Object.keys(value).sort().map((key) => JSON.stringify(key) + ':' + stableStringify(value[key])).join(',') + '}'
}

export function validateBlueprint(blueprint) {
  const violations = []
  if (!blueprint || typeof blueprint !== 'object' || Array.isArray(blueprint)) {
    return [violation('skill-runtime', 'blueprint_shape', 'Blueprint muss ein Objekt sein')]
  }
  const steps = Array.isArray(blueprint.steps) ? blueprint.steps : null
  if (!steps || !steps.length) {
    violations.push(violation('skill-runtime', 'blueprint_steps', 'steps fehlt oder ist leer'))
    return violations
  }
  if (steps.length > BLUEPRINT_MAX_STEPS) {
    violations.push(violation('skill-runtime', 'blueprint_budget', `steps=${steps.length} > ${BLUEPRINT_MAX_STEPS}`))
  }
  const ids = new Set()
  for (const [index, step] of steps.entries()) {
    const id = String(step?.id || '').trim()
    if (!id) violations.push(violation('skill-runtime', 'step_id_missing', `Schritt ${index + 1} ohne id`))
    else if (ids.has(id)) violations.push(violation('skill-runtime', 'step_id_duplicate', id))
    else ids.add(id)
    if (!step || typeof step !== 'object' || !String(step.skill || '').trim()) {
      violations.push(violation('skill-runtime', 'step_skill_missing', id || `Schritt ${index + 1}`))
    }
  }
  for (const step of steps) {
    for (const need of Array.isArray(step?.needs) ? step.needs : []) {
      if (!ids.has(need)) {
        violations.push(violation('skill-runtime', 'step_need_unknown', `${step.id} braucht unbekannten Schritt ${need}`))
      }
    }
  }
  if (!violations.length && !topoLevels(blueprint)) {
    violations.push(violation('skill-runtime', 'blueprint_cycle', 'Abhaengigkeitsgraph hat einen Zyklus'))
  }
  return violations
}

// Kahn-Level: Schritte einer Ebene haengen nur an frueheren Ebenen.
export function topoLevels(blueprint) {
  const steps = Array.isArray(blueprint?.steps) ? blueprint.steps : []
  const byId = new Map(steps.map((step) => [step.id, step]))
  const done = new Set()
  const levels = []
  let remaining = steps.length
  while (remaining > 0) {
    const level = steps.filter((step) => !done.has(step.id)
      && (Array.isArray(step.needs) ? step.needs : []).every((need) => done.has(need)))
    if (!level.length) return null
    for (const step of level) done.add(step.id)
    levels.push(level)
    remaining -= level.length
  }
  return levels
}

function stepOk(output) {
  return Boolean(output) && output.ok === true
    || Boolean(output) && Array.isArray(output.violations) && output.violations.length === 0 && output.status !== 'invalid_output'
}

function runView(row) {
  if (!row) return null
  const steps = all(
    'SELECT * FROM skill_run_steps WHERE run_id = ? ORDER BY step_index ASC',
    row.id,
  ).map((step) => ({
    stepId: step.step_id,
    skillId: step.skill_id,
    status: step.status,
    output: safeJson(step.output_json),
    violations: safeJson(step.violations_json) || [],
    startedAt: step.started_at || null,
    finishedAt: step.finished_at || null,
  }))
  return {
    runId: row.id,
    blueprintId: row.blueprint_id,
    version: row.blueprint_version,
    status: row.status,
    result: safeJson(row.result_json),
    steps,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function safeJson(text) {
  try { return text ? JSON.parse(text) : null } catch { return null }
}

export function getSkillRun(runId) {
  return runView(get('SELECT * FROM skill_runs WHERE id = ?', String(runId || '')))
}

export function listSkillRuns(limit = 20) {
  const chosen = Math.max(1, Math.min(100, Number(limit) || 20))
  return all('SELECT * FROM skill_runs ORDER BY created_at DESC, id DESC LIMIT ?', chosen)
    .map((row) => ({
      runId: row.id,
      blueprintId: row.blueprint_id,
      version: row.blueprint_version,
      status: row.status,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }))
}

async function executeLevels({ runId, blueprint, input, budget, prior }) {
  const levels = topoLevels(blueprint)
  const results = new Map()
  const violations = []
  const startedAll = nowIso()
  for (const level of levels) {
    const settled = await Promise.all(level.map(async (step) => {
      const index = blueprint.steps.indexOf(step)
      const priorRow = prior?.get(step.id)
      if (priorRow && priorRow.status === 'ok') {
        return { step, status: 'ok', output: safeJson(priorRow.output_json), violations: safeJson(priorRow.violations_json) || [], reused: true }
      }
      const needs = Array.isArray(step.needs) ? step.needs : []
      if (needs.some((need) => results.get(need)?.status !== 'ok')) {
        return { step, status: 'skipped', output: { status: 'skipped' }, violations: [violation(step.id, 'dependency_failed', needs.join(','))] }
      }
      const merged = { ...(input && typeof input === 'object' ? input : {}), ...(step.input && typeof step.input === 'object' ? step.input : {}) }
      const startedAt = nowIso()
      let output
      try {
        const timeout = new Promise((_, reject) => {
          setTimeout(() => reject(new Error('timeout')), budget.timeoutMs)
        })
        output = await Promise.race([
          Promise.resolve().then(() => runSkill(step.skill, merged)),
          timeout,
        ])
      } catch (error) {
        output = {
          status: error.message === 'timeout' ? 'timeout' : 'invalid_output',
          ok: false,
          violations: [violation(step.id, error.message === 'timeout' ? 'step_timeout' : 'step_error', error.message)],
        }
      }
      const ok = stepOk(output)
      return {
        step,
        status: ok ? 'ok' : 'failed',
        output,
        violations: Array.isArray(output?.violations) ? output.violations : [],
        startedAt,
        finishedAt: nowIso(),
        index,
      }
    }))
    for (const entry of settled) {
      results.set(entry.step.id, entry)
      violations.push(...entry.violations)
      if (entry.reused) continue
      run(
        `INSERT OR REPLACE INTO skill_run_steps
         (run_id, step_id, step_index, skill_id, status, output_json, violations_json, started_at, finished_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        runId,
        entry.step.id,
        blueprint.steps.indexOf(entry.step),
        skillIdFromRef(entry.step.skill),
        entry.status,
        JSON.stringify(entry.output || {}),
        JSON.stringify(entry.violations || []),
        entry.startedAt || null,
        entry.finishedAt || nowIso(),
      )
    }
  }
  const ok = [...results.values()].every((entry) => entry.status === 'ok')
  const finishedAt = nowIso()
  const result = {
    ok,
    status: ok ? 'complete' : 'failed',
    violations,
    finishedAt,
    durationMs: Math.max(0, Date.parse(finishedAt) - Date.parse(startedAll)),
  }
  return { results, result }
}

function finishRun(runId, result) {
  run(
    'UPDATE skill_runs SET status = ?, result_json = ?, updated_at = ? WHERE id = ?',
    result.status,
    JSON.stringify(result),
    nowIso(),
    runId,
  )
}

export async function runSkillBlueprint(blueprint, input = {}, options = {}) {
  const violations = validateBlueprint(blueprint)
  if (violations.length) {
    return { status: 'invalid_blueprint', ok: false, runId: null, deduped: false, violations, steps: [] }
  }
  const budget = {
    maxSteps: Math.max(1, Number(options.budget?.maxSteps ?? BLUEPRINT_MAX_STEPS) || BLUEPRINT_MAX_STEPS),
    timeoutMs: Math.max(1, Number(options.budget?.timeoutMs ?? 30000) || 30000),
  }
  if (blueprint.steps.length > budget.maxSteps) {
    return {
      status: 'invalid_blueprint', ok: false, runId: null, deduped: false,
      violations: [violation('skill-runtime', 'blueprint_budget', `steps=${blueprint.steps.length} > budget ${budget.maxSteps}`)],
      steps: [],
    }
  }
  const payload = blueprint && typeof blueprint === 'object' ? input : {}
  const hash = createHash('sha256').update(stableStringify({ blueprint, input: payload })).digest('hex')
  const runId = String(options.runId || '').trim() || `srun-${hash.slice(0, 20)}`
  const existing = get('SELECT * FROM skill_runs WHERE id = ?', runId)
  if (existing && existing.status !== 'running') {
    return { ...runView(existing), deduped: true }
  }
  if (!existing) {
    run(
      `INSERT INTO skill_runs (id, blueprint_id, blueprint_version, status, input_json, blueprint_json, result_json, created_at, updated_at)
       VALUES (?, ?, ?, 'running', ?, ?, '{}', ?, ?)`,
      runId,
      String(blueprint.id || 'unnamed'),
      Math.max(1, Number(blueprint.version || 1) || 1),
      JSON.stringify(payload),
      JSON.stringify(blueprint),
      nowIso(),
      nowIso(),
    )
  }
  const { result } = await executeLevels({ runId, blueprint, input: payload, budget, prior: null })
  finishRun(runId, result)
  return { ...runView(get('SELECT * FROM skill_runs WHERE id = ?', runId)), deduped: false }
}

export async function resumeSkillRun(runId) {
  const row = get('SELECT * FROM skill_runs WHERE id = ?', String(runId || ''))
  if (!row) return null
  if (row.status === 'complete') return { ...runView(row), deduped: true }
  const blueprint = safeJson(row.blueprint_json)
  const input = safeJson(row.input_json) || {}
  if (!blueprint || validateBlueprint(blueprint).length) {
    return { ...runView(row), deduped: false, resumeError: 'blueprint_invalid' }
  }
  const prior = new Map(all('SELECT * FROM skill_run_steps WHERE run_id = ?', row.id).map((step) => [step.step_id, step]))
  run('UPDATE skill_runs SET status = ?, updated_at = ? WHERE id = ?', 'running', nowIso(), row.id)
  const { result } = await executeLevels({ runId: row.id, blueprint, input, budget: { maxSteps: BLUEPRINT_MAX_STEPS, timeoutMs: 30000 }, prior })
  finishRun(row.id, result)
  return { ...runView(get('SELECT * FROM skill_runs WHERE id = ?', row.id)), deduped: false, resumed: true }
}
