// Der Session-Digest: was vom gespeicherten Kontext in den Prompt passt, was
// verdraengt wurde und warum. Dazu die Rebudgetierung auf ein kleineres
// Modelllimit. Der Digest ist absichtlich kleiner als das Session-Budget.
import { all, get, run, tx } from '../db.mjs'
import { nowIso } from '../store.mjs'
import { capabilityInputBytes } from '../model-capabilities.mjs'
import { noteScore } from '../weighting.mjs'
import { DEFAULT_BUDGET, MAX_DIGEST_BYTES, normalizeBudget } from './model.mjs'
import { getSession } from './lifecycle.mjs'
import { pruneSession } from './notes.mjs'
import { withSessionStore } from './store-resolve.mjs'

// Ein Digest ist absichtlich kleiner als das Session-Budget: er wird bei jedem
// Job in den Prompt gelegt, waehrend die Notizen persistent weiterwachsen.
export function sessionDigest(id, limitBytes = MAX_DIGEST_BYTES) {
  return withSessionStore(id, () => sessionDigestInStore(id, limitBytes))
}

function sessionDigestInStore(id, limitBytes = MAX_DIGEST_BYTES) {
  const row = get('SELECT * FROM sessions WHERE id = ?', id)
  if (!row) return { text: '', bytes: 0, budget: 0, dropped: 0, notes: 0, missing: true }
  const limit = Math.max(256, Math.min(
    Number(row.budget_bytes) || DEFAULT_BUDGET,
    Number(limitBytes) || MAX_DIGEST_BYTES,
    MAX_DIGEST_BYTES,
  ))
  let header = `SESSION ${row.name}${row.project ? ` · ${row.project}` : ''}${row.workspace ? ` · WORKSPACE ${row.workspace}` : ''} · Budget ${limit} B`
  // Reserve fuer den Drop-Marker: ein Header, der das Budget allein fuellt,
  // wuerde den Marker still verdraengen — dann fehlt die Zahl, die den
  // Verlust erklaert. Lieber ein kuerzerer Header als ein unsichtbarer Verlust.
  const markerReserve = 140
  if (Buffer.byteLength(header, 'utf8') > limit - markerReserve) {
    header = Buffer.from(header, 'utf8')
      .subarray(0, Math.max(0, limit - markerReserve - 1))
      .toString('utf8')
  }
  const parts = [header]
  let used = Buffer.byteLength(header, 'utf8')
  let dropped = 0
  let droppedHigh = 0
  let notes = 0
  // Der Status allein reicht nicht: eine alte, tragende Entscheidung darf
  // nicht gegen eine neue Notiz mit gleichem Gewicht verlieren, und ein
  // belegter Befund schlaegt eine unbelegte Behauptung. noteScore() ist die
  // eine Definition fuer diesen Rang (weighting.mjs).
  const now = Date.now()
  const ranked = all(
    `SELECT id, role, body, weight, created_at FROM session_notes
      WHERE session_id = ? AND archived_at IS NULL`,
    id,
  ).map((note) => {
    const created = Date.parse(note.created_at)
    return {
      ...note,
      score: noteScore({
        weight: note.weight,
        ageMs: Number.isFinite(created) ? now - created : 0,
        hasEvidence: / \| \S/.test(String(note.body || '')),
      }),
    }
  }).sort((a, b) => b.score - a.score || Number(b.weight) - Number(a.weight) || String(a.created_at).localeCompare(String(b.created_at)))
  const droppedNotes = []
  for (const note of ranked) {
    const line = `- [${note.role} w=${Number(note.weight).toFixed(2)}] ${note.body}`
    const bytes = Buffer.byteLength(line, 'utf8') + 1
    if (used + bytes > limit) {
      dropped += 1
      if (Number(note.weight) >= 0.8) droppedHigh += 1
      droppedNotes.push({ id: note.id, role: note.role, weight: Number(note.weight) })
      continue
    }
    parts.push(line)
    used += bytes
    notes += 1
  }
  // Ein verworfener Block ohne Kennung ist ein stiller Verlust. Der Marker
  // nennt Zahl und IDs und passt sich dem Budget an — die Zahl bleibt immer.
  if (dropped > 0) {
    const ids = droppedNotes.map((note) => note.id)
    const build = (list) => {
      const more = list.length < dropped ? `, +${dropped - list.length} weitere` : ''
      const suffix = list.length ? ` (ids: ${list.join(', ')}${more})` : ''
      return `[ausgelassen: ${dropped} Notiz(en)${suffix} — per read_session_note nachlesbar]`
    }
    let marker = build(ids)
    while (used + Buffer.byteLength(marker, 'utf8') + 1 > limit && ids.length > 0) {
      ids.pop()
      marker = build(ids)
    }
    parts.push(marker)
    used += Buffer.byteLength(marker, 'utf8') + 1
  }
  return {
    text: parts.join('\n'),
    bytes: used,
    budget: limit,
    dropped,
    droppedHigh,
    droppedIds: droppedNotes.map((note) => note.id),
    notes,
    missing: false,
  }
}

// Der Digest entsteht bei jedem Job, aber sein Verlust wurde nie
// protokolliert — contextLossRate hatte deshalb keine Datenquelle. Diese zwei
// Funktionen sind die eine Definition des Payloads, damit Aufrufer und Report
// nicht auseinanderlaufen.
export function digestTracePayload(digest = {}, { sessionId = null, jobId = null } = {}) {
  return {
    sessionId: sessionId || null,
    jobId: jobId || null,
    notes: Math.max(0, Number(digest.notes) || 0),
    dropped: Math.max(0, Number(digest.dropped) || 0),
    droppedHigh: Math.max(0, Number(digest.droppedHigh) || 0),
    droppedIds: Array.isArray(digest.droppedIds) ? digest.droppedIds.slice(0, 50) : [],
    bytes: Math.max(0, Number(digest.bytes) || 0),
    budget: Math.max(0, Number(digest.budget) || 0),
    missing: digest.missing === true,
  }
}

// Liest `events`-Zeilen (type = 'session.digest') und liefert nur die
// brauchbaren Digests. Kaputtes JSON oder fremde Payloads fliegen raus, statt
// die Kennzahl still zu verfaelschen.
export function parseDigestEvents(rows = []) {
  return (rows || []).map((row) => {
    const data = typeof row === 'string' ? row : row?.data
    if (typeof data !== 'string') return null
    try { return JSON.parse(data) } catch { return null }
  }).filter((entry) => entry
    && Number.isFinite(Number(entry.notes))
    && Number.isFinite(Number(entry.dropped)))
}

// Rebudgetierung ist ein echter Pfad, kein Test-Helfer: das Session-Budget
// wird auf das kleinere Modell-/Session-Limit gesetzt und die Notizen werden
// sofort verdraengt. Damit kann ein Fallback auf ein kleineres Modell den
// Digest nicht mit einem alten Riesenbudget weiterlaufen lassen.
export function rebudgetSession(id, options = {}) {
  return withSessionStore(id, () => rebudgetSessionInStore(id, options))
}

function rebudgetSessionInStore(id, { budgetBytes = null, modelContextWindow = null, modelCapability = null } = {}) {
  const row = get('SELECT * FROM sessions WHERE id = ?', id)
  if (!row) throw Object.assign(new Error('Session unbekannt'), { code: 'not_found' })
  const requested = Number(budgetBytes ?? row.budget_bytes)
  let budget = normalizeBudget(requested)
  // Der Registry-Pfad ist die regulaere Compression-Anbindung. Das alte
  // modelContextWindow bleibt fuer bestehende Aufrufer und Tests erhalten.
  const capabilityBytes = modelCapability ? capabilityInputBytes(modelCapability) : null
  if (capabilityBytes !== null) {
    budget = Math.min(budget, Math.max(512, capabilityBytes))
  } else if (modelContextWindow !== null && Number(modelContextWindow) > 0) {
    // Drei Bytes pro Token sind konservativ; der Session-Digest ist Text, keine
    // echte Tokenisierung. Das Modelllimit darf das Sessionlimit nur senken.
    budget = Math.min(budget, Math.max(512, Math.floor(Number(modelContextWindow) * 3)))
  }
  // Budget and pruning are one unit: a crash between the UPDATE and the
  // DELETE loop would otherwise leave a small budget with unpruned notes.
  tx(() => {
    run('UPDATE sessions SET budget_bytes = ?, updated_at = ? WHERE id = ?', budget, nowIso(), id)
    pruneSession(id)
  })
  return {
    session: getSession(id),
    digest: sessionDigest(id, budget),
    budget,
    requested,
    modelContextWindow: modelContextWindow === null ? null : Number(modelContextWindow),
    maxInputBytes: capabilityBytes,
  }
}
