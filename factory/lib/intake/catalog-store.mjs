// Persistenz fuer den Fragenkatalog. Der Katalog bleibt JSON; die Tabelle
// traegt nur Adresse, Session, Status und die gestartete Mission. So kann ein
// Entwurf einen Neustart ueberleben, ohne dass die Fragen in Spalten zerlegt
// werden.
import { get, run } from '../db.mjs'
import { newId, nowIso } from '../store.mjs'
import { badRequest } from '../domain/errors.mjs'
import { matchIntent } from '../chat/intent.mjs'
import {
  addQuestion, answerQuestion, approveCatalog, editQuestion, parseCatalog,
  proposeMissingQuestions, reopenCatalog, serializeCatalog, setQuestionStatus,
  validateCatalog,
} from './question-catalog.mjs'

function missing(id) {
  return Object.assign(new Error(`Fragenkatalog unbekannt: ${id}`), { code: 'not_found', feld: 'catalogId' })
}

function saveRow(row, catalog) {
  const check = validateCatalog(catalog)
  if (!check.ok) {
    const first = check.errors[0] || { path: 'catalog', message: 'ungueltig' }
    throw Object.assign(
      new Error(`Fragenkatalog ungueltig: ${first.path} — ${first.message}`),
      { code: 'catalog_invalid', feld: first.path },
    )
  }
  const at = nowIso()
  run(
    `INSERT INTO question_catalogs(id, session_id, goal, context, workspace, catalog_json, status, mission_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       session_id = excluded.session_id,
       goal = excluded.goal,
       context = excluded.context,
       workspace = excluded.workspace,
       catalog_json = excluded.catalog_json,
       status = excluded.status,
       mission_id = COALESCE(question_catalogs.mission_id, excluded.mission_id),
       updated_at = excluded.updated_at`,
    row.id,
    row.sessionId,
    row.goal,
    row.context || '',
    row.workspace || '',
    serializeCatalog(catalog),
    catalog.status,
    row.missionId || null,
    row.createdAt || at,
    at,
  )
  return loadCatalog(row.id)
}

export function saveCatalogDraft({ catalog, sessionId, goal, context = '', workspace = '' }) {
  if (!catalog || catalog.status !== 'draft') throw badRequest('Nur ein Entwurf kann gespeichert werden')
  if (!sessionId) throw badRequest('Katalog braucht eine Session')
  const at = nowIso()
  // Die Katalog-ID kommt aus dem Aufgabentext. Zwei Sessions mit demselben
  // Auftrag duerfen sich nicht gegenseitig den Entwurf ueberschreiben.
  const existing = catalog.id
    ? get('SELECT session_id FROM question_catalogs WHERE id = ?', catalog.id)
    : null
  const owned = existing && existing.session_id !== String(sessionId)
  const next = owned ? { ...catalog, id: newId('cat') } : catalog
  return saveRow({
    id: next.id,
    sessionId: String(sessionId),
    goal: String(goal || next.normalized || '').slice(0, 12000),
    context: String(context || '').slice(0, 20000),
    workspace: String(workspace || ''),
    missionId: null,
    createdAt: at,
  }, next)
}

export function loadCatalog(id) {
  const row = get('SELECT * FROM question_catalogs WHERE id = ?', String(id || ''))
  if (!row) return null
  return {
    id: row.id,
    sessionId: row.session_id,
    goal: row.goal,
    context: row.context,
    workspace: row.workspace,
    missionId: row.mission_id || null,
    status: row.status,
    catalog: parseCatalog(row.catalog_json),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function editCatalogQuestion(id, questionId, patch) {
  const stored = loadCatalog(id)
  if (!stored) throw missing(id)
  const next = editQuestion(stored.catalog, questionId, patch)
  return saveRow(stored, next)
}

export function addCatalogQuestion(id, input) {
  const stored = loadCatalog(id)
  if (!stored) throw missing(id)
  const next = addQuestion(stored.catalog, input)
  return saveRow(stored, next)
}

export function setCatalogQuestionStatus(id, questionId, status) {
  const stored = loadCatalog(id)
  if (!stored) throw missing(id)
  const next = setQuestionStatus(stored.catalog, questionId, status)
  return saveRow(stored, next)
}

/**
 * Den Thinker fehlende Fragen vorschlagen lassen und die Antwort in den
 * Entwurf uebernehmen. `deps` traegt im Test Chat und Router; produktiv
 * laedt `proposeMissingQuestions` sie selbst.
 */
export async function proposeCatalogQuestions(id, { deps = {} } = {}) {
  const stored = loadCatalog(id)
  if (!stored) throw missing(id)
  const applied = await proposeMissingQuestions({ catalog: stored.catalog, deps })
  const saved = saveRow(stored, applied.catalog)
  return {
    stored: saved,
    added: applied.added,
    merged: applied.merged,
    rejected: applied.rejected,
    model: applied.model,
    provider: applied.provider,
  }
}

export function answerCatalogQuestion(id, questionId, optionIds) {
  const stored = loadCatalog(id)
  if (!stored) throw missing(id)
  if (stored.catalog.status !== 'draft') throw badRequest('Nur ein Entwurf darf beantwortet werden')
  const next = answerQuestion(stored.catalog, questionId, optionIds)
  return saveRow(stored, next)
}

export function approveCatalogById(id, { by = 'user', at = null } = {}) {
  const stored = loadCatalog(id)
  if (!stored) throw missing(id)
  if (stored.catalog.status === 'approved') return stored
  const unanswered = stored.catalog.questions.filter((question) =>
    question.required && question.status !== 'rejected'
    && (!Array.isArray(question.answer) || question.answer.length === 0))
  if (unanswered.length) {
    throw Object.assign(
      new Error(`Pflichtfragen unbeantwortet: ${unanswered.map((question) => question.key).join(', ')}`),
      { code: 'catalog_unanswered', feld: 'answers' },
    )
  }
  const approved = approveCatalog(stored.catalog, { by, at })
  return saveRow(stored, approved)
}

// Muster der Katalogfreigabe. Sie stehen hier, weil hier die Freigabe erteilt
// wird: "passt so" und "abnehmen" sind hier ein Ja, anderswo nicht.
// "widerruf" gibt den Katalog zurueck in den Entwurf — das Gate schliesst sofort.
export const CATALOG_CHAT_PATTERNS = Object.freeze({
  deny: /\b(nein|abgelehnt|nicht freigeben|verwerfen|stopp|abbrechen)\b/,
  defer: /\b(spaeter|nachher|warte|moment|nicht jetzt)\b/,
  revoke: /\b(widerruf\w*|zuruecknehmen|entzieh\w*|wieder oeffnen|reopen)\b/,
  approve: /\b(ja|ok|passt|abnehmen|abgenommen|freigeben|freigabe|gut so|einverstanden)\b/,
  start: /\b(mach|los|bau|beginn|starte|implementier\w*|editier\w*|pruefe\w*)\b/,
})

export function catalogIntentFromChat(text) {
  return matchIntent(text, CATALOG_CHAT_PATTERNS)
}

/**
 * Chat-Freigabe des Katalogs. Traegt nur die Absicht; die Wertung (Freigabe,
 * Ablehnung, Aufschub, Widerruf) passiert hier, weil der Katalog die Folge
 * dieser Entscheidung besitzt.
 */
export function decideCatalogFromChat(id, text, { by = 'user' } = {}) {
  const intent = catalogIntentFromChat(text)
  if (!intent.kind) return null
  const stored = loadCatalog(id)
  if (!stored) throw missing(id)
  if (intent.kind === 'defer') {
    return { kind: 'defer', stored, reply: 'Der Katalog bleibt Entwurf. Die Fragen stehen unveraendert.' }
  }
  if (intent.kind === 'deny') {
    return { kind: 'deny', stored, reply: 'Nicht freigegeben. Der Katalog bleibt Entwurf; es startet kein Lauf.' }
  }
  if (intent.kind === 'revoke') {
    if (stored.catalog.status !== 'approved') {
      return { kind: 'revoke', stored, reply: 'Der Katalog ist schon Entwurf; es gibt nichts zu widerrufen.' }
    }
    const next = reopenCatalog(stored.catalog, { by: `${by}-chat` })
    const saved = saveRow(stored, next)
    return { kind: 'revoke', stored: saved, reply: 'Freigabe widerrufen: der Katalog ist wieder Entwurf. Es startet kein Lauf.' }
  }
  // approve/start: die Wertung ist die bestehende Freigabe, keine zweite.
  try {
    const approved = approveCatalogById(id, { by: `${by}-chat` })
    return { kind: intent.kind, stored: approved, reply: 'Fragenkatalog freigegeben. Der Lauf kann starten.' }
  } catch (error) {
    if (error?.code === 'catalog_unanswered') {
      return {
        kind: intent.kind,
        stored,
        reply: `Noch nicht freigegeben: ${error.message}. Beantworte die Fragen, dann sage erneut "ja".`,
      }
    }
    throw error
  }
}

/** Der juengste Entwurf einer Session: die eine offene Frage vor dem Lauf. */
export function latestDraftCatalog(sessionId) {
  if (!sessionId) return null
  const row = get(
    "SELECT id FROM question_catalogs WHERE session_id = ? AND status = 'draft' ORDER BY created_at DESC LIMIT 1",
    String(sessionId),
  )
  return row ? loadCatalog(row.id) : null
}

export function markCatalogMission(id, missionId) {
  run(
    'UPDATE question_catalogs SET mission_id = ?, updated_at = ? WHERE id = ?',
    String(missionId), nowIso(), String(id || ''),
  )
  return loadCatalog(id)
}

// Ein Katalog startet hoechstens eine Mission. Der Claim ist atomar; zwei
// gleichzeitige Freigaben sehen entweder den Claim oder den Verlierer.
export function claimCatalogStart(id, missionId) {
  const stored = loadCatalog(id)
  if (!stored) throw missing(id)
  if (stored.catalog.status !== 'approved') throw badRequest('Katalog ist nicht freigegeben')
  const updated = run(
    'UPDATE question_catalogs SET mission_id = ?, updated_at = ? WHERE id = ? AND mission_id IS NULL',
    String(missionId), nowIso(), String(id),
  )
  return { claimed: Number(updated.changes) === 1, stored: loadCatalog(id) }
}

export function releaseCatalogClaim(id, missionId) {
  run(
    'UPDATE question_catalogs SET mission_id = NULL, updated_at = ? WHERE id = ? AND mission_id = ?',
    nowIso(), String(id), String(missionId),
  )
  return loadCatalog(id)
}

export function catalogView(stored) {
  if (!stored) return null
  // F3: Die Katalogansicht traegt nur den fachlichen Inhalt. Session,
  // Workspace und Rohkontext bleiben in der gespeicherten Zeile; sie sind
  // Scope der Ausfuehrung, kein Teil des Katalogs.
  return {
    id: stored.id,
    goal: stored.goal,
    missionId: stored.missionId,
    status: stored.catalog.status,
    catalog: stored.catalog,
    createdAt: stored.createdAt,
    updatedAt: stored.updatedAt,
  }
}
