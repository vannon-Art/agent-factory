// Job-API: Nachricht und Abbruch. Die Funktionen lesen den
// Orchestrator-Zustand nicht; sie arbeiten nur auf der Datenbank.
import { all, get, run } from '../../db.mjs'
import { nowIso } from '../../store.mjs'
import { trace } from '../../trace.mjs'
import { jobFromRow } from '../../records.mjs'
import { isTerminalState } from '../../domain/hierarchy.mjs'
import { recordJobOutcome } from '../../model-router.mjs'
import { clearWait } from '../prompt.mjs'
import { transition } from '../../domain/transitions.mjs'
import { classifyForJob } from '../../inbox.mjs'
import { escalate } from '../../escalations.mjs'
import { wakeParent } from '../manager.mjs'
import { appendSessionMessage } from '../../session-repo.mjs'

// Die Zielzeile einer Nutzernachricht. Terminale Jobs nehmen keine Nachricht
// mehr an; eine leere Nachricht ist ein Feldfehler, kein Nullzustand.
function messageTarget(id, input) {
  const row = get('SELECT * FROM jobs WHERE id = ?', id)
  if (!row) throw Object.assign(new Error('Job unbekannt'), { code: 'not_found' })
  const body = String(input.body || '').trim()
  if (!body) throw Object.assign(new Error('body fehlt'), { code: 'bad_request' })
  if (isTerminalState(row.state)) {
    throw Object.assign(new Error(`Job ist terminal (${row.state}); Nachricht nicht zustellbar`), { code: 'job_terminal' })
  }
  return { row, body, source: String(input.source || 'user') }
}

// Klassifikation, Chatspiegel und der Fall fuer unklare Eingaben. Die
// Klassifikation ist Pflicht, kein Prompt-Hinweis: unklare Eingaben bleiben
// als Fall sichtbar, statt still als Scope-Korrektur zu gelten.
function recordMessage(row, { body, source, kind }) {
  const written = classifyForJob({ jobId: row.id, body, kind, source })
  // Der Job-Inbox-Eintrag ueberlebt den Prozess, aber der Chat liest den
  // Session-Verlauf. Eine Nutzernachricht an einen laufenden Manager muss
  // deshalb auch dort stehen, sonst verschwindet sie beim naechsten Laden.
  if (source === 'user' && row.session_id) {
    appendSessionMessage({
      sessionId: row.session_id,
      role: 'user',
      body,
      meta: { lane: 'message', jobId: row.id, kind: written.kind, source },
    })
  }
  if (!written.classified && written.created) {
    escalate({
      missionId: row.mission_id || null,
      jobId: row.id,
      // Pro Nachricht, nicht pro Mission: zwei unklare Eingaben sind zwei
      // Faelle. Gegen doppelte Zustellung schuetzt `written.created`.
      cause: `input_unclassified:${written.row.id}`,
      evidence: JSON.stringify({ inboxId: written.row.id, source, zeichen: body.length }),
      severity: 'normal',
      owner: 'orchestrator',
      nextAction: 'Nachricht klassifizieren (info|correction|priority|scope|approval|decision) oder verwerfen',
    })
  }
  return written
}

// Nur eine Entscheidung oder eine echte Freigabe parkt den betroffenen Teil.
// Ein laufender Manager wartet ueber den Guard; die anderen Klassen laufen
// weiter und fragen den Nutzer nicht.
function parkOnDecision(id, written) {
  if (!['decision', 'approval'].includes(written.kind)) return false
  return transition(id, 'wait', { status: 'waiting_user' }).changed
}

// Der Nutzer spricht mit einem laufenden oder wartenden Manager. Die Nachricht
// wird persistiert, damit sie einen Neustart ueberlebt, und beim naechsten
// Schritt/Resume als User-Message zugestellt.
export async function messageJob(id, input = {}) {
  const { row, body, source } = messageTarget(id, input)
  const written = recordMessage(row, { body, source, kind: input.kind })
  const parked = parkOnDecision(id, written)
  // Ein wartender Manager belegt keinen Worker. Ohne Wake bleibt die Nachricht
  // bis zum naechsten Kind-Ende liegen; hat er noch aktive Kinder, ist genau
  // das richtig und der Wake scheitert bewusst.
  const woken = row.state === 'waiting' ? await wakeParent(id, 'user_message') : false
  await trace('user.message', {
    jobId: id,
    role: row.role,
    inboxId: written.row.id,
    kind: written.kind,
    created: written.created,
    parked,
    source,
    woken,
    zeichen: body.length,
  })
  return {
    jobId: id,
    inboxId: written.row.id,
    kind: written.kind,
    created: written.created,
    classified: written.classified,
    parked,
    state: get('SELECT state FROM jobs WHERE id = ?', id)?.state || row.state,
    woken,
    pending: true,
  }
}

// Ein Abbruch muss kaskadieren. Vorher blieb ein laufendes Kind am Leben,
// verbrannte Tokens und blockierte die Stufe danach als Baumfehler.
async function cancelSubtree(rootId, reason, at) {
  const queue = [rootId]
  const seen = new Set()
  // Jobs, die hier terminal werden, muessen ins Ledger. Ein laufender Job endet
  // spaeter im Pump und wird dort gescort; ein queued/waiting Job hat keinen
  // anderen Schreiber und war vorher fuer die Scores unsichtbar.
  const ledgerIds = []
  while (queue.length && seen.size < 200) {
    const currentId = queue.shift()
    if (seen.has(currentId)) continue
    seen.add(currentId)
    const current = get('SELECT id, role, state FROM jobs WHERE id = ?', currentId)
    if (!current) continue
    for (const child of all(`SELECT id FROM jobs_active WHERE parent_id = ? AND state IN ('queued','running','waiting')`, currentId)) {
      queue.push(child.id)
    }
    if (isTerminalState(current.state)) continue
    if (current.state === 'running') {
      run('UPDATE jobs SET cancel_requested = 1, error = ? WHERE id = ?', reason, current.id)
    } else {
      // Kein State-Schreiben am Guard vorbei: nur queued/waiting werden
      // terminal, ein laufender Job bekommt oben ausschliesslich das Flag.
      const cancelled = transition(current.id, 'cancel', {
        status: 'cancelled', exit: 98, error: reason, finished_at: at,
      })
      if (!cancelled.changed) continue
      clearWait(current.id)
      ledgerIds.push(current.id)
      await trace('job.end', { jobId: current.id, role: current.role, status: 'cancelled', exit: 98 })
    }
    await trace(current.id === rootId ? 'job.cancel' : 'job.cancel_child', {
      jobId: current.id,
      role: current.role,
      reason,
      vorher: current.state,
      wurzel: rootId,
    })
  }
  return ledgerIds
}

// Ein Abbruch ist ein Fakt, kein Modellurteil: der Ledger bekommt die Zeile
// (sichtbar, zaehlbar), `aggregateOutcomes` laesst sie aus den Modellwerten
// heraus, weil der Nutzer abgebrochen hat und nicht das Modell versagt.
async function scoreCancelled(ledgerIds, rootId, fallbackRole, reason) {
  for (const ledgerId of ledgerIds) {
    const role = get('SELECT role FROM jobs WHERE id = ?', ledgerId)?.role || fallbackRole
    try {
      recordJobOutcome(ledgerId)
      await trace('ledger.cancel', { jobId: ledgerId, role, wurzel: rootId, grund: reason.slice(0, 200) })
    } catch (error) {
      await trace('routing.score_error', { jobId: ledgerId, role, fehler: error.message })
    }
  }
}

// Abbruch: queued/waiting werden sofort terminal, ein laufender Job bekommt
// ein Flag. Der stepHook liest es und beendet den Job als cancelled.
import { findRowStoreId as findJobStoreId, withWorkspace as withJobStore } from '../../db.mjs'

// Prioritaet umstellen (Audit): die Queue sortiert danach, sie war aber
// nirgends setzbar. Nur wartende Jobs, begrenzt wie beim Einreihen.
export function setJobPriority(id, priority) {
  const value = Math.trunc(Number(priority))
  if (!Number.isFinite(value) || value < -100 || value > 100) {
    throw Object.assign(new Error('priority muss eine ganze Zahl zwischen -100 und 100 sein'), { code: 'bad_request', feld: 'priority' })
  }
  const row = get('SELECT id, state, priority FROM jobs WHERE id = ?', id)
  if (!row) throw Object.assign(new Error('Job unbekannt'), { code: 'not_found' })
  if (!['queued', 'waiting'].includes(String(row.state))) {
    throw Object.assign(new Error(`Prioritaet nur fuer wartende Jobs (state=${row.state})`), { code: 'conflict', feld: 'priority' })
  }
  run('UPDATE jobs SET priority = ? WHERE id = ?', value, id)
  return { id, priority: value, previous: Number(row.priority || 0), state: row.state }
}

// Der Auftragstext einer wartenden Zeile ist kein Kommentar: der Worker liest
// ihn beim Claim aus der DB. Eine Aenderung vor dem Claim kommt deshalb beim
// ausfuehrenden Agenten an. Laufende und fertige Zeilen bleiben unberuehrt —
// dort ist der Text Teil des laufenden Vertrags.
export function setJobTask(id, task) {
  const text = String(task ?? '').trim()
  if (text.length < 3) {
    throw Object.assign(new Error('task muss mindestens 3 Zeichen haben'), { code: 'bad_request', feld: 'task' })
  }
  if (text.length > 8000) {
    throw Object.assign(new Error('task ist laenger als 8000 Zeichen'), { code: 'bad_request', feld: 'task' })
  }
  const row = get('SELECT id, state, task FROM jobs WHERE id = ?', id)
  if (!row) throw Object.assign(new Error('Job unbekannt'), { code: 'not_found' })
  if (!['queued', 'waiting'].includes(String(row.state))) {
    throw Object.assign(new Error(`Text nur fuer wartende Jobs (state=${row.state})`), { code: 'conflict', feld: 'task' })
  }
  // Die Status-Vorschau (90 Zeichen + Ellipse) ist kein Auftragstext:
  // Wer sie unveraendert zurueckschreibt, loescht den Rest des Auftrags.
  // Dieser Abgleich faengt exakt die Vorschau-Rueckschreibung ab; die
  // Oberflaeche laedt den Volltext vor dem Editieren (Queue.jsx).
  if (String(row.task || '').length > 90 && text === String(row.task).slice(0, 90) + '…') {
    throw Object.assign(new Error('Die 90-Zeichen-Vorschau darf den Auftrag nicht ersetzen — zuerst den vollen Text laden'), { code: 'bad_request', feld: 'task' })
  }
  run('UPDATE jobs SET task = ? WHERE id = ?', text, id)
  return { id, task: text, previous: row.task, state: row.state }
}

export async function cancelJob(id, input = {}) {
  const ws = findJobStoreId('jobs', 'id', id)
  return ws === null ? cancelJobInStore(id, input) : withJobStore(ws, () => cancelJobInStore(id, input))
}

async function cancelJobInStore(id, input = {}) {
  const row = get('SELECT * FROM jobs WHERE id = ?', id)
  if (!row) throw Object.assign(new Error('Job unbekannt'), { code: 'not_found' })
  const reason = String(input.reason || 'Vom Nutzer abgebrochen').slice(0, 400)
  if (isTerminalState(row.state)) return jobFromRow(row)
  const at = nowIso()
  const ledgerIds = await cancelSubtree(id, reason, at)
  await scoreCancelled(ledgerIds, id, row.role, reason)
  return jobFromRow(get('SELECT * FROM jobs WHERE id = ?', id))
}
