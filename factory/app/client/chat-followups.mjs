// Chat-Signale und Follow-up-Vorschlaege: Ein beendeter Job ( fertig oder
// blockiert, auch teilweise/gescheitert ) wird im Chat klar benannt und bekommt
// Vorschlaege, die ausschliesslich aus echten Job-Daten stammen. Keine
// erfundenen Ergebnisse, keine erfundenen Aufgaben.
import { humanStatusText } from './status-text.mjs'
const cleanText = (value) => (typeof value === 'string' ? value.trim() : '')
const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const clip = (value, max) => (value.length > max ? `${value.slice(0, max - 1)}…` : value)

const DONE_STATES = new Set(['complete', 'complete_with_warnings'])
const TERMINAL_STATES = new Set(['complete', 'complete_with_warnings', 'blocked', 'partial', 'failed'])
const BUSY_STATES = new Set(['queued', 'running'])

function jobList(jobs) {
  if (Array.isArray(jobs)) return jobs
  return isRecord(jobs) ? Object.values(jobs) : []
}

export function findJobForMessage(message, jobs = []) {
  const jobId = cleanText(message?.jobId)
  if (!jobId) return null
  return jobList(jobs).find((job) => isRecord(job) && cleanText(job.id) === jobId) || null
}

function contractOf(job) {
  return isRecord(job?.result?.contract) ? job.result.contract : {}
}

function firstFinding(contract) {
  const list = Array.isArray(contract.findings) ? contract.findings.filter(isRecord) : []
  const finding = list.find((entry) => cleanText(entry.problem))
  if (!finding) return null
  return {
    problem: cleanText(finding.problem),
    correction: cleanText(finding.required_correction),
  }
}

// Zustand eines Chat-Jobs als klares Signal: terminal oder nicht, Label, Ton
// und ein Belegtext aus Contract/Fehler. Unbekannte Zustaende bleiben ehrlich.
export function chatJobOutcome(job) {
  if (!isRecord(job)) return null
  const state = cleanText(job.state) || 'unbekannt'
  const result = isRecord(job.result) ? job.result : {}
  const contract = contractOf(job)
  const board = isRecord(contract.board) ? contract.board : {}
  const summary = cleanText(contract.summary) || cleanText(board.summary)
  if (DONE_STATES.has(state)) {
    return {
      key: state === 'complete_with_warnings' ? 'done_warn' : 'done',
      state,
      terminal: true,
      label: state === 'complete_with_warnings' ? 'Fertig mit Hinweis' : 'Fertig',
      detail: clip(summary || 'Job abgeschlossen.', 190),
      tone: 'done',
    }
  }
  if (state === 'blocked') {
    return {
      key: 'blocked',
      state,
      terminal: true,
      label: 'Blockiert',
      detail: clip(cleanText(contract.blockedReason) || cleanText(result.error) || summary || 'Job blockiert.', 190),
      tone: 'blocked',
    }
  }
  if (state === 'partial') {
    return {
      key: 'partial',
      state,
      terminal: true,
      label: 'Unvollstaendig',
      detail: clip(cleanText(contract.missingInput) || cleanText(result.error) || summary || 'Job braucht noch Eingabe.', 190),
      tone: 'warn',
    }
  }
  if (state === 'failed') {
    const code = cleanText(result.code)
    const error = cleanText(result.error)
    return {
      key: 'failed',
      state,
      terminal: true,
      label: 'Gescheitert',
      detail: clip(humanStatusText([code, error].filter(Boolean).join(' · '), 'Job gescheitert.'), 190),
      tone: 'failed',
    }
  }
  if (BUSY_STATES.has(state)) {
    return {
      key: state,
      state,
      terminal: false,
      label: state === 'queued' ? 'Wartet' : 'Laeuft',
      detail: null,
      tone: 'busy',
    }
  }
  return { key: 'unknown', state, terminal: false, label: state, detail: null, tone: 'busy' }
}

function suggestion(id, label, text) {
  return { id, label, text: clip(cleanText(text), 360) }
}

// Follow-ups fuer einen beendeten Job: hoechstens drei, alle aus echten Feldern
// (summary, blockedReason, missingInput, findings, board, goal, Fehler).
export function followUpsForJob(job) {
  if (!isRecord(job)) return []
  const outcome = chatJobOutcome(job)
  if (!outcome || !outcome.terminal) return []
  const contract = contractOf(job)
  const board = isRecord(contract.board) ? contract.board : {}
  const goal = cleanText(job.goal)
  const summary = cleanText(contract.summary) || cleanText(board.summary) || goal || 'den Auftrag'
  const blocked = cleanText(contract.blockedReason) || cleanText(job.result?.error) || outcome.detail || goal
  const missing = cleanText(contract.missingInput) || outcome.detail || goal
  const reason = cleanText(contract.reason)
  const finding = firstFinding(contract)
  const openTasks = (Array.isArray(board.openTasks) ? board.openTasks : []).map(cleanText).filter(Boolean)
  const knownIssues = (Array.isArray(board.knownIssues) ? board.knownIssues : []).map(cleanText).filter(Boolean)
  const handoff = cleanText(board.handoff)
  const out = []
  const add = (id, label, text) => {
    if (out.length >= 3 || out.some((entry) => entry.id === id)) return
    out.push(suggestion(id, label, text))
  }
  if (outcome.key === 'done' || outcome.key === 'done_warn') {
    const issues = [...openTasks, ...knownIssues].slice(0, 2).join('; ')
    add('review', 'Ergebnis pruefen lassen', `Bitte pruefe das Ergebnis kritisch auf Luecken: ${summary}${issues ? ` Offene Punkte: ${issues}.` : ''}`)
    add('next', 'Weiterbauen', handoff
      ? `Baue auf dem Ergebnis auf. Uebergabe: ${handoff}`
      : `Baue auf dem Ergebnis auf und setze den naechsten Schritt um: ${openTasks[0] || summary}`)
    add('context', 'Kontext sammeln', `Sammle zuerst weiteren Kontext fuer: ${goal || summary}`)
  } else if (outcome.key === 'blocked') {
    add('unblock', 'Blocker aufloesen', `Der Auftrag ist blockiert: ${blocked}. Bitte finde die Ursache und loese den Blocker auf.`)
    if (finding) {
      add('finding', 'Finding beheben', `Behebe zuerst das Finding: ${finding.problem}${finding.correction ? ` – Korrektur: ${finding.correction}` : ''}`)
    } else {
      add('context', 'Kontext sammeln', `Sammle den fehlenden Kontext fuer den blockierten Auftrag: ${goal || blocked}`)
    }
    add('replan', 'Neu planen', `Plane den blockierten Auftrag mit angepasstem Ziel neu, damit der Blocker entfaellt: ${blocked}`)
  } else if (outcome.key === 'partial') {
    add('missing', 'Fehlende Eingabe liefern', `Es fehlt noch: ${missing}. Bitte liefere die fehlende Eingabe nach und fahre dann fort.`)
    add('context', 'Kontext sammeln', `Sammle den fehlenden Kontext fuer: ${goal || summary}`)
    add('replan', 'Neu planen', `Plane den Auftrag mit dem vorhandenen Zwischenstand neu: ${summary}`)
  } else {
    add('retry', 'Erneut versuchen', `Der Lauf ist gescheitert (${reason || outcome.detail}). Bitte versuche es mit angepasstem Auftrag erneut: ${goal || summary}`)
    add('context', 'Kontext sammeln', `Sammle zuerst Kontext, bevor der gescheiterte Auftrag neu laeuft: ${goal || summary}`)
    add('replan', 'Neu planen', `Plane den gescheiterten Auftrag neu und benenne das kleinste pruefbare Ziel: ${goal || summary}`)
  }
  return out
}

// Klarer Status fuer die Thread-Karte: der letzte verlinkte Job entscheidet,
// solange er beendet ist; laufende oder fehlende Jobs liefern kein Badge.
export function threadOutcomeBadge(thread, jobs = []) {
  const messages = Array.isArray(thread?.messages) ? thread.messages : []
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const job = findJobForMessage(messages[index], jobs)
    const outcome = chatJobOutcome(job)
    if (outcome?.terminal) return outcome
  }
  return null
}

export function isTerminalChatState(state) {
  return TERMINAL_STATES.has(cleanText(state))
}
