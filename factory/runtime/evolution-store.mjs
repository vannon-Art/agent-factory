// Persistenz der Evolution-Routine: getrennte Prompt- und Skill-Bausteine,
// Routine-Laeufe, Notizen, dynamische Intents und Runtime-Settings. Eigene
// Datei, damit store.mjs unter dem LOC-Cap bleibt und die Tabellen getrennt sind.
import { randomUUID } from 'node:crypto'
import { RuntimeError } from './errors.mjs'

const isInt = (value) => typeof value === 'number' && Number.isInteger(value)
const isText = (value) => typeof value === 'string' && value.trim().length > 0
const KEBAB = /^[a-z0-9][a-z0-9-]*$/
const BLOCK_STATUSES = new Set(['active', 'retired'])
const RUN_STATUSES = new Set(['queued', 'running', 'complete', 'failed'])

const bad = (message) => { throw new RuntimeError('bad_request', message) }

function text(value, field) {
  if (!isText(value)) bad(`${field} fehlt oder ist leer`)
  return value.trim()
}

function optionalText(value, field) {
  if (value === null || value === undefined) return null
  if (!isText(value)) bad(`${field} muss Text oder null sein`)
  return value.trim()
}

function optionalString(value, field) {
  if (value === null || value === undefined) return ''
  if (typeof value !== 'string') bad(`${field} muss Text sein`)
  return value.trim()
}

function checkWeight(value, fallback = 1) {
  const weight = value === undefined ? fallback : value
  if (!isInt(weight) || weight < 1 || weight > 100) bad('weight muss eine ganze Zahl von 1 bis 100 sein')
  return weight
}

function checkStatus(value, allowed, fallback) {
  const status = value === undefined ? fallback : value
  if (!allowed.has(status)) bad(`Status ungueltig: ${JSON.stringify(status)}`)
  return status
}

function normalizeList(value, field) {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value)) bad(`${field} muss ein Array sein`)
  const seen = new Set()
  const out = []
  for (const entry of value) {
    if (typeof entry !== 'string') bad(`${field} enthaelt einen Nicht-Text`)
    const clean = entry.trim().toLowerCase()
    if (!clean || seen.has(clean)) continue
    seen.add(clean)
    out.push(clean)
  }
  return out
}

function parseJson(value) {
  if (value === null || value === undefined) return null
  try {
    return JSON.parse(value)
  } catch (error) {
    throw new RuntimeError('store_corrupt', `Evolution-Daten sind kein gueltiges JSON: ${error?.message || 'Fehler'}`)
  }
}

function jsonField(value, field) {
  if (value === null) return null
  if (typeof value !== 'object') bad(`${field} muss Objekt, Array oder null sein`)
  return value
}

const toPromptBlock = (row) => (row ? {
  id: row.id, role: row.role, part: row.part, title: row.title, body: row.body,
  weight: Number(row.weight), status: row.status, source: row.source, evidence: row.evidence ?? null,
  createdAt: Number(row.created_at), updatedAt: Number(row.updated_at),
} : null)

const toSkillBlock = (row) => (row ? {
  id: row.id, skillId: row.skill_id, title: row.title, body: row.body,
  roles: row.roles ? row.roles.split(',').filter(Boolean) : [],
  stages: row.stages ? row.stages.split(',').filter(Boolean) : [],
  weight: Number(row.weight), status: row.status, source: row.source, evidence: row.evidence ?? null,
  createdAt: Number(row.created_at), updatedAt: Number(row.updated_at),
} : null)

const toRoutineRun = (row) => (row ? {
  id: row.id, status: row.status, triggerJobId: row.trigger_job_id ?? null,
  phase1: parseJson(row.phase1), phase2: parseJson(row.phase2), task: row.task ?? null,
  providerId: row.provider_id ?? null, model: row.model ?? null, error: row.error ?? null,
  createdAt: Number(row.created_at), updatedAt: Number(row.updated_at),
} : null)

const toNote = (row) => (row ? {
  id: row.id, runId: row.run_id ?? null, kind: row.kind, content: row.content, createdAt: Number(row.created_at),
} : null)

const toIntent = (row) => (row ? {
  id: row.id, title: row.title, role: row.role, stage: row.stage, skillId: row.skill_id, part: row.part,
  weight: Number(row.weight), rationale: row.rationale, sourceRunId: row.source_run_id ?? null,
  status: row.status, createdAt: Number(row.created_at), updatedAt: Number(row.updated_at),
} : null)

export function createEvolutionStore({ db, clock }) {
  const sql = {
    getPrompt: db.prepare('SELECT * FROM prompt_blocks WHERE id = ?'),
    insertPrompt: db.prepare(`INSERT INTO prompt_blocks
      (id, role, part, title, body, weight, status, source, evidence, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    promptsByStatus: db.prepare('SELECT * FROM prompt_blocks WHERE status = ? ORDER BY weight DESC, created_at ASC, id ASC'),
    promptsByRole: db.prepare('SELECT * FROM prompt_blocks WHERE status = ? AND role = ? ORDER BY weight DESC, created_at ASC, id ASC'),
    getSkill: db.prepare('SELECT * FROM skill_blocks WHERE id = ?'),
    insertSkill: db.prepare(`INSERT INTO skill_blocks
      (id, skill_id, title, body, roles, stages, weight, status, source, evidence, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    skillsByStatus: db.prepare('SELECT * FROM skill_blocks WHERE status = ? ORDER BY weight DESC, created_at ASC, id ASC'),
    skillsBySkill: db.prepare('SELECT * FROM skill_blocks WHERE status = ? AND skill_id = ? ORDER BY weight DESC, created_at ASC, id ASC'),
    getRun: db.prepare('SELECT * FROM routine_runs WHERE id = ?'),
    insertRun: db.prepare(`INSERT INTO routine_runs
      (id, status, trigger_job_id, phase1, phase2, task, provider_id, model, error, created_at, updated_at)
      VALUES (?, 'queued', ?, NULL, NULL, NULL, ?, ?, NULL, ?, ?)`),
    updateRun: db.prepare(`UPDATE routine_runs SET status = ?, phase1 = ?, phase2 = ?, task = ?,
      provider_id = ?, model = ?, error = ?, updated_at = ? WHERE id = ?`),
    listRuns: db.prepare('SELECT * FROM routine_runs ORDER BY created_at DESC, rowid DESC LIMIT ?'),
    getNote: db.prepare('SELECT * FROM routine_notes WHERE id = ?'),
    insertNote: db.prepare('INSERT INTO routine_notes (id, run_id, kind, content, created_at) VALUES (?, ?, ?, ?, ?)'),
    notesAll: db.prepare('SELECT * FROM routine_notes ORDER BY created_at DESC, rowid DESC LIMIT ?'),
    notesByRun: db.prepare('SELECT * FROM routine_notes WHERE run_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?'),
    getIntent: db.prepare('SELECT * FROM routine_intents WHERE id = ?'),
    insertIntent: db.prepare(`INSERT INTO routine_intents
      (id, title, role, stage, skill_id, part, weight, rationale, source_run_id, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    updateIntent: db.prepare(`UPDATE routine_intents SET title = ?, role = ?, stage = ?, skill_id = ?, part = ?,
      weight = ?, rationale = ?, source_run_id = ?, status = ?, updated_at = ? WHERE id = ?`),
    intentsByStatus: db.prepare('SELECT * FROM routine_intents WHERE status = ? ORDER BY weight DESC, id ASC'),
    getSettingRow: db.prepare('SELECT * FROM runtime_settings WHERE key = ?'),
    upsertSetting: db.prepare(`INSERT INTO runtime_settings (key, value, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`),
    allSettings: db.prepare('SELECT key, value FROM runtime_settings ORDER BY key ASC'),
  }

  const makeId = (prefix, ts) => `${prefix}-${ts.toString(36)}-${randomUUID().slice(0, 6)}`

  function createPromptBlock({ role, part, title, body, weight = 1, status = 'active', source = 'routine', evidence = null, id, now: at } = {}) {
    const cleanRole = text(role, 'role')
    const cleanPart = text(part, 'part')
    if (!KEBAB.test(cleanPart)) bad(`part ungueltig: ${part}`)
    const cleanTitle = text(title, 'title')
    const cleanBody = text(body, 'body')
    const w = checkWeight(weight)
    const st = checkStatus(status, BLOCK_STATUSES, 'active')
    const src = text(source, 'source')
    if (evidence !== null && evidence !== undefined && typeof evidence !== 'string') bad('evidence muss Text oder null sein')
    const ts = clock(at)
    const blockId = isText(id) ? id.trim() : makeId('pb', ts)
    if (sql.getPrompt.get(blockId)) throw new RuntimeError('block_exists', `Prompt-Block existiert bereits: ${blockId}`)
    sql.insertPrompt.run(blockId, cleanRole, cleanPart, cleanTitle, cleanBody, w, st, src, evidence ?? null, ts, ts)
    return toPromptBlock(sql.getPrompt.get(blockId))
  }
  function listPromptBlocks({ role, status = 'active' } = {}) {
    const st = checkStatus(status, BLOCK_STATUSES, 'active')
    if (role === undefined || role === null) return sql.promptsByStatus.all(st).map(toPromptBlock)
    return sql.promptsByRole.all(st, text(role, 'role')).map(toPromptBlock)
  }
  function createSkillBlock({ skillId, title, body, roles = [], stages = [], weight = 1, status = 'active', source = 'routine', evidence = null, id, now: at } = {}) {
    const cleanSkillId = text(skillId, 'skillId')
    if (!KEBAB.test(cleanSkillId)) bad(`skillId ungueltig: ${skillId}`)
    const cleanTitle = text(title, 'title')
    const cleanBody = text(body, 'body')
    const cleanRoles = normalizeList(roles, 'roles')
    const cleanStages = normalizeList(stages, 'stages')
    const w = checkWeight(weight)
    const st = checkStatus(status, BLOCK_STATUSES, 'active')
    const src = text(source, 'source')
    if (evidence !== null && evidence !== undefined && typeof evidence !== 'string') bad('evidence muss Text oder null sein')
    const ts = clock(at)
    const blockId = isText(id) ? id.trim() : makeId('sb', ts)
    if (sql.getSkill.get(blockId)) throw new RuntimeError('block_exists', `Skill-Block existiert bereits: ${blockId}`)
    sql.insertSkill.run(blockId, cleanSkillId, cleanTitle, cleanBody, cleanRoles.join(','), cleanStages.join(','), w, st, src, evidence ?? null, ts, ts)
    return toSkillBlock(sql.getSkill.get(blockId))
  }
  function listSkillBlocks({ skillId, status = 'active' } = {}) {
    const st = checkStatus(status, BLOCK_STATUSES, 'active')
    if (skillId === undefined || skillId === null) return sql.skillsByStatus.all(st).map(toSkillBlock)
    return sql.skillsBySkill.all(st, text(skillId, 'skillId')).map(toSkillBlock)
  }
  function createRoutineRun({ triggerJobId, providerId = null, model = null, id, now: at } = {}) {
    const trigger = text(triggerJobId, 'triggerJobId')
    const provider = optionalText(providerId, 'providerId')
    const cleanModel = optionalText(model, 'model')
    const ts = clock(at)
    const runId = isText(id) ? id.trim() : makeId('run', ts)
    if (sql.getRun.get(runId)) throw new RuntimeError('routine_run_exists', `Routine-Lauf existiert bereits: ${runId}`)
    sql.insertRun.run(runId, trigger, provider, cleanModel, ts, ts)
    return toRoutineRun(sql.getRun.get(runId))
  }
  function getRoutineRun(id) {
    if (!isText(id)) return null
    return toRoutineRun(sql.getRun.get(String(id).trim()))
  }
  function updateRoutineRun(id, patch = {}) {
    const runId = text(id, 'id')
    const current = getRoutineRun(runId)
    if (!current) throw new RuntimeError('routine_run_missing', `Routine-Lauf fehlt: ${runId}`)
    const status = patch.status === undefined ? current.status : checkStatus(patch.status, RUN_STATUSES, current.status)
    const phase1 = patch.phase1 === undefined ? current.phase1 : jsonField(patch.phase1, 'phase1')
    const phase2 = patch.phase2 === undefined ? current.phase2 : jsonField(patch.phase2, 'phase2')
    const task = patch.task === undefined ? current.task : (patch.task === null ? null : text(patch.task, 'task'))
    const providerId = patch.providerId === undefined ? current.providerId : optionalText(patch.providerId, 'providerId')
    const model = patch.model === undefined ? current.model : optionalText(patch.model, 'model')
    const error = patch.error === undefined ? current.error : optionalText(patch.error, 'error')
    const ts = clock(patch.now)
    sql.updateRun.run(
      status,
      phase1 === null ? null : JSON.stringify(phase1),
      phase2 === null ? null : JSON.stringify(phase2),
      task, providerId, model, error, ts, runId,
    )
    return getRoutineRun(runId)
  }
  function listRoutineRuns({ limit = 50 } = {}) {
    if (!isInt(limit) || limit < 1 || limit > 500) bad('limit muss eine ganze Zahl von 1 bis 500 sein')
    return sql.listRuns.all(limit).map(toRoutineRun)
  }
  function addRoutineNote({ runId = null, kind, content, id, now: at } = {}) {
    const cleanKind = text(kind, 'kind')
    const cleanContent = text(content, 'content')
    const cleanRun = optionalText(runId, 'runId')
    const ts = clock(at)
    const noteId = isText(id) ? id.trim() : makeId('note', ts)
    if (sql.getNote.get(noteId)) throw new RuntimeError('note_exists', `Notiz existiert bereits: ${noteId}`)
    sql.insertNote.run(noteId, cleanRun, cleanKind, cleanContent, ts)
    return toNote(sql.getNote.get(noteId))
  }
  function listRoutineNotes({ runId, limit = 100 } = {}) {
    if (!isInt(limit) || limit < 1 || limit > 500) bad('limit muss eine ganze Zahl von 1 bis 500 sein')
    const rows = runId === undefined || runId === null
      ? sql.notesAll.all(limit)
      : sql.notesByRun.all(text(runId, 'runId'), limit)
    return rows.map(toNote).reverse()
  }
  function upsertIntent({
    id, title, role = '', stage = '', skillId = '', part = '', weight = 1,
    rationale = '', sourceRunId = null, status = 'active', now: at,
  } = {}) {
    const intentId = text(id, 'id')
    if (!KEBAB.test(intentId)) bad(`id ungueltig: ${id}`)
    const cleanTitle = text(title, 'title')
    const cleanRole = optionalString(role, 'role')
    const cleanStage = optionalString(stage, 'stage')
    const cleanSkill = optionalString(skillId, 'skillId')
    const cleanPart = optionalString(part, 'part')
    const w = checkWeight(weight)
    const cleanRationale = optionalString(rationale, 'rationale')
    const sourceRun = optionalText(sourceRunId, 'sourceRunId')
    const st = checkStatus(status, BLOCK_STATUSES, 'active')
    const ts = clock(at)
    const existing = sql.getIntent.get(intentId)
    if (existing) {
      sql.updateIntent.run(cleanTitle, cleanRole, cleanStage, cleanSkill, cleanPart, w, cleanRationale, sourceRun, st, ts, intentId)
    } else {
      sql.insertIntent.run(intentId, cleanTitle, cleanRole, cleanStage, cleanSkill, cleanPart, w, cleanRationale, sourceRun, st, ts, ts)
    }
    return toIntent(sql.getIntent.get(intentId))
  }
  function listIntents({ status = 'active' } = {}) {
    const st = checkStatus(status, BLOCK_STATUSES, 'active')
    return sql.intentsByStatus.all(st).map(toIntent)
  }
  function getSetting(key) {
    const cleanKey = text(key, 'key')
    const row = sql.getSettingRow.get(cleanKey)
    return row ? row.value : null
  }
  function setSetting(key, value, { now: at } = {}) {
    const cleanKey = text(key, 'key')
    if (typeof value !== 'string') bad('value muss Text sein')
    sql.upsertSetting.run(cleanKey, value, clock(at))
    return value
  }
  function getSettings() {
    const out = {}
    for (const row of sql.allSettings.all()) out[row.key] = row.value
    return out
  }

  return {
    createPromptBlock, listPromptBlocks, createSkillBlock, listSkillBlocks,
    createRoutineRun, getRoutineRun, updateRoutineRun, listRoutineRuns,
    addRoutineNote, listRoutineNotes, upsertIntent, listIntents,
    getSetting, setSetting, getSettings,
  }
}
