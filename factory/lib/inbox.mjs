// Nutzereingaben persistieren und klassifizieren.
//
// Die Zuordnung liegt in der DB (`job_inbox.kind`), nicht im Speicher: nach
// einem Neustart liest der Prompt-Assembler sie unveraendert. `dedupe_key`
// macht doppelte Zustellung harmlos — dieselbe Nachricht erzeugt weder eine
// zweite Zeile noch ein zweites Event noch eine zweite Eskalation.
import { createHash } from 'node:crypto'
import { all, get, run } from './db.mjs'
import { newId, nowIso } from './store.mjs'
import { emitEvent } from './events/emit.mjs'
import { classifyInput, inboxProblem } from './domain/inbox.mjs'

function digest(value) {
  return createHash('sha1').update(String(value)).digest('hex').slice(0, 20)
}

export function inboxKeyFor({ jobId, source, body, kind }) {
  return `msg:${jobId}:${digest(`${source}\u0000${body}\u0000${kind}`)}`
}

export function inboxRow(id) {
  return get('SELECT * FROM job_inbox WHERE id = ?', id) || null
}

// Schreibt genau eine Zeile. `created:false` heisst: dieselbe Zustellung war
// schon da, es gibt nichts zu wiederholen.
export function writeInbox({ jobId, source = 'user', body, kind = 'info', at = nowIso() } = {}) {
  const problem = inboxProblem({ kind, body, source })
  if (problem) {
    throw Object.assign(new Error(`inbox: ${problem} fehlt`), { code: 'inbox_invalid', feld: problem })
  }
  const key = inboxKeyFor({ jobId, source, body, kind })
  const existing = get('SELECT * FROM job_inbox WHERE dedupe_key = ? LIMIT 1', key)
  if (existing) return { row: existing, created: false, key }
  const id = newId('msg')
  run(
    `INSERT INTO job_inbox(id, job_id, source, body, kind, dedupe_key, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    id,
    jobId,
    String(source).slice(0, 40),
    String(body).slice(0, 8000),
    kind,
    key,
    at,
  )
  emitEvent(
    'input.classified',
    { jobId, msgId: id, kind },
    // msgId ist der Identitaetstraeger: zwei Nachrichten im selben Job sind
    // zwei Vorgaenge. Expliziter Schluessel, weil `msgId` (noch) nicht in der
    // generischen Identitaetsliste steht.
    { dedupeKey: `evt:input.classified:${id}`, correlationId: `job:${jobId}` },
  )
  return { row: inboxRow(id), created: true, key }
}

export function classifyForJob({ jobId, body, kind = '', source = 'user' } = {}) {
  const classified = classifyInput({ body, kind })
  if (classified) {
    const written = writeInbox({ jobId, source, body, kind: classified })
    return { kind: classified, ...written, classified: true }
  }
  // Unklassifizierbar bleibt sichtbar: Zeile als Information, plus Fall mit
  // Owner und naechster Aktion. Kein stiller Default.
  const written = writeInbox({ jobId, source, body, kind: 'info' })
  emitEvent(
    'input.unclassified',
    { jobId, msgId: written.row.id },
    { dedupeKey: `evt:input.unclassified:${written.row.id}`, correlationId: `job:${jobId}` },
  )
  return { kind: null, ...written, classified: false }
}

// Impact einer Scope-/Korrektur-Eingabe: betroffen ist, was unter einer alten
// Revision arbeitet. Es wird nichts geloescht und kein Zustand erfunden —
// `stale` wird abgeleitet, die Liste steht im Event.
export function impactFor({ missionId, revision, kind = 'scope', at = nowIso() } = {}) {
  const rework = Number(revision) || 1
  const rows = all(
    `SELECT id, revision, state FROM jobs_active
      WHERE mission_id = ? AND COALESCE(revision, 0) < ?
      ORDER BY created_at ASC`,
    missionId,
    rework,
  )
  const affected = rows.map((row) => row.id)
  // Persistiert markieren, nicht nur ableiten: `superseded_by` bleibt nach
  // Neustart und auch dann stehen, wenn die Mission-Revision spaeter wieder
  // kleiner wird. Nur die erste Invalidierung schreibt den Zeitpunkt.
  let marked = 0
  if (affected.length) {
    const info = run(
      `UPDATE jobs SET superseded_by = ?, superseded_at = COALESCE(superseded_at, ?)
        WHERE mission_id = ? AND COALESCE(revision, 0) < ? AND superseded_by IS NULL`,
      rework,
      at,
      missionId,
      rework,
    )
    marked = Number(info?.changes || 0)
  }
  const criterion = 'mission_id = mission AND revision < neue Revision'
  emitEvent(
    'input.impact',
    { missionId, revision: rework, kind, affected, marked, criterion },
    // Die Klasse gehoert in den Schluessel: Scope und Korrektur unter derselben
    // Revision sind zwei Vorgaenge, nicht einer.
    { dedupeKey: `evt:input.impact:${missionId}:${rework}:${kind}`, correlationId: `mission:${missionId}` },
  )
  return {
    affected,
    marked,
    criterion,
    states: rows.map((row) => ({ id: row.id, state: row.state })),
  }
}
