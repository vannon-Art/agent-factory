// Notizen einer Session: schreiben, verdraengen, nachlesen. Verdraengen heisst
// archivieren, nicht loeschen — sonst waere der Drop-Marker im Digest eine
// Luege. Die Rangfolge kommt aus noteScore() (weighting.mjs), nicht aus dem
// Alter allein.
import { all, get, run, tx } from '../db.mjs'
import { config, newId, nowIso } from '../store.mjs'
import { noteScore } from '../weighting.mjs'
import { DEFAULT_BUDGET, MAX_NOTE_BYTES, statusWeight } from './model.mjs'
import { withSessionStore } from './store-resolve.mjs'

export function pruneSession(id) {
  return withSessionStore(id, () => pruneSessionInStore(id))
}

function pruneSessionInStore(id) {
  const row = get('SELECT budget_bytes FROM sessions WHERE id = ?', id)
  if (!row) return { archived: 0 }
  const budget = Number(row.budget_bytes) || DEFAULT_BUDGET
  const now = Date.now()
  const rows = all(
    `SELECT id, bytes, weight, created_at, body FROM session_notes
      WHERE session_id = ? AND archived_at IS NULL`,
    id,
  )
  let total = rows.reduce((sum, note) => sum + Number(note.bytes || 0), 0)
  // Verdraengt wird, wer den geringsten noteScore hat — nicht, wer zufaellig
  // das kleinste Gewicht traegt. Archiviert, nicht geloescht: die Notiz bleibt
  // per read_session_note nachlesbar, sonst waere der Drop-Marker eine Lüge.
  const ranked = rows.map((note) => {
    const created = Date.parse(note.created_at)
    return {
      ...note,
      score: noteScore({
        weight: note.weight,
        ageMs: Number.isFinite(created) ? now - created : 0,
        hasEvidence: / \| \S/.test(String(note.body || '')),
      }),
    }
  }).sort((a, b) => a.score - b.score || Number(a.weight) - Number(b.weight) || String(a.created_at).localeCompare(String(b.created_at)))
  let archived = 0
  for (const victim of ranked) {
    if (total <= budget) break
    run('UPDATE session_notes SET archived_at = ? WHERE id = ? AND archived_at IS NULL', nowIso(), victim.id)
    total -= Number(victim.bytes || 0)
    archived += 1
  }
  return { archived }
}

export function recordSessionNote(input = {}) {
  return withSessionStore(input?.sessionId, () => recordSessionNoteInStore(input))
}

function recordSessionNoteInStore({
  sessionId,
  jobId = null,
  role,
  contract = null,
  status = '',
  weight = null,
  source = null,
  trust = null,
  revision = null,
} = {}) {
  if (!sessionId || !get('SELECT 1 AS x FROM sessions WHERE id = ?', sessionId)) return null
  const evidence = Array.isArray(contract?.evidence)
    ? contract.evidence.slice(0, 3).map((entry) => {
        if (typeof entry === 'string') return entry
        if (entry?.path) return `${entry.path}${entry.line ? `:${entry.line}` : ''}`
        return ''
      }).filter(Boolean).join(', ')
    : ''
  const summary = String(contract?.summary || status || 'Lauf ohne Contract').slice(0, Number(config.optimization.context.sessionSummaryMaxChars))
  const body = `${summary}${evidence ? ` | ${evidence}` : ''}`.slice(0, MAX_NOTE_BYTES)
  const hasExplicitWeight = weight !== null && weight !== undefined && weight !== ''
  const noteWeight = hasExplicitWeight && Number.isFinite(Number(weight))
    ? Math.max(0, Math.min(1, Number(weight)))
    : statusWeight(status)
  const id = newId('note')
  const at = nowIso()
  // Herkunft ist Zustand: eine Notiz ohne Quelle ist spaeter nicht mehr von
  // einer Behauptung zu unterscheiden. `revision` bindet sie an den Auftrag.
  const noteSource = String(source ?? role ?? 'agent').slice(0, 120)
  // `null` ist keine 0: Number(null) ist 0, und eine fehlende Angabe haette
  // jede Notiz als maximal unserioes gespeichert. Fehlt der Wert, gilt das
  // berechnete Notizgewicht.
  const noteTrust = trust === null || trust === undefined || trust === '' || !Number.isFinite(Number(trust))
    ? noteWeight
    : Math.max(0, Math.min(1, Number(trust)))
  const noteRevision = Number.isFinite(Number(revision ?? contract?.revision))
    ? Number(revision ?? contract?.revision)
    : null
  tx(() => {
    run(
      `INSERT INTO session_notes(id, session_id, job_id, role, body, weight, bytes,
         source, trust, revision, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      sessionId,
      jobId,
      String(role || 'agent'),
      body,
      noteWeight,
      Buffer.byteLength(body, 'utf8'),
      noteSource,
      noteTrust,
      noteRevision,
      at,
    )
    pruneSession(sessionId)
    run('UPDATE sessions SET updated_at = ? WHERE id = ?', at, sessionId)
  })
  return get('SELECT * FROM session_notes WHERE id = ?', id)
}

// Lesen nach dem Drop: die Notiz bleibt in SQLite, auch wenn sie aus dem
// Digest verdraengt wurde. Die Session-Pruefung ist Pflicht, sonst waere die
// ID ein Zugang zu fremdem Kontext.
export function readSessionNote(id, options = {}) {
  return withSessionStore(options?.sessionId, () => readSessionNoteInStore(id, options))
}

function readSessionNoteInStore(id, { sessionId = null } = {}) {
  const noteId = String(id || '')
  const row = noteId ? get('SELECT * FROM session_notes WHERE id = ?', noteId) : null
  if (!row || !sessionId || row.session_id !== String(sessionId)) {
    throw Object.assign(new Error('Notiz unbekannt oder fremde Session'), { code: 'not_found' })
  }
  return row
}
