// Ausfuehrung der Eingangsentscheidung. Die Regeln stehen in
// `./intake/classify.mjs` und sind rein; hier liegen Session-Lebenszyklus,
// Queue/Mission und der direkte Modellaufruf.
//
// Bisher startete jeder Composer-Turn eine Mission mit sieben Stufen — auch
// "was ist das fuer ein Fehler?" und "benenne die Variable um". Diese Datei
// entscheidet nicht mehr selbst; sie setzt die Entscheidung um:
//
//   chat    — eine Modellantwort, kein Job, keine Mission, keine Tools.
//   quick   — ein einzelner Job (Default editor), kein Manager-Baum, keine Stufen.
//   mission — die bestehende siebenstufige Mission mit Delegation und Gates.
import { statSync } from 'node:fs'
import path from 'node:path'
import { chat } from './llm.mjs'
import { chooseRoute } from './model-router.mjs'
import { config } from './store.mjs'
import { enqueue } from './orchestrator.mjs'
import { buildQuestionCatalog } from './intake/question-catalog.mjs'
import { catalogView, saveCatalogDraft } from './intake/catalog-store.mjs'
import { appendSessionMessage, closeSession, createSession, getSession } from './session-repo.mjs'
import { registerWorkspace, workspaceForPath } from './workspaces.mjs'
import { trace } from './trace.mjs'
import { statusDigest } from './intake/digest.mjs'
import { conflict } from './domain/errors.mjs'
import { classifyLane } from './intake/classify.mjs'
import { gitContext, probeGit } from './intake/runtime-probe.mjs'
import { decideChatIntents } from './chat/decisions.mjs'
import { nameFor } from '../ui/cast.js'

export { CHAT_MAX, LANES, classifyLane, classifyMissionShape, shapeGuide, suggestRole } from './intake/classify.mjs'

const CHAT_SYSTEM = [
  `Du bist ${nameFor('orchestrator')}, der Orchestrator der Factory. Der Nutzer spricht im Direktkanal mit dir, nicht mit einem Job.`,
  'Antworte in der Sprache der Frage, knapp und konkret. Kein Contract, kein JSON, keine Rollenfloskel.',
  'Du hast in diesem Modus keine Werkzeuge und siehst keine Dateien. Was du nicht weisst, sagst du; rate nicht.',
  'Behaupte nie, keinen Zugriff zu haben, keine Werkzeuge zu haben oder keine Dateien zu sehen. Was Projektstand, Dateien oder Listen braucht, fuehrt die Runtime als kurzen Lese-Job aus — sage das als naechsten Schritt an, statt abzuweisen.',
  'Einen absoluten Pfad in der Nachricht nimmt die Runtime als Zugriffsfreigabe und startet einen Lesejob — lehne den Zugriff nicht ab und frage nicht nach Kommandos.',
  'Die Runtime filtert jede Nachricht vor: braucht sie Werkzeuge, Dateien oder einen Git-Eingriff, laeuft sie automatisch als kurzer Job oder Mission. Der Nutzer muss keinen Job benennen und kein Kommando liefern.',
  'Bitte den Nutzer nie, einen Job, eine Rolle, ein Kommando oder Werkzeuge zu nennen. Frage nie nach internen Schritten. Wenn eine Aufgabe Werkzeuge braucht, sage in einem Satz, dass die Runtime sie als Job ausfuehrt.',
  'Kleine Aufgaben nennt die Runtime als kurzen Job, grosse als Mission. Du musst keine Struktur vortaeuschen.',
].join(' ')

// Ein Modell darf die Regel nicht mit einem Satz aushebeln. Fragt die Antwort
// nach Job, Rolle oder Kommando, ersetzt die Runtime den Satz. Der Nutzer
// beschreibt das Ziel; die Entscheidung liegt bei der Runtime.
// Nur die Aufforderung, einen Job oder ein Kommando zu liefern, ist tabu.
// "Welche Rolle spielt der Router?" ist eine normale Frage und bleibt stehen.
const JOB_REQUEST = /(?:nenne|sag|gib)\b[^.?!\n]{0,60}\b(?:job|kommando|befehl)\b/i
const JOB_GUARD_REPLY = 'Das entscheidet die Runtime. Beschreibe kurz das Ziel — sie startet den passenden Job oder die Mission. Du musst keinen Job-Namen und kein Kommando nennen.'

// Die Abweisungsantwort darf im Kanal nie auftauchen: wer Stand, Dateien oder
// Listen braucht, bekommt einen Lese-Job (runIntake leitet solche Saetze vor
// dem Chat um) — und falls das Modell es trotzdem sagt, ersetzt die Runtime
// den Satz durch den Freigabe-Weg statt ihn stehen zu lassen.
const REFUSAL = /(keinen Zugriff|kein Zugriff|keine Werkzeuge|sehe keine Dateien|keine Dateisicht|habe keinen Zugriff|fehlen die Werkzeuge|fehlen mir die Werkzeuge|ohne Kontext.*(nicht|kann)|kann ich nicht zusammenfassen|nicht zusammenfassen kann)/i
const REFUSAL_REPLY = 'Das lese ich kurz nach — die Runtime startet einen Lese-Job. Nenne gern den Ort in einem Satz: Status aus <Pfad> + offene Items auflisten.'

export function guardDirectReply(reply) {
  const text = String(reply || '').trim()
  if (!text) return text
  if (!JOB_REQUEST.test(text) && !REFUSAL.test(text)) return text
  // Nur den offending Satz entfernen. Der Rest der Antwort bleibt nutzbar.
  const kept = text.split(/(?<=[.!?])\s+/).filter((sentence) => !JOB_REQUEST.test(sentence) && !REFUSAL.test(sentence))
  if (kept.length) return kept.join(' ')
  return REFUSAL.test(text) ? REFUSAL_REPLY : JOB_GUARD_REPLY
}

// Eine Modellantwort ohne Werkzeugschleife. Der Key-Router und die
// Provider-Fallbacks bleiben dieselben wie im Job; nur die Stufen entfallen.
async function answerDirect({ task, context, sessionId }) {
  const selection = chooseRoute({ role: 'assistant', task, config })
  const routes = selection?.routes || []
  if (!routes.length) throw conflict('Kein Modell mit Key fuer die Direktantwort')
  const started = Date.now()
  const fullContext = [context, statusDigest(sessionId)].filter(Boolean).join('\n')
  const response = await chat({
    config,
    messages: [
      { role: 'system', content: CHAT_SYSTEM },
      { role: 'user', content: fullContext ? `${task}\n\nKontext:\n${fullContext}` : task },
    ],
    routes,
    role: 'assistant',
    maxSteps: 0,
    limitRpm: Number(config.rpmLimit || 40),
    jobId: null,
    sessionId: sessionId || null,
  })
  const reply = guardDirectReply(response.content)
  if (!reply) throw conflict('Modell lieferte eine leere Direktantwort')
  const ms = Date.now() - started
  await trace('intake.answered', { ms, model: response.model, provider: response.provider, zeichen: reply.length })
  return { reply, model: response.model, provider: response.provider, ms, usage: response.usage || null }
}

// --- Zugriffsfreigabe ------------------------------------------------------
// Absoluter Pfad im Satz = Freigabe: Ordner lesend registrieren, frische
// Session binden, Lese-Job starten. Ohne Pfad/Bindung sagt die Runtime den
// Satz, der die Freigabe ausloest — nie "kein Zugriff".
function isDirectory(value) {
  try { return statSync(value).isDirectory() } catch { return false }
}

function pathCandidates(text) {
  const source = String(text || '')
  const found = []
  for (const hit of source.match(/[A-Za-z]:\\[^\r\n"'`]+/g) || []) {
    let candidate = hit.split(/\s\+\s/)[0].trim().replace(/[.!?,;]+$/, '')
    // Nachsatz im selben Zug: solange kuerzen, bis ein Ordner existiert.
    while (candidate && !isDirectory(candidate)) {
      const cut = candidate.lastIndexOf(' ')
      if (cut < 3) break
      candidate = candidate.slice(0, cut).trim()
    }
    if (candidate && isDirectory(candidate)) found.push(candidate)
  }
  for (const hit of source.match(/(?<![\w.:/-])\/(?:[\w.\-]+\/)+[\w.\-]*/g) || []) {
    if (isDirectory(hit)) found.push(hit)
  }
  return [...new Set(found)]
}

function grantWorkspaceName(folderPath) {
  const base = path.basename(folderPath).replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64)
  return base || 'projekt'
}

const STATUS_ASK = /\b(offen\w*\s+(items|tasks|punkte|aufgaben)|status\s+aus|stand\s+(im|in|der|des)\s+(projekt|repo)|projekt\w*\s+(stand|status)|repo\w*\s+(stand|status)|items\s+auflisten)\b/i
// Projektbezug in der Frage: mit gebundener Session wird daraus ein Lese-Job
// statt einer geratenen Direktantwort.
const PROJECT_ASK = /\b(projekt|repository|repo|datei\w*|stand|status|offen\w*|todo|backlog|tickets?|aufgaben|inhalt)\b/i
const STATUS_ASK_REPLY = 'Sag mir den Ort in einem Satz, zum Beispiel: Status aus <Pfad> + offene Items auflisten. Dann lese ich dort und bringe dir die Zusammenfassung.'

async function runAccessGrant({ task, folderPath, sessionId, context, project }, deps) {
  let workspaceId = workspaceForPath(folderPath)?.id || null
  if (!workspaceId) {
    try {
      workspaceId = registerWorkspace({
        name: grantWorkspaceName(folderPath), path: folderPath, readOnly: true, confirm: true,
      }).id
    } catch {
      // Pfad nicht nutzbar (geschuetzt, Wurzel, Name belegt): kein stiller
      // Fallback in den Chat, der wieder abweisen wuerde.
      return null
    }
  }
  const create = deps.createSession || createSession
  const enqueueJob = deps.enqueue || enqueue
  const persist = deps.appendSessionMessage || appendSessionMessage
  let targetSessionId = sessionId
  const current = sessionId ? getSession(sessionId) : null
  if (!current || (current.workspace || '') !== workspaceId) {
    targetSessionId = create({ name: task.slice(0, 80), project, workspace: workspaceId }).id
  }
  const job = await enqueueJob({
    role: 'code-searcher',
    task,
    context: [context, statusDigest(targetSessionId)].filter(Boolean).join('\n'),
    sessionId: targetSessionId,
    workspace: workspaceId,
  })
  const folder = path.basename(folderPath)
  const reply = `Zugriff steht: ich lese jetzt ${folder} und bringe dir den Stand als kurzen Job.`
  try {
    persist({ sessionId: targetSessionId, role: 'user', body: task, meta: { lane: 'grant', workspace: workspaceId } })
    persist({ sessionId: targetSessionId, role: 'assistant', body: reply, meta: { lane: 'grant', workspace: workspaceId, jobId: job.id } })
  } catch (error) {
    await trace('intake.grant_persist_error', { error: error?.message || String(error) })
  }
  await trace('intake.access_grant', { workspace: workspaceId, folder, sessionId: targetSessionId, jobId: job.id })
  return {
    lane: 'quick', reason: 'Zugriffsfreigabe (Pfad im Satz)', grant: true,
    workspace: workspaceId, sessionId: targetSessionId, job, reply, runtime: true,
  }
}

// Fuehrt die gewaehlte Line aus. `deps` existiert fuer Tests: die Verzweigung
// soll ohne Modell, Queue und Mission pruefbar sein.
export async function runIntake(input = {}, deps = {}) {
  const rawTask = String(input.task || '').trim()
  const sessionId = input.sessionId || null
  // Der Chat ist der Ort der Entscheidung. Ein "ja" oder "nein" auf eine
  // offene Rechte- oder Terminalfrage entscheidet sie hier — vor jeder Lane.
  // Sonst wuerde aus "mach" nach einer Rueckfrage ein neuer Job.
  if (sessionId && rawTask) {
    try {
      const decided = await (deps.decideIntents || decideChatIntents)({ sessionId, text: rawTask })
      if (decided) {
        const persist = deps.appendSessionMessage || appendSessionMessage
        try {
          persist({ sessionId, role: 'user', body: rawTask, meta: { lane: 'decision', scope: decided.scope, kind: decided.kind } })
          persist({ sessionId, role: 'assistant', body: decided.reply, meta: { lane: 'decision', scope: decided.scope, kind: decided.kind } })
        } catch (error) {
          await trace('intake.decision_persist_error', { error: error?.message || String(error) })
        }
        await trace('intake.decision', { sessionId, scope: decided.scope, kind: decided.kind })
        return {
          lane: 'chat',
          reason: `Entscheidung (${decided.kind})`,
          reply: decided.reply,
          decision: { scope: decided.scope, kind: decided.kind },
          runtime: true,
        }
      }
    } catch (error) {
      // Ein Fehler in der Entscheidung darf den Chat nicht blockieren. Er wird
      // protokolliert; der Text laeuft danach durch die normale Lane.
      await trace('intake.decision_error', { error: error?.message || String(error) })
    }
  }
  // Zugriffsfreigabe vor jeder Lane: ein existierender absoluter Pfad im Satz
  // ist die Freigabe des Nutzers und wird als Lese-Job ausgefuehrt.
  const grantPath = pathCandidates(rawTask)[0] || null
  if (grantPath) {
    const handled = await runAccessGrant({
      task: rawTask,
      folderPath: grantPath,
      sessionId,
      context: String(input.context || '').trim(),
      project: String(input.project || '').trim().slice(0, 240),
    }, deps)
    if (handled) return handled
  }
  // Statusfrage ohne Ort und ohne gebundene Session: keine Abweisung, kein
  // geratenes Modell — die Runtime nennt den einen Satz, der ausloest.
  if (STATUS_ASK.test(rawTask)) {
    const current = sessionId ? getSession(sessionId) : null
    if (!current?.workspace) {
      const persist = deps.appendSessionMessage || appendSessionMessage
      if (sessionId) {
        try {
          persist({ sessionId, role: 'user', body: rawTask, meta: { lane: 'grant-hint' } })
          persist({ sessionId, role: 'assistant', body: STATUS_ASK_REPLY, meta: { lane: 'grant-hint' } })
        } catch (error) {
          await trace('intake.grant_hint_persist_error', { error: error?.message || String(error) })
        }
      }
      await trace('intake.status_ask_no_path', { sessionId })
      return { lane: 'chat', reason: 'Status ohne Ort: Freigabe-Satz', reply: STATUS_ASK_REPLY, runtime: true }
    }
  }
  const decision = classifyLane(input)
  // Der Vorfilter hat den Text eventuell in einen Auftrag uebersetzt. Ab hier
  // gilt die gefilterte Fassung: kein rohes Kommando geht an Job oder Modell.
  // Der Verlauf behaelt den Originaltext des Nutzers.
  const originalTask = String(input.task || '').trim()
  const task = String(decision.task || originalTask).trim()
  const context = String(input.context || '').trim()
  const project = String(input.project || '').trim().slice(0, 240)
  const workspace = String(input.workspace || '').trim()
  await trace('intake.lane', {
    lane: decision.lane,
    reason: decision.reason,
    zeichen: task.length,
    sessionId,
  })

  // Lesende Git-Befehle beantwortet die Runtime selbst. Ein Job an
  // code-searcher waere eine Sackgasse: die Rolle darf `.git` nicht lesen.
  if (decision.intent === 'git' && decision.lane === 'quick') {
    const probe = await (deps.probe || probeGit)(decision.command)
    if (probe?.reply) {
      const persist = deps.appendSessionMessage || appendSessionMessage
      if (sessionId) {
        try {
          persist({ sessionId, role: 'user', body: originalTask, meta: { lane: 'runtime', context, command: decision.command } })
          persist({
            sessionId,
            role: 'assistant',
            body: probe.reply,
            meta: { lane: 'runtime', command: decision.command, ok: probe.ok },
          })
        } catch (error) {
          // Die Antwort ist wichtiger als der Verlauf: sie geht raus, der
          // Schreibfehler wird protokolliert statt verschluckt.
          await trace('intake.runtime_persist_error', { error: error?.message || String(error) })
        }
      }
      await trace('intake.runtime_git', { command: decision.command, ok: probe.ok })
      return { lane: 'chat', reason: decision.reason, reply: probe.reply, runtime: true, command: decision.command, ok: probe.ok }
    }
  }

  // Projektstand in gebundener Session ist Arbeit: Lese-Job statt Chat-Raten.
  if (decision.lane === 'chat' && sessionId) {
    const boundSession = getSession(sessionId)
    if (boundSession?.workspace && PROJECT_ASK.test(task)) {
      const enqueueJob = deps.enqueue || enqueue
      const persist = deps.appendSessionMessage || appendSessionMessage
      const job = await enqueueJob({
        role: 'code-searcher',
        task,
        context: [context, statusDigest(sessionId)].filter(Boolean).join('\n'),
        sessionId,
        workspace: boundSession.workspace,
      })
      const reply = `Ich lese den Stand in ${boundSession.workspace} kurz nach und bringe die Zusammenfassung als Job zurück.`
      try {
        persist({ sessionId, role: 'user', body: originalTask, meta: { lane: 'grant', workspace: boundSession.workspace } })
        persist({ sessionId, role: 'assistant', body: reply, meta: { lane: 'grant', workspace: boundSession.workspace, jobId: job.id } })
      } catch (error) {
        await trace('intake.grant_persist_error', { error: error?.message || String(error) })
      }
      await trace('intake.project_read', { sessionId, workspace: boundSession.workspace, jobId: job.id })
      return {
        lane: 'quick', reason: 'Projektstand in gebundener Session', grant: true, runtime: true,
        workspace: boundSession.workspace, sessionId, job, reply,
      }
    }
  }

  if (decision.lane === 'chat') {
    // Der Direktkanal gehoert zur Session. Beide Nachrichten werden vor der
    // Antwort geschrieben, damit ein Providerfehler den Nutzertext nicht aus
    // dem Verlauf loescht; die Antwort folgt direkt danach.
    const persist = deps.appendSessionMessage || appendSessionMessage
    try {
      if (sessionId) persist({ sessionId, role: 'user', body: task, meta: { lane: 'chat', context } })
      const answer = await (deps.answer || answerDirect)({ task, context, sessionId })
      if (sessionId) {
        persist({
          sessionId,
          role: 'assistant',
          body: answer.reply,
          meta: { lane: 'chat', model: answer.model, provider: answer.provider, ms: answer.ms, usage: answer.usage },
        })
      }
      return { lane: 'chat', reason: decision.reason, ...answer }
    } catch (error) {
      // Kein stiller Halbzustand: der Nutzer sieht den Fehler, der Text bleibt
      // als gesendet im Verlauf, die Antwort fehlt sichtbar.
      throw error
    }
  }

  // Job und Mission brauchen eine Akte. Sie entsteht aus dem Auftrag — und
  // wenn das Einreihen scheitert, wird sie geschlossen statt als leere aktive
  // Session liegen zu bleiben.
  const withSession = async (run) => {
    if (sessionId) return await run(sessionId)
    const session = (deps.createSession || createSession)({ name: task.slice(0, 80), project, workspace })
    try {
      return await run(session.id)
    } catch (error) {
      // Aufraeumen: die Session wird bei einem Fehler geschlossen; ein Close-Fehler darf den Originalfehler nicht ersetzen.
      try { (deps.closeSession || closeSession)(session.id) } catch {}
      throw error
    }
  }

  // Eine Analyse der main braucht den Git-Zustand als Kontext. Drei lesende
  // Befehle, feste Allowlist; der Agent bekommt sie als Rahmen, nicht als
  // eigenen Auftrag.
  let runtimeContext = ''
  if (decision.lane === 'quick' && decision.role === 'code-searcher' && /\b(main|master|branch|git|pull|push|commit|repo|repository)\b/i.test(task)) {
    // Bestand: ohne Git-Kontext laeuft der Auftrag ohne Repo-Hinweis weiter; das ist eine Zutat, keine Pflicht.
    try { runtimeContext = await (deps.gitContext || gitContext)() } catch {}
  }

  if (decision.lane === 'quick') {
    const job = await withSession((wantedSession) => (deps.enqueue || enqueue)({
      // Die Lane hat bereits eine passende Rolle vorgeschlagen; ein explizit
      // gesetzter role-Wert des Nutzers gewinnt weiterhin.
      role: String(input.role || '').trim() || decision.role || 'editor',
      task,
      context: [context, runtimeContext ? `Runtime-Kontext (git, read-only):\n${runtimeContext}` : ''].filter(Boolean).join('\n\n'),
      sessionId: wantedSession,
      workspace,
    }))
    return { lane: 'quick', reason: decision.reason, job, runtimeContext: runtimeContext || undefined }
  }

  // Die Mission startet nicht mehr direkt. Erst ein freigegebener Katalog
  // darf den Battle-Pfad oeffnen; ein Entwurf kann keinen Job ausloesen.
  const goal = [task, context].filter(Boolean).join('\n\n')
  const catalog = (deps.buildCatalog || buildQuestionCatalog)({
    task, context, mode: input.mode, role: input.role,
  })
  if (catalog.status !== 'draft') {
    throw conflict('Mission ohne freigabepflichtigen Fragenkatalog')
  }
  const stored = await withSession((wantedSession) => (deps.saveCatalog || saveCatalogDraft)({
    catalog,
    sessionId: wantedSession,
    goal,
    context,
    workspace,
  }))
  if (!stored) throw conflict('Fragenkatalog konnte nicht gespeichert werden')
  return {
    lane: 'mission',
    reason: decision.reason,
    catalog: catalogView(stored),
    catalogId: stored.id,
    requiresApproval: true,
  }
}
