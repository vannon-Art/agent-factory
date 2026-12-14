// Budget des Turns: was in den Prompt passt, was gekuerzt wird und was als
// eigene User-Message nachkommt. Reihenfolge und Abbruch (context_overflow)
// sind aus `runJob` uebernommen, nur in Schritte geteilt.
import { trace } from '../../trace.mjs'
import { emitEvent, emitStage } from '../../events/emit.mjs'
import { missionContextForJob } from '../../mission.mjs'
import { contextSectionsForPrompt, recordContextSections } from '../../analytics/context-gamma.mjs'
import { MANAGER_ROLES } from '../../domain/hierarchy.mjs'
import { delegationHandoff, renderHandoff, resumeNote, inboxRows, inboxTextFrom } from '../manager.mjs'
import { lastRunNote } from '../../last-run.mjs'
import { fitPromptText, directChildren } from '../prompt.mjs'
import { buildTurnPrompt } from './context.mjs'
import { releaseTurnRoute } from './route.mjs'

export async function assembleTurnPrompt(turn) {
  await buildTurnPrompt(turn)
  await planTurnBudget(turn)
  await enforceTurnBudget(turn)
  await buildTurnMessages(turn)
}

async function planTurnBudget(turn) {
  const { job, model } = turn
  // Resume-Bericht und Nutzernachrichten liegen im selben Budget. Frueher lief
  // die Overflow-Pruefung davor und der Bericht kam ungeprueft obendrauf.
  turn.remaining = Math.max(0, turn.hardLimit - turn.systemBytes - turn.prompt.bytes)
  turn.missionCtx = missionContextForJob(job.id)
  // Kontextguete messbar machen: kritische Abschnitte im fertigen Prompt
  // verorten (Position, Formatflags) und fuer die Telemetrie dieses Jobs
  // ablegen. Mechanisch, ohne Modell; ein Abschnitt, der nicht im Prompt steht,
  // wird als fehlend gezaehlt statt an einer Wunschposition verbucht.
  const contextSections = contextSectionsForPrompt({
    task: job.task || '',
    goal: turn.missionCtx?.goal || '',
    acceptance: job.acceptance || '',
    promptText: `${turn.systemContent}\n${turn.prompt.text}`,
    provider: model?.provider || '',
  })
  job.contextSections = contextSections
  recordContextSections(job.id, contextSections)
  planInbox(turn)
  await planHandoff(turn)
  await planResume(turn)
  await planLastRun(turn)
}

// Der letzte Lauf zu diesem Auftrag ist Startwissen, keine Fortsetzung: der
// Agent bekommt Versuche, Abbruchgrund und beruehrte Dateien, bevor er den
// ersten Schritt macht. Fehlt der Lauf, steht das da — mit Grund.
async function planLastRun(turn) {
  const { job, remaining } = turn
  const note = lastRunNote(job)
  turn.lastRunText = null
  const reserve = turn.inboxBytes + Buffer.byteLength(turn.resumeText || '', 'utf8') + 200
  const room = Math.max(0, remaining - reserve)
  if (room < 160) {
    await trace('job.last_run_skipped', { jobId: job.id, role: job.role, grund: 'kontextbudget', room })
    return
  }
  turn.lastRunText = fitPromptText(note.text, Math.min(room, 6000)).text
  await trace('job.last_run_context', {
    jobId: job.id,
    role: job.role,
    verfuegbar: note.available,
    grund: note.reason,
    versuche: note.attempts,
    zeichen: turn.lastRunText.length,
  })
}

// Noch nicht konsumieren: erst wenn ein Modellaufruf wirklich stattgefunden
// hat, gilt die Nachricht als zugestellt. Sonst ist sie bei context_overflow
// oder route_failed weg, ohne je gelesen worden zu sein.
function planInbox(turn) {
  const { job, remaining } = turn
  const inboxPendingRows = remaining > 400 ? inboxRows(job.id) : []
  // Ein Besitzer fuer den Lebenszyklus: was hier zugestellt wird, darf der
  // Schritt-Hook nicht ein zweites Mal anhaengen.
  turn.inboxPendingRows = inboxPendingRows
  turn.inboxDeliveredIds = new Set(inboxPendingRows.map((row) => row.id))
  const inboxText = inboxPendingRows.length ? inboxTextFrom(inboxPendingRows) : null
  turn.inboxFitted = inboxText
    ? fitPromptText(inboxText, Math.max(200, Math.floor(remaining * 0.6)))
    : null
  turn.inboxBytes = Buffer.byteLength(turn.inboxFitted?.text || '', 'utf8')
  turn.reportBudget = Math.max(0, remaining - turn.inboxBytes - 900)
}

// Der Handoff-Envelope entsteht fuer jede Manager-Runde, nicht erst im
// Resume-Fall: die Stufe ist damit auch im ersten Lauf messbar, und der
// Envelope ist die Quelle, aus der resumeNote() spaeter rendert.
async function planHandoff(turn) {
  const { job } = turn
  turn.handoffBundle = null
  if (!MANAGER_ROLES.has(job.role)) return
  const handoffStarted = performance.now()
  turn.handoffBundle = delegationHandoff(job.id, Math.max(0, turn.reportBudget))
  emitStage('handoff', performance.now() - handoffStarted, {
    jobId: job.id, sessionId: job.sessionId || null, role: job.role,
    extra: { entries: turn.handoffBundle.entries.length, omitted: turn.handoffBundle.omitted.length, version: turn.handoffBundle.version },
  })
}

async function planResume(turn) {
  const { job, previousWait, reportBudget, remaining } = turn
  turn.resumeText = null
  if (!previousWait) return
  if (reportBudget > 400) {
    // Der Handoff entsteht strukturiert in der Runtime und wird erst hier
    // fuer den Prompt gerendert. Derselbe Envelope traegt Status, Version,
    // Referenz und Evidenz; der Text ist Darstellung, keine Quelle.
    const handoff = turn.handoffBundle || delegationHandoff(job.id, reportBudget)
    emitEvent('handoff.prepared', {
      jobId: job.id,
      version: handoff.version,
      entries: handoff.entries.length,
      omitted: handoff.omitted.length,
      refs: handoff.entries.map((entry) => entry.resultRef),
    }, { correlationId: job.mission_id || job.id })
    turn.resumeText = fitPromptText(
      resumeNote(Number(previousWait.rounds) || 0, renderHandoff(handoff), turn.missionCtx),
      reportBudget,
    ).text
  } else if (remaining > 200) {
    turn.resumeText = `DELEGATIONS-RUNDE ${Number(previousWait.rounds) || 0}: Die Kind-Ergebnisse passen nicht ins Kontextbudget. Lies sie per read_job_result (auch tiefere Jobs deines Auftragsbaums), statt sie zu raten.`
  }
  if (!turn.resumeText) await trace('job.resume_skipped', { jobId: job.id, role: job.role, grund: 'kontextbudget', remaining })
}

async function enforceTurnBudget(turn) {
  const { job, systemBytes, prompt, hardLimit, resumeText, inboxBytes } = turn
  const lastRunBytes = Buffer.byteLength(turn.lastRunText || '', 'utf8')
  const used = systemBytes + prompt.bytes + Buffer.byteLength(resumeText || '', 'utf8') + inboxBytes + lastRunBytes
  if (used > hardLimit) {
    await trace('context.overflow', {
      jobId: job.id,
      systemBytes,
      promptBytes: prompt.bytes,
      resumeBytes: Buffer.byteLength(resumeText || '', 'utf8'),
      inboxBytes,
      lastRunBytes,
      limit: hardLimit,
    })
    releaseTurnRoute(turn)
    throw Object.assign(new Error('Kontextbudget kann nicht eingehalten werden'), { code: 'context_overflow' })
  }
  await trace('context.prompt', {
    jobId: job.id,
    sessionId: job.sessionId || null,
    bytes: prompt.bytes,
    systemBytes,
    totalBytes: used,
    limit: hardLimit,
    trimmed: prompt.trimmed,
    overflow: false,
    sessionBytes: turn.session?.bytes || 0,
    resumeBytes: Buffer.byteLength(resumeText || '', 'utf8'),
    inboxBytes,
    lastRunBytes,
  })
}

async function buildTurnMessages(turn) {
  const { job, prompt, resumeText, previousWait, missionCtx } = turn
  const messages = [
    { role: 'system', content: turn.systemContent },
    { role: 'user', content: prompt.text },
  ]
  // Der letzte Lauf steht direkt hinter dem Auftrag: er beschreibt den
  // vorherigen Versuch, nicht die aktuelle Korrektur.
  if (turn.lastRunText) messages.push({ role: 'user', content: turn.lastRunText })
  // Die Nutzerkorrektur steht vor dem Delegationsbericht. Nach 8000 Zeichen
  // Kind-Ergebnisse liest niemand mehr, was der Nutzer wollte.
  if (turn.inboxFitted) {
    messages.push({ role: 'user', content: turn.inboxFitted.text })
    await trace('job.inbox_delivered', {
      jobId: job.id,
      role: job.role,
      zeichen: turn.inboxFitted.text.length,
      gekuerzt: turn.inboxFitted.trimmed,
    })
  }
  if (resumeText) {
    messages.push({ role: 'user', content: resumeText })
    await trace('job.resume_context', {
      jobId: job.id,
      role: job.role,
      runde: Number(previousWait.rounds) || 0,
      kinder: directChildren(job.id).length,
      zeichen: resumeText.length,
      budget: turn.reportBudget,
      zielImPrompt: Boolean(missionCtx?.goal),
    })
  }
  turn.messages = messages
  turn.seenNotes = new Set()
  turn.seenApprovals = new Set(job.approvals || [])
}

function directChildCount(turn) {
  // Dieselbe Zahl wie `directChildren(job.id).length`; der Zaehler kommt aus
  // dem Handoff-Envelope, damit die Zeile keinen zweiten Lesepfad oeffnet.
  return turn.handoffBundle?.entries?.length || 0
}
