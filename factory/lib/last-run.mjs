// Der letzte Lauf zu einem Auftrag: Aufgabe, Rolle, Versuche, Endpunkt,
// Fehlerklasse, beruehrte Dateien, Ergebnis. EINE Lesefunktion fuer Route,
// MCP-Werkzeug und Prompt; drei Kopien waeren drei Wahrheiten.
//
// Was nicht belegt ist, wird nicht erfunden: fehlt der Lauf oder ist er halb
// geschrieben, sagt das Ergebnis `available: false` mit Grund. Der Prompt
// traegt genau diesen Satz, damit der Agent nicht mit Annahmen startet.
import { all, get } from './db.mjs'
import { TERMINAL_JOB_STATES } from './domain/transitions.mjs'
import { JOB_EXIT } from './job-exit.mjs'
import { RESUME_KIND } from './orchestrator/restart.mjs'

const TERMINAL = [...TERMINAL_JOB_STATES]
const MARKS = TERMINAL.map(() => '?').join(', ')
const MAX_FILES = 20
const MAX_RESULT = 600

// Exit-Code -> Klasse. Die Tabelle ist eine Anzeige der bestehenden Zuordnung
// (`job-exit.mjs`), keine zweite Buchhaltung: unbekannte Codes bleiben `unhandled`.
const EXIT_CLASS = {
  3: ['capacity', 'keine Kapazitaet: kein Schluessel oder alle gesperrt'],
  89: ['bad_request', 'Anfrage abgelehnt'],
  90: ['provider_unavailable', 'Provider nicht erreichbar'],
  91: ['key_rejected', 'Schluessel wurde abgewiesen'],
  92: ['blocked_before_start', 'vor dem Start blockiert'],
  93: ['context_overflow', 'Kontextbudget konnte nicht eingehalten werden'],
  94: ['route_exhausted', 'keine Route im Pool'],
  95: ['contract_invalid', 'Contract war ungueltig'],
  96: ['delegation_limit', 'Delegations- oder Rundenlimit'],
  97: ['job_error', 'Fehler im Job-Koerper'],
  98: ['cancelled', 'vom Nutzer abgebrochen'],
  99: ['unhandled', 'unbehandelter Fehler oder Absturz'],
}

export function classifyExit(exit) {
  const code = Number(exit)
  const entry = EXIT_CLASS[code]
  if (!entry) return { code: code || null, class: Number.isFinite(code) && code !== 0 ? 'unknown' : 'none', text: entry ? entry[1] : 'kein Exit-Code' }
  return { code, class: entry[0], text: entry[1] }
}

// Ein Fehlerbericht braucht Klasse und Grund, nicht nur den Exit-Code. Der Text
// kommt aus der Job-Zeile; die Klasse aus derselben Tabelle wie oben.
export function failureOf(row) {
  const state = String(row?.state || '')
  if (!row) return null
  if (state === 'cancelled' || Number(row.exit) === JOB_EXIT.cancelled) {
    return { code: JOB_EXIT.cancelled, class: 'cancelled', text: 'vom Nutzer abgebrochen' }
  }
  if (state === 'blocked') {
    return { code: Number(row.exit) || JOB_EXIT.blockedBeforeStart, class: 'blocked', text: 'vor dem Start blockiert' }
  }
  if (state === 'complete' || state === 'complete_with_errors' || state === 'retired') return null
  const classified = classifyExit(row.exit)
  return classified.code === null ? { code: null, class: 'unknown', text: 'Zustand ohne Exit-Code' } : classified
}

function contractOf(row) {
  if (!row?.contract) return null
  try {
    const parsed = JSON.parse(String(row.contract))
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    // Ein halb geschriebener Contract ist ein fehlender Beleg, kein Grund zu raten.
    return null
  }
}

// Beruehrte Dateien sind Evidenz, nicht Absicht: nur was im Contract steht,
// zaehlt. `datei:zeile` wird auf den Pfad gekuerzt, Duplikate fallen weg.
export function filesFromContract(contract) {
  const files = []
  const seen = new Set()
  const add = (value) => {
    const text = typeof value === 'string' ? value : (value?.file || value?.path || '')
    const path = String(text).trim().split(':')[0]
    if (!path || seen.has(path)) return
    seen.add(path)
    files.push(path.slice(0, 300))
  }
  const evidence = Array.isArray(contract?.evidence) ? contract.evidence : []
  for (const item of evidence) add(item)
  const listed = Array.isArray(contract?.files) ? contract.files : []
  for (const item of listed) add(item)
  return files.slice(0, MAX_FILES)
}

function resultOf(row, contract) {
  if (contract?.summary) return String(contract.summary).slice(0, MAX_RESULT)
  const preview = String(row?.result_preview || row?.result || '').trim()
  return preview ? preview.slice(0, MAX_RESULT) : ''
}

// Die letzte Spur des Jobs im Ereignisstrom: dort steht, an welcher Stelle er
// stehen blieb (`context.overflow`, `routing.retry_abort`, `job.end`, ...).
function lastTraces(jobId) {
  const rows = all(
    `SELECT type, at FROM events WHERE data LIKE ? ORDER BY seq DESC LIMIT 5`,
    `%"jobId":"${String(jobId).replaceAll('"', '')}"%`,
  )
  return rows.map((row) => ({ type: row.type, at: row.at }))
}

function resumeRuns(jobId) {
  const rows = all(
    `SELECT action, cause, result, at FROM recoveries
      WHERE kind = ? AND ref_id = ? ORDER BY at ASC`,
    RESUME_KIND,
    jobId,
  )
  return rows.map((row) => ({ action: row.action, cause: row.cause, result: row.result, at: row.at }))
}

function intentKey(row) {
  return {
    role: String(row.role || ''),
    task: String(row.task || ''),
    workspace: String(row.workspace || ''),
  }
}

// Derselbe Auftrag, nicht dieselbe Zeile: Rolle, Aufgabe und Workspace. Ein
// Retry mit gleichem Text in einem anderen Workspace ist ein anderer Auftrag.
function sameIntentRows(job) {
  const key = intentKey(job)
  if (!key.role || !key.task) return []
  return all(
    `SELECT * FROM jobs
      WHERE id <> ? AND role = ? AND task = ?
        AND COALESCE(workspace, '') = ?
        AND state IN (${MARKS})
      ORDER BY COALESCE(finished_at, created_at) DESC`,
    job.id,
    key.role,
    key.task,
    key.workspace,
    ...TERMINAL,
  )
}

function stamp(row) {
  return Date.parse(row.finished_at || row.started_at || row.created_at || '') || 0
}

function newest(candidates) {
  let best = null
  for (const candidate of candidates) {
    if (!candidate) continue
    // Bei gleichem Zeitstempel gewinnt der zuerst genannte Beleg: der
    // `replaces_job_id`-Vorgaenger steht vor der breiteren Absichtssuche.
    if (!best || stamp(candidate.row) > stamp(best.row)) best = candidate
  }
  return best
}

// Ein eigener fortgesetzter Lauf ist nicht terminal (er steht wieder in der
// Queue) und hat kein `finished_at`. Fuer ihn gelten Startzeit und Aufgabe als
// Beleg, nicht die Endzeit eines Laufs, den es nicht mehr gibt.
function unreadableProblems(row, source) {
  const problems = []
  if (source === 'own_attempt') {
    if (!row.started_at) problems.push('started_at fehlt')
  } else {
    if (!TERMINAL_JOB_STATES.has(String(row.state || ''))) problems.push(`Zustand ${row.state || 'leer'} ist nicht terminal`)
    if (!row.finished_at) problems.push('finished_at fehlt')
  }
  if (!String(row.task || '').trim()) problems.push('Aufgabe fehlt')
  if (!String(row.role || '').trim()) problems.push('Rolle fehlt')
  return problems
}

function attemptsFor(job, source) {
  if (source === 'own_attempt') return Math.max(1, resumeRuns(job.id).filter((run) => run.action.startsWith('resume')).length)
  return sameIntentRows(job).length
}

function missing(jobId, reason, attempts = 0, problems = []) {
  return {
    available: false,
    jobId,
    reason,
    attempts,
    problems,
    text: [
      'LETZTER LAUF ZU DIESEM AUFTRAG',
      `Kein lesbarer vorheriger Lauf (Grund: ${reason}${problems.length ? `; ${problems.join('; ')}` : ''}).`,
      'Beginne ohne Annahmen. Behandle fruehere Ergebnisse als unbekannt, nicht als "nichts passiert".',
    ].join('\n'),
  }
}

export function renderLastRun(run) {
  if (!run?.available) return run?.text || missing(run?.jobId || null, run?.reason || 'unbekannt').text
  const exit = run.exit === null || run.exit === undefined ? '' : ` (Exit ${run.exit})`
  const failure = run.failure ? `${run.failure.code ?? 'ohne Code'} — ${run.failure.text}` : 'kein Fehler klassifiziert'
  const message = run.errorMessage ? `\nFehlermeldung: ${run.errorMessage}` : ''
  const trace = run.traces?.length ? run.traces.map((entry) => entry.type).join(' < ') : 'unbekannt'
  return [
    'LETZTER LAUF ZU DIESEM AUFTRAG',
    `Job: ${run.previousJobId} · Rolle: ${run.role} · Zustand: ${run.state}${exit}`,
    `Versuche bisher: ${run.attempts}`,
    `Ende: ${run.endedAt || 'unbekannt'} · Phase: ${run.phase}`,
    `Letzte Spur: ${trace}`,
    `Grund: ${failure}${message}`,
    `Beruehrte Dateien: ${run.files.length ? run.files.join(', ') : 'keine belegt'}`,
    `Ergebnis (Auszug): ${run.result || 'leer'}`,
    `Wiederaufnahmen: ${run.resumeRuns.length}`,
    'Das ist ein Bericht, keine Fortsetzung. Pruefe ihn, bevor du denselben Weg noch einmal gehst.',
  ].join('\n')
}

export function lastRunForJob(jobId) {
  const id = String(jobId || '').trim()
  const job = get('SELECT * FROM jobs WHERE id = ?', id)
  if (!job) return missing(id, 'job_missing')
  const candidates = []
  if (job.replaces_job_id) {
    const replaced = get('SELECT * FROM jobs WHERE id = ?', job.replaces_job_id)
    if (replaced) candidates.push({ row: replaced, source: 'replaces' })
  }
  for (const row of sameIntentRows(job)) {
    candidates.push({ row, source: 'same_intent' })
  }
  // Ein selbst fortgesetzter Job ist sein eigener vorheriger Lauf: die Zeile
  // behaelt Startzeit und Fehler des abgebrochenen Versuchs.
  if (job.started_at && !TERMINAL_JOB_STATES.has(String(job.state || ''))) {
    candidates.push({ row: job, source: 'own_attempt' })
  }
  const chosen = newest(candidates)
  if (!chosen) return missing(id, 'no_previous_run')
  const problems = unreadableProblems(chosen.row, chosen.source)
  const attempts = attemptsFor(job, chosen.source)
  if (problems.length) return missing(id, 'last_run_unreadable', attempts, problems)
  const contract = contractOf(chosen.row)
  const recoveries = resumeRuns(job.id)
  const run = {
    available: true,
    jobId: id,
    previousJobId: chosen.row.id,
    source: chosen.source,
    attempts,
    role: chosen.row.role,
    task: chosen.row.task,
    state: chosen.row.state,
    status: chosen.row.status || chosen.row.state,
    exit: chosen.row.exit ?? null,
    errorMessage: String(chosen.row.error || '').slice(0, 400),
    failure: failureOf(chosen.row),
    phase: chosen.row.started_at ? 'exchange' : 'setup',
    startedAt: chosen.row.started_at || null,
    endedAt: chosen.row.finished_at || null,
    files: filesFromContract(contract),
    result: resultOf(chosen.row, contract),
    traces: lastTraces(chosen.row.id),
    resumeRuns: recoveries,
  }
  run.text = renderLastRun(run)
  return run
}

// Der Prompt-Block. Immer ein Text: "kein Lauf" ist auch eine Auskunft, die der
// Agent braucht, und darf nicht als fehlender Abschnitt verschwinden.
export function lastRunNote(job) {
  const run = lastRunForJob(job?.id)
  return { available: run.available, reason: run.reason || null, attempts: run.attempts || 0, text: run.text }
}
