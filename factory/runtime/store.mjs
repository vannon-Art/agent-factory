// Persistenz der Runtime in einer SQLite-Datei (oder :memory: fuer Tests).
// Ein Schreiber, klare Spalten, JSON nur fuer Ergebnis und Deliverable.
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { RuntimeError } from './errors.mjs'
import { applyStoreSchema } from './store-schema.mjs'
import { createThreadStore } from './thread-store.mjs'
import { createEvolutionStore } from './evolution-store.mjs'
import { createEvolutionDelete } from './evolution-delete.mjs'

const isInt = (value) => typeof value === 'number' && Number.isInteger(value)
const isText = (value) => typeof value === 'string' && value.trim().length > 0

function parseJson(text) {
  if (text === null || text === undefined) return null
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    throw new RuntimeError('store_corrupt', `Store enthaelt kein gueltiges JSON: ${error?.message || 'Fehler'}`)
  }
  return parsed
}

function toJob(row) {
  if (!row) return null
  return {
    id: row.id,
    state: row.state,
    role: row.role,
    goal: row.goal,
    missionId: row.mission_id ?? null,
    stage: row.stage ?? null,
    exit: row.exit === null || row.exit === undefined ? null : Number(row.exit),
    result: parseJson(row.result),
    deliverable: parseJson(row.deliverable),
    replacesJobId: row.replaces_job_id ?? null,
    generation: Number(row.generation),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  }
}

function toMission(row) {
  if (!row) return null
  return {
    id: row.id,
    goal: row.goal,
    stageIndex: Number(row.stage_index),
    state: row.state,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  }
}

function toProgress(row) {
  return { role: row.role, skillId: row.skill_id, xp: Number(row.xp), level: Number(row.level) }
}

export function createStore({ file = ':memory:', now = Date.now } = {}) {
  if (typeof file !== 'string' || !file.trim()) throw new RuntimeError('store_invalid', 'Store-Datei fehlt')
  if (file !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true })
  const db = new DatabaseSync(file)
  try {
    applyStoreSchema(db)
  } catch (error) {
    // Windows sperrt die Datei, solange das Handle offen ist; erst schliessen, dann werfen.
    try { db.close() } catch { /* urspruenglicher Fehler bleibt sichtbar */ }
    throw error
  }
  const clock = (value) => (isInt(value) ? value : now())
  const threads = createThreadStore({ db, clock })
  const evolution = createEvolutionStore({ db, clock })
  const evolutionDelete = createEvolutionDelete({ db })
  const sql = {
    getJob: db.prepare('SELECT * FROM jobs WHERE id = ?'),
    insertJob: db.prepare(`INSERT INTO jobs (id, state, role, goal, mission_id, stage, exit, result, deliverable,
      replaces_job_id, generation, created_at, updated_at) VALUES (?, 'queued', ?, ?, ?, ?, NULL, NULL, NULL, ?, ?, ?, ?)`),
    nextQueued: db.prepare("SELECT id FROM jobs WHERE state = 'queued' ORDER BY created_at ASC, rowid ASC LIMIT 1"),
    claimJob: db.prepare("UPDATE jobs SET state = 'running', updated_at = ? WHERE id = ? AND state = 'queued'"),
    finishJob: db.prepare('UPDATE jobs SET state = ?, exit = ?, result = ?, deliverable = ?, updated_at = ? WHERE id = ?'),
    updateJobGoal: db.prepare('UPDATE jobs SET goal = ?, updated_at = ? WHERE id = ?'),
    updateDeliverable: db.prepare('UPDATE jobs SET deliverable = ?, updated_at = ? WHERE id = ?'),
    listJobs: db.prepare('SELECT * FROM jobs ORDER BY created_at ASC, rowid ASC'),
    getMission: db.prepare('SELECT * FROM missions WHERE id = ?'),
    listMissions: db.prepare('SELECT * FROM missions ORDER BY created_at ASC, rowid ASC'),
    insertMission: db.prepare("INSERT INTO missions (id, goal, stage_index, state, created_at, updated_at) VALUES (?, ?, 0, 'active', ?, ?)"),
    updateMission: db.prepare('UPDATE missions SET stage_index = ?, state = ?, updated_at = ? WHERE id = ?'),
    upsertProgress: db.prepare(`INSERT INTO skill_progress (role, skill_id, xp, level, updated_at)
      VALUES (?, ?, ?, ?, ?) ON CONFLICT(role, skill_id) DO UPDATE SET
      xp = excluded.xp, level = excluded.level, updated_at = excluded.updated_at`),
    progressByRole: db.prepare('SELECT * FROM skill_progress WHERE role = ? ORDER BY skill_id ASC'),
    progressAll: db.prepare('SELECT * FROM skill_progress ORDER BY role ASC, skill_id ASC'),
  }

  function getJob(id) {
    return toJob(sql.getJob.get(String(id)))
  }

  function createJob({ id, role, goal, missionId = null, stage = null, replacesJobId = null, generation = 1, now: at } = {}) {
    if (!isText(role)) throw new RuntimeError('bad_request', 'Job braucht eine Rolle')
    if (!isText(goal)) throw new RuntimeError('bad_request', 'Job braucht ein Ziel')
    if (!isInt(generation) || generation < 1) throw new RuntimeError('bad_request', 'generation muss >= 1 sein')
    const ts = clock(at)
    const jobId = isText(id) ? id.trim() : `job-${ts.toString(36)}-${randomUUID().slice(0, 8)}`
    if (getJob(jobId)) throw new RuntimeError('job_exists', `Job existiert bereits: ${jobId}`)
    sql.insertJob.run(jobId, role, goal, missionId, stage, replacesJobId, generation, ts, ts)
    return getJob(jobId)
  }

  function claimNextJob({ now: at } = {}) {
    const next = sql.nextQueued.get()
    if (!next) return null
    const changed = sql.claimJob.run(clock(at), next.id)
    if (!changed || Number(changed.changes) === 0) return null
    return getJob(next.id)
  }

  function claimJob(id) {
    if (!isText(id)) throw new RuntimeError('bad_request', 'Job-ID fehlt')
    if (!getJob(id)) throw new RuntimeError('job_missing', `Job fehlt: ${id}`)
    const changed = sql.claimJob.run(clock(), String(id))
    return changed && Number(changed.changes) > 0 ? getJob(id) : null
  }

  function finishJob(id, { state, exit = null, result = null, deliverable = null, now: at } = {}) {
    if (!isText(state)) throw new RuntimeError('bad_request', 'finishJob braucht einen Zustand')
    if (!getJob(id)) throw new RuntimeError('job_missing', `Job fehlt: ${id}`)
    if (exit !== null && exit !== undefined && !isInt(exit)) throw new RuntimeError('bad_request', 'exit muss eine ganze Zahl sein')
    const resultText = result === null || result === undefined ? null : JSON.stringify(result)
    const deliverableText = deliverable === null || deliverable === undefined ? null : JSON.stringify(deliverable)
    sql.finishJob.run(state, exit ?? null, resultText, deliverableText, clock(at), String(id))
    return getJob(id)
  }

  // Erweitert das Ziel eines wartenden Jobs (z. B. Planungskette vor dem Vertrag).
  function updateJobGoal(id, goal, { now: at } = {}) {
    if (!isText(goal)) throw new RuntimeError('bad_request', 'Job braucht ein Ziel')
    if (!getJob(id)) throw new RuntimeError('job_missing', `Job fehlt: ${id}`)
    sql.updateJobGoal.run(goal, clock(at), String(id))
    return getJob(id)
  }

  // Persistiert das Anwenden im Deliverable-JSON; kein Schemawechsel noetig.
  function markDeliverableApplied(jobId, { target, appliedAt, now: at } = {}) {
    const job = getJob(jobId)
    if (!job) throw new RuntimeError('job_missing', `Job fehlt: ${jobId}`)
    if (!job.deliverable) throw new RuntimeError('deliverable_missing', `Job ohne Deliverable: ${jobId}`)
    if (job.deliverable.applied) {
      throw new RuntimeError('already_applied', `Deliverable bereits angewendet: ${job.deliverable.id ?? jobId}`)
    }
    if (!isText(target) || !isText(appliedAt)) {
      throw new RuntimeError('bad_request', 'target und appliedAt muessen nicht-leere Texte sein')
    }
    const updated = { ...job.deliverable, applied: true, appliedAt: appliedAt.trim(), appliedTo: target.trim() }
    sql.updateDeliverable.run(JSON.stringify(updated), clock(at), job.id)
    return updated
  }

  function listJobs() {
    return sql.listJobs.all().map(toJob)
  }

  function getMission(id) {
    return toMission(sql.getMission.get(String(id)))
  }

  function listMissions() {
    return sql.listMissions.all().map(toMission)
  }

  function createMission({ id, goal, now: at } = {}) {
    if (!isText(id) || !isText(goal)) throw new RuntimeError('bad_request', 'Mission braucht id und goal')
    if (getMission(id)) throw new RuntimeError('mission_exists', `Mission existiert bereits: ${id}`)
    const ts = clock(at)
    sql.insertMission.run(id, goal, ts, ts)
    return getMission(id)
  }

  function updateMission(id, patch = {}) {
    const current = getMission(id)
    if (!current) throw new RuntimeError('mission_missing', `Mission fehlt: ${id}`)
    const stageIndex = patch.stageIndex ?? current.stageIndex
    const state = patch.state ?? current.state
    if (!isInt(stageIndex) || stageIndex < 0) throw new RuntimeError('bad_request', 'stageIndex muss >= 0 sein')
    if (!isText(state)) throw new RuntimeError('bad_request', 'Mission braucht einen Zustand')
    sql.updateMission.run(stageIndex, state, clock(patch.now), String(id))
    return getMission(id)
  }

  function setSkillProgress(role, skillId, { xp, level, now: at } = {}) {
    if (!isText(role) || !isText(skillId)) throw new RuntimeError('bad_request', 'Fortschritt braucht Rolle und Skill-ID')
    if (!isInt(xp) || xp < 0) throw new RuntimeError('bad_request', 'xp muss >= 0 sein')
    if (!isInt(level) || level < 1) throw new RuntimeError('bad_request', 'level muss >= 1 sein')
    sql.upsertProgress.run(role, skillId, xp, level, clock(at))
    return { role, skillId, xp, level }
  }

  function listSkillProgress(role) {
    const rows = role ? sql.progressByRole.all(String(role)) : sql.progressAll.all()
    return rows.map(toProgress)
  }

  return {
    createJob, claimNextJob, claimJob, finishJob, updateJobGoal, getJob, listJobs, markDeliverableApplied,
    createMission, getMission, listMissions, updateMission,
    setSkillProgress, listSkillProgress,
    ...threads,
    ...evolution,
    ...evolutionDelete,
    close: () => db.close(),
  }
}
