// Board-Kontext: was ein Agent vor dem Lauf sieht und was mid-turn nachkommt.
import { all, get } from './db.mjs'
import { agentStatuses } from './agent-state.mjs'
import { threadFromRow } from './records.mjs'

// Das Board ist kein Zierrat: jeder Lauf bekommt den letzten Status aller
// Agenten, offene Aufgaben und bekannte Probleme in den Prompt. Ist das Board
// leer, wird das ausdruecklich gesagt, statt eine leere Stelle zu simulieren.
export function boardDigest(role = null) {
  const statuses = agentStatuses()
  const lines = [
    'BOARD-PFLICHT (vor der Arbeit lesen, am Ende im Contract.board schreiben):',
    `Du bist ${role || 'ein Agent'}. Pruefe den Status der anderen, bevor du doppelte Arbeit anlegst.`,
  ]
  if (!statuses.length) {
    lines.push('STATUS: Das Board hat noch keine Agenten-Statuszeilen. Du bist der erste; schreibe deinen Status und markiere offene Aufgaben.')
  } else {
    lines.push('STATUS DER AGENTEN:')
    for (const s of statuses.slice(0, 20)) {
      const open = s.openTasks.length ? s.openTasks.join(' | ') : '—'
      const issues = s.knownIssues.length ? s.knownIssues.join(' | ') : '—'
      lines.push(`- ${s.role} (${s.state}): ${s.summary}; offen: ${open}; Probleme: ${issues}; geprueft: ${s.checked.join(', ') || '—'}`)
    }
  }
  const openThreads = all(`SELECT * FROM threads WHERE status = 'open' ORDER BY created_at DESC LIMIT 8`)
  if (!openThreads.length) {
    lines.push('OFFENE THREADS: keine. Lege fuer neue Fragen einen Thread an, statt sie im Job zu verstecken.')
  } else {
    lines.push('OFFENE THREADS:')
    for (const thread of openThreads) {
      const comments = all(
        'SELECT author, body FROM comments WHERE thread_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 3',
        thread.id,
      ).reverse()
      const tail = comments.map((c) => `${c.author}: ${c.body}`).join(' / ')
      lines.push(`- ${thread.title} (${thread.id})${tail ? ` — ${tail}` : ''}`)
    }
  }
  return lines.join('\n')
}

// Der teure Teil (Board-/Thread-Abfragen) wird einmal pro Job gebaut. Der
// Session-Digest kommt erst danach dazu; frueher lief derselbe Board-Aufbau
// zweimal pro Job, nur um die Session-Zeile an der richtigen Stelle
// einzufuegen. Die Reihenfolge bleibt zeichengleich.
// Die Abnahme ist die einzige Zeile, gegen die der Empfaenger pruefen kann.
// Bis Phase 2 stand sie nur in der Spalte `jobs.acceptance` und in keinem
// Prompt: jedes Review urteilte damit gegen nichts und nannte den Auftrag
// folgerichtig "nicht konkret genug". Der Wert kommt vom Job, sonst aus der
// Zeile — der Aufrufer reicht nicht immer das volle Objekt durch.
function acceptanceOf(job) {
  const direct = String(job?.acceptance ?? '').trim()
  if (direct) return direct
  if (!job?.id) return ''
  try {
    return String(get('SELECT acceptance FROM jobs WHERE id = ?', job.id)?.acceptance || '').trim()
  } catch {
    return ''
  }
}

export function routeUserPromptParts(job) {
  const parts = [`AUFTRAG:\n${job.task}`]
  // Direkt nach dem Auftrag: was zu tun ist, dann woran es gemessen wird.
  // Kein leerer Block — ohne Abnahme bleibt der Prompt wie vorher.
  const acceptance = acceptanceOf(job)
  if (acceptance) parts.push(`ABNAHME:\n${acceptance}`)
  if (job.context) parts.push(`KONTEXT:\n${job.context}`)
  if (job.workspace) {
    parts.push(`WORKSPACE (read-only): ${job.workspace} · Wurzel ${job.workspaceRoot || '(nicht aufgeloest)'}. Alle relativen Werkzeugpfade gelten gegen diesen Workspace.`)
  }
  if (job.approvals?.length) parts.push(`FREIGABEN (Main-Agent):\n${job.approvals.join(', ')}`)
  parts.push(boardDigest(job.role))
  if (job.threadId) {
    const thread = threadFromRow(get('SELECT * FROM threads WHERE id = ?', job.threadId))
    if (thread) {
      const comments = thread.comments
        .slice(-6)
        .map((c) => `- ${c.author}: ${c.body}`)
        .join('\n')
      parts.push(`BOARD-THREAD "${thread.title}" (${thread.id}):\n${comments}`)
    }
  }
  return parts
}

export function routeUserPrompt(job, sessionText = '', baseParts = null) {
  const parts = Array.isArray(baseParts) ? [...baseParts] : routeUserPromptParts(job)
  if (sessionText) {
    // Vor Freigaben/Board einfuegen, wie im alten Aufbau. Die Marke ist stabil
    // und kommt vom selben Producer, nicht aus einer zweiten Kopie der Liste.
    const at = parts.findIndex((part) => part.startsWith('FREIGABEN (Main-Agent):') || part.startsWith('BOARD-PFLICHT'))
    parts.splice(at < 0 ? parts.length : at, 0, `SESSION-KONTEXT (persistiert, gewichtet, budgetiert):\n${sessionText}`)
  }
  return parts.join('\n\n')
}

// Freigaben sind der direkte Kanal vom Nutzer/Main-Agenten in den Schwarm.
// Sie werden beim naechsten Schritt zugestellt, nicht erst im Folgejob.
export function freshApprovalNote(job, seen) {
  if (!job?.id) return null
  const row = get('SELECT approvals FROM jobs WHERE id = ?', job.id)
  let approvals = []
  try {
    approvals = JSON.parse(row?.approvals || '[]')
  // Bestand: eine kaputte approvals-Spalte faellt auf die leere Liste.
  } catch {}
  const fresh = approvals.filter((entry) => !seen.has(entry))
  for (const entry of fresh) seen.add(entry)
  return fresh.length ? `Neue Freigabe vom Main-Agenten: ${fresh.join(', ')}.` : null
}

export function freshBoardNotes(job, seen) {
  if (!job.startedAt) return null
  const rows = all(
    `SELECT c.id, c.author, c.body, c.created_at, t.id AS thread_id, t.title, t.role AS thread_role, t.mentions
     FROM comments c JOIN threads t ON t.id = c.thread_id
     WHERE t.status = 'open' AND c.created_at > ?
     ORDER BY c.created_at, c.rowid`,
    job.startedAt,
  )
  const notes = []
  for (const row of rows) {
    if (seen.has(row.id)) continue
    seen.add(row.id)
    let mentions = []
    // Bestand: eine kaputte mentions-Spalte faellt auf die leere Liste.
    try { mentions = JSON.parse(row.mentions || '[]') } catch {}
    const relevant = row.thread_role === job.role || mentions.includes(job.role)
    if (!relevant) continue
    notes.push(`Board-Nachtrag von ${row.author} in "${row.title}": ${row.body}`)
  }
  return notes.length ? notes.join('\n') : null
}
