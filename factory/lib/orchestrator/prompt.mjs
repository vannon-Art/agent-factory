// Kleine, zustandsfreie Helfer rund um Job-Zeilen und Prompt-Budgets. Sie
// liegen ausserhalb des Orchestrators, damit Manager-, Abschluss- und
// Versuchs-Pfad dieselben Funktionen benutzen statt Kopien.
import { all, get, run, withGlobal } from '../db.mjs'
import { transition } from '../domain/transitions.mjs'
import { trace } from '../trace.mjs'

export const ACTIVE_CHILD_STATES = `('queued', 'running', 'waiting')`

// Feld-Update ohne Zustandswechsel. Ein `state` im Patch ist kein Freibrief:
// es laeuft durch den Guard (`domain/transitions.mjs`), damit es genau einen
// Schreiber fuer jobs.state gibt. Der Auto-Event leitet die Kante aus
// (from, to) ab; eine unerlaubte Kante schreibt gar nichts.
export function setJob(id, fields) {
  const keys = Object.keys(fields || {})
  if (!keys.length) return
  if (Object.prototype.hasOwnProperty.call(fields, 'state')) {
    const result = transition(id, 'auto', fields)
    if (!result.changed) {
      void trace('job.state_refused', {
        jobId: id,
        ziel: fields.state,
        grund: result.reason,
        von: result.state,
      }).catch(() => {})
    }
    return result
  }
  run(`UPDATE jobs SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...keys.map((k) => fields[k]), id)
}

export function waitRowFor(jobId) {
  return get('SELECT * FROM job_waits WHERE job_id = ?', jobId) || null
}

export function clearWait(jobId) {
  run('DELETE FROM job_waits WHERE job_id = ?', jobId)
}

// Schreibaufrufe dieses Jobs, die ein Guard blockiert hat. Der Contract darf
// "complete" nicht behaupten, wenn die Datei nie geschrieben wurde.
//
// Ein fehlgeschlagenes `replace_in_file` ist dagegen ein Eingabefehler des
// Modells: der alte Text kam nicht (eindeutig) vor. Das ist keine Sperre des
// Schreib-Guards. Ein spaeterer erfolgreicher Schreibaufruf belegt die Datei;
// der Lauf darf nicht an einem korrigierten Editierfehler scheitern. Echte
// Guard-Ablehnungen tragen "blockiert", "gesperrt" oder "nicht freigegeben"
// und bleiben gezaehlt.
const EDIT_INPUT_ERROR = /^(oldString fehlt|oldString kommt in der Datei nicht vor|oldString kommt \d+x vor; replaceAll oder eindeutigen Text waehlen)$/

export function blockedWritesOf(jobId) {
  const id = String(jobId || '')
  if (!id) return []
  // Events sind der globale Strom (events/emit.mjs schreibt immer mit
  // withGlobal). Ein Job im Workspace-Store darf seine Schreibbelege nicht
  // in der eigenen, leeren events-Tabelle suchen.
  const rows = withGlobal(() => all(
    `SELECT data FROM events WHERE type = 'tool.call' AND data LIKE ?`,
    `%"jobId":"${id}"%`,
  ))
  const out = []
  for (const row of rows) {
    let payload
    try { payload = JSON.parse(String(row.data || '{}')) } catch { continue }
    if (payload.jobId !== id || payload.ok !== false) continue
    if (payload.werkzeug !== 'write_file' && payload.werkzeug !== 'replace_in_file') continue
    if (payload.werkzeug === 'replace_in_file' && EDIT_INPUT_ERROR.test(String(payload.fehler || ''))) continue
    out.push({ werkzeug: payload.werkzeug, ziel: payload.ziel || '', fehler: payload.fehler || '' })
  }
  return out
}

// Erfolgreiche Schreibaufrufe dieses Jobs. Das ist der Diff-Beleg aus dem
// Trace, keine Behauptung des Modells: nur `ok: true` und nur die beiden
// Schreibwerkzeuge zaehlen. Ein Pfad zaehlt einmal, auch wenn er zweimal
// geschrieben wurde.
export function successfulWritesOf(jobId) {
  const id = String(jobId || '')
  if (!id) return []
  // Gleiche Quelle wie blockedWritesOf: der globale Event-Strom, nicht der
  // Workspace-Store des Jobs. Sonst zaehlt ein erfolgreicher Workspace-Edit
  // als null Schreibaufrufe und der Contract wird als "kein Diff" abgelehnt.
  const rows = withGlobal(() => all(
    `SELECT data FROM events WHERE type = 'tool.call' AND data LIKE ?`,
    `%"jobId":"${id}"%`,
  ))
  const targets = new Set()
  for (const row of rows) {
    let payload
    try { payload = JSON.parse(String(row.data || '{}')) } catch { continue }
    if (payload.jobId !== id || payload.ok !== true) continue
    if (payload.werkzeug !== 'write_file' && payload.werkzeug !== 'replace_in_file') continue
    targets.add(String(payload.ziel || `call:${targets.size}`))
  }
  return [...targets]
}

export function directChildren(jobId) {
  return all(
    `SELECT rowid, id, role, state, status, exit, contract, result_preview, replaces_job_id
       FROM jobs WHERE parent_id = ? ORDER BY rowid ASC`,
    jobId,
  )
}

export function activeChildren(jobId) {
  return all(
    `SELECT id, role, state FROM jobs_active WHERE parent_id = ? AND state IN ${ACTIVE_CHILD_STATES} ORDER BY row_id ASC`,
    jobId,
  )
}

// `hasAnyChild` stand hier ohne Leser. Wer die Kinder braucht, liest
// `activeChildren(jobId)` — Anzahl und Rollen in einem Zug, statt zwei Fragen
// an dieselbe Tabelle.

export function trimContext(job, limitBytes) {
  const taskBytes = Buffer.byteLength(job.task || '', 'utf8')
  const contextBytes = Buffer.byteLength(job.context || '', 'utf8')
  if (taskBytes + contextBytes <= limitBytes) return { trimmed: false }
  const keep = Math.max(0, limitBytes - taskBytes - 500)
  const marker = `\n[KONTEXT GEKUERZT: ${contextBytes} B > ${keep} B; Kopf und Ende bleiben, Mitte entfernt]\n`
  const usable = Math.max(0, keep - Buffer.byteLength(marker, 'utf8'))
  const headBytes = Math.floor(usable * 0.4)
  const tailBytes = Math.max(0, usable - headBytes)
  const raw = Buffer.from(job.context || '', 'utf8')
  // Frueher: slice(-keep). Das schnitt den Kopf weg — also den Scope- und
  // Abnahmeblock, den der Parent bewusst nach vorne schreibt.
  const head = raw.subarray(0, headBytes).toString('utf8')
  const tail = tailBytes > 0 ? raw.subarray(Math.max(0, raw.length - tailBytes)).toString('utf8') : ''
  job.context = `${head}${marker}${tail}`
  job.trimmed = true
  return { trimmed: true, before: contextBytes, after: Buffer.byteLength(job.context, 'utf8') }
}

export function fitPromptText(text, limitBytes) {
  let bytes = Buffer.byteLength(text, 'utf8')
  if (bytes <= limitBytes) return { text, bytes, trimmed: false }
  const marker = `\n[KONTEXT GEKUERZT: ${bytes} B > ${limitBytes} B]`
  const room = Math.max(0, limitBytes - Buffer.byteLength(marker, 'utf8') - 4)
  let cut = Buffer.from(text, 'utf8').subarray(0, room).toString('utf8')
  if (Buffer.byteLength(cut, 'utf8') > room) cut = cut.slice(0, -1)
  const fitted = `${cut}${marker}`
  bytes = Buffer.byteLength(fitted, 'utf8')
  return { text: fitted, bytes, trimmed: true }
}
