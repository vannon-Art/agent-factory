// Einreihung: die eine Stelle, an der ein Job eine Zeile bekommt.
//
// Der Worker-Pool, der Lauf und die dynamischen Rollen gehoeren dem
// Orchestrator. Damit hier kein Zyklus zurueck entsteht, kommen genau diese
// drei Dinge als Hook herein: `pump`, `runId`, `dynamicRoles`. Der Orchestrator
// konfiguriert sie einmal beim Laden; ohne Konfiguration reiht die Queue ein,
// startet aber nichts — das ist Absicht und nicht still, der einzige Importeur
// ist der Orchestrator.
import { get, run, tx, withGlobal, withWorkspace } from './db.mjs'
import { newId, nowIso } from './store.mjs'
import { trace } from './trace.mjs'
import { listRoles } from './roles.mjs'
import { assertSessionActive, boundWorkspace } from './session-repo.mjs'
import { workspaceOfSession } from './session/store-resolve.mjs'
import { getWorkspace } from './workspaces.mjs'
import { findRepo, repoById } from './github/store.mjs'
import { resolveRepoBinding, requireRepoById } from './github/resolve-repo.mjs'
import { jobShapeProblem } from './domain/job-input.mjs'
import { MANAGER_ROLES, WRITE_ROLES } from './domain/hierarchy.mjs'

const runtime = {
  pump: () => {},
  runId: () => null,
  dynamicRoles: () => ({}),
}

export function configureJobQueue(hooks = {}) {
  if (typeof hooks.pump === 'function') runtime.pump = hooks.pump
  if (typeof hooks.runId === 'function') runtime.runId = hooks.runId
  if (typeof hooks.dynamicRoles === 'function') runtime.dynamicRoles = hooks.dynamicRoles
  return runtime
}

// Die erlaubten Job-Arten. Vorher kollabierte alles ausser skill_outjob und
// legacy_system auf 'work'; ein team_meeting waere damit unsichtbar gewesen.
// Die Liste ist die eine Wahrheit fuer die Einreihung, nicht ein Enum in der DB.
const JOB_KINDS = new Set(['work', 'skill_outjob', 'legacy_system', 'team_meeting'])

function queuedJob({ id = null, role, task, context = '', model, threadId = null, approvals = [], sessionId = null, parentId = null, workspace = '', replacesJobId = null, missionId = null, revision = null, acceptance = '', dedupeKey = null, batchId = null, jobKind = null, job_kind = null, targetAgentKey = null, target_agent_key = null, sourceJobId = null, skillOutjob = null, priority = 0, repo = null, repoId = null, repo_id = null }) {
  // HTTP und interne Aufrufer benutzen beide Schreibweisen. Normalisieren
  // genau hier, damit Pruefung und Insert nie verschiedene Ziele sehen.
  const cleanKind = String(jobKind ?? job_kind ?? 'work')
  const cleanTarget = String(targetAgentKey ?? target_agent_key ?? '').trim()
  // Die Rolle wird genau hier normalisiert. Eine Tuerpruefung mit trim und ein
  // ungetrimmter Insert waeren zwei Wahrheiten; ' editor ' stirbt sonst erst
  // beim Laden des Rollenprofils.
  const cleanRole = String(role || '').trim()
  // Prioritaet ist setzbar (Audit): die Queue sortiert danach, also bekommt
  // die Einreihung das Feld statt des stillen Default 0. Begrenzt, damit ein
  // Ausreisser die ganze Welle nicht blockiert.
  const cleanPriority = Math.max(-100, Math.min(100, Math.trunc(Number(priority) || 0)))
  if (!cleanRole || !task) throw Object.assign(new Error('role und task sind Pflicht'), { code: 'bad_request' })
  let cleanWorkspace = ''
  let sessionSkillOutjob = false
  if (sessionId) {
    const session = assertSessionActive(sessionId, {
      missingCode: 'bad_request',
      missingMessage: 'Session unbekannt',
      inactiveCode: 'bad_request',
      closedMessage: 'Session ist geschlossen',
      archivedMessage: 'Session ist geschlossen',
    })
    sessionSkillOutjob = Boolean(session.skillOutjob)
    // Eine Session ist die Bindung. Ein Job darf sie nicht nachtraeglich auf
    // einen anderen Workspace umbiegen; auch ein leerer Session-Workspace ist
    // /project und kein Freibrief fuer einen stillen Fallback.
    cleanWorkspace = boundWorkspace(session, workspace)
  } else if (workspace) {
    cleanWorkspace = getWorkspace(workspace).id
  }
  // Repo-Direktbindung: der einfache Nutzerweg auf einen verbundenen
  // GitHub-Klon. Die Klone liegen unter factory/data und sind als Workspace
  // geschuetzt — ohne diese Bindung muesste der Nutzer sie registrieren,
  // was der Guard zu Recht verweigert. Die Bindung wird hier aufgeloest und
  // als repo_id persistiert; der Turn leitet daraus Arbeitsbaum und
  // Schreibziel ab. Zwei Bindungen auf einmal (Session-Workspace oder eine
  // Mission mit anderem Repo) bleiben ein Fehler, keine stille Wahl.
  const repoInput = String(repo ?? repoId ?? repo_id ?? '').trim()
  let repoBound = null
  if (repoInput) {
    try {
      repoBound = repoInput.startsWith('repo-') ? repoById(repoInput) : findRepo(repoInput)
    } catch {
      repoBound = null
    }
    if (!repoBound) {
      repoBound = repoInput.startsWith('repo-')
        ? requireRepoById(repoInput)
        : findRepo(repoInput)
      if (!repoBound) throw Object.assign(new Error(`Repository nicht vorhanden oder nicht geklont: ${repoInput}`), { code: 'not_found', feld: 'repo' })
    }
    if (cleanWorkspace) {
      throw Object.assign(new Error('repo-Job braucht keine Workspace-Bindung; repo und workspace schliessen sich aus'), { code: 'bad_request', feld: 'repo' })
    }
    if (missionId) {
      const missionRepo = get('SELECT repo_id FROM missions WHERE id = ?', String(missionId).trim())?.repo_id
      if (missionRepo && missionRepo !== repoBound.id) {
        throw Object.assign(new Error('repo widerspricht der Repository-Bindung der Mission'), { code: 'bad_request', feld: 'repo' })
      }
    }
  }
  // Freigaben sind kein Freitext: nur die zwei bekannten Scopes, und
  // test-exec ausschliesslich fuer test-agent. Ein Client kann sich damit
  // keine Testausfuehrung selbst genehmigen.
  // 'edit' gilt nur fuer die Schreibrolle, test-exec nur fuer den test-agent:
  // ein Client kann sich weder Testausfuehrung noch Schreibfreigabe selbst
  // genehmigen, indem er sie beim Anlegen mitgibt.
  const freigaben = [...new Set((Array.isArray(approvals) ? approvals : [approvals]).map((item) => String(item || '').trim()).filter(Boolean))]
    .filter((scope) => scope === 'test'
      || (scope === 'test-exec' && cleanRole.toLowerCase() === 'test-agent')
      || (scope === 'edit' && WRITE_ROLES.has(cleanRole.toLowerCase())))
  // Auto-Freigabe im gebundenen Repo: Wer einen Job mit repo-Feld anlegt,
  // nennt den Klon ausdruecklich als Schreibziel. Die Freigabe gilt nur fuer
  // Schreibrollen (Filter oben) und nur in diesem Klon — der Guard prueft
  // den Pfad je Aufruf, die Freigabe oeffnet kein zweites Ziel.
  if (repoBound && WRITE_ROLES.has(cleanRole.toLowerCase()) && !freigaben.includes('edit')) {
    freigaben.push('edit')
  }
  // Auto-Freigabe im Workspace: ein ausdruecklich als schreibbar registrierter
  // Workspace (Env `|rw` oder Registry mit `confirmWritable`) ist die
  // Freigabe des Betreibers, nicht des Modells. Ein Editor-Job in genau diesem
  // Workspace bekommt `edit` daher automatisch; ein read-only Workspace oder
  // der Standardbaum nie. Rolle und Pfadgrenze bleiben unberuehrt.
  if (!freigaben.includes('edit') && cleanWorkspace && WRITE_ROLES.has(cleanRole.toLowerCase())) {
    try {
      const workspace = getWorkspace(cleanWorkspace)
      if (workspace && workspace.readOnly === false) freigaben.push('edit')
    // Kein Fehler verschlucken: ist der Workspace-Eintrag nicht lesbar, gibt es keine Auto-Freigabe
    } catch {
      // Workspace-Eintrag unlesbar: keine Auto-Freigabe, der Job laeuft ohne `edit`
    }
  }
  const job = {
    // Eine vom Aufrufer erzeugte ID ist keine zweite Wahrheit: der Missions-
    // Pfad schreibt sie vorab in mission_stages.job_id, damit ein Crash
    // zwischen Stage-Marker und Insert keinen unauffindbaren Job hinterlaesst.
    id: String(id || '').trim() || newId('job'),
    role: cleanRole,
    task,
    context,
    model: model || null,
    approvals: freigaben,
    priority: cleanPriority,
    sessionId: sessionId || null,
    workspace: cleanWorkspace || null,
    parentId: parentId || null,
    replacesJobId: replacesJobId || null,
    missionId: missionId || null,
    repoId: repoBound?.id || null,
    revision: revision === null || revision === undefined ? null : Number(revision),
    acceptance: String(acceptance || ''),
    // Vom Dispatch gesetzt: derselbe Auftrag unter demselben Parent bekommt
    // dieselbe Kennung. Der UNIQUE-Index `jobs_dedupe` ist die Durchsetzung,
    // nicht ein zweites SELECT im Handler.
    dedupeKey: dedupeKey ? String(dedupeKey).slice(0, 200) : null,
    // Ein Batch ist eine Adresse fuer "diese Welle", kein eigener Job-Zustand.
    batchId: batchId ? String(batchId) : null,
    jobKind: JOB_KINDS.has(cleanKind) ? cleanKind : 'work',
    targetAgentKey: cleanTarget || null,
    sourceJobId: sourceJobId ? String(sourceJobId) : null,
    // Ein Team-Meeting ist kein Skill-Outjob. Es darf die Session-Automatik
    // nicht erben, sonst startet nach dem Battle ein zweiter Lernjob.
    skillOutjob: cleanKind === 'skill_outjob' || cleanKind === 'team_meeting'
      ? 0
      : (skillOutjob === null || skillOutjob === undefined ? (sessionSkillOutjob ? 1 : 0) : (skillOutjob ? 1 : 0)),
    threadId,
    state: 'queued',
    createdAt: nowIso(),
  }
  if (job.targetAgentKey && job.jobKind !== 'legacy_system') {
    throw Object.assign(new Error('target_agent_key ist nur fuer legacy_system erlaubt'), { code: 'bad_request', feld: 'targetAgentKey' })
  }
  return job
}

// Ein Legacy-Ziel ist kein Freitext: der Key muss zu einer aktiven
// Legacy-Identitaet gehoeren und die Rolle muss passen. Ein Projektjob darf
// niemals einen Legacy-Agenten greifen.
function legacyTargetProblem(input = {}) {
  const key = String(input.targetAgentKey ?? input.target_agent_key ?? '').trim()
  const kind = String(input.jobKind ?? input.job_kind ?? 'work')
  const role = String(input.role || '').trim().toLowerCase()
  const legacyRole = role.startsWith('legacy-')
  if (!key) {
    if (kind === 'legacy_system' || legacyRole) {
      return { code: 'bad_request', text: 'targetAgentKey fehlt fuer Legacy-Systemjob', feld: 'targetAgentKey' }
    }
    return null
  }
  if (kind !== 'legacy_system') {
    return { code: 'bad_request', text: 'targetAgentKey ist nur fuer legacy_system erlaubt', feld: 'targetAgentKey' }
  }
  const target = withGlobal(() => get('SELECT agent_key, role, team, state FROM agents WHERE agent_key = ?', key))
  if (!target || target.team !== 'legacy') {
    return { code: 'bad_request', text: `Legacy-Ziel unbekannt: ${key}`, feld: 'targetAgentKey' }
  }
  if (target.state !== 'active') {
    return { code: 'bad_request', text: `Legacy-Ziel nicht aktiv: ${key}`, feld: 'targetAgentKey' }
  }
  if (target.role !== role) {
    return { code: 'bad_request', text: `Rolle ${role} passt nicht zu ${key} (${target.role})`, feld: 'role' }
  }
  return null
}

// Unbekannte Rollen kosten keinen Worker-Slot: sie werden vor der Transaktion
// abgewiesen, nicht erst beim Laden des Prompts.
async function ensureKnownRoles(list = []) {
  if (!list.length) return
  const known = new Set(await listRoles(runtime.dynamicRoles()))
  for (const input of list) {
    const role = String(input?.role || '').trim()
    if (role && !known.has(role)) {
      // Feldname an der Quelle: HTTP-Tuer und interne Aufrufer bekommen
      // dieselbe Fehlerform, statt sie in der Route zu duplizieren.
      throw Object.assign(new Error(`Rolle unbekannt: ${role}`), { code: 'bad_request', feld: 'role' })
    }
  }
}

// Ein Job, der zu einer Mission gehoert, traegt deren Revision. Ist sie nicht
// die aktuelle, ist der Auftrag veraltet und darf nicht erst im Worker
// auffallen. Die Regel sitzt an der Einreihung, nicht im Prompt.
function missionProblem(input = {}) {
  const missionId = String(input.missionId ?? input.mission_id ?? '').trim()
  if (!missionId) return null
  const mission = get('SELECT id, revision, acceptance FROM missions WHERE id = ?', missionId)
  if (!mission) return { code: 'bad_request', text: `Mission unbekannt: ${missionId}` }
  const current = Number(mission.revision) || 1
  const wanted = Number(input.revision ?? input.missionRevision)
  if (!Number.isInteger(wanted) || wanted <= 0) {
    return { code: 'bad_request', text: `Mission-Revision fehlt (Mission steht auf ${current})`, feld: 'revision' }
  }
  if (wanted !== current) {
    return { code: 'stale_revision', text: `Mission-Revision ${wanted} ist veraltet (aktuell ${current})`, feld: 'revision' }
  }
  const acceptance = String(input.acceptance ?? '').trim()
  const role = String(input.role || '').toLowerCase()
  // Der Stufenjob ist der delegierende Auftrag einer Mission. Ohne Abnahme
  // weiss der Manager nicht, wann er fertig ist — dann ist der Job unvollstaendig.
  // Die Bedingung haengt weiter an der Missions-Abnahme, weil `mission.acceptance`
  // heute leer startet (mission.mjs:145); sie feuert, sobald der Intake sie
  // fuellt. Die Laengenpruefung sitzt in `jobShapeProblem` und gilt fuer alle.
  const stageLevel = !input.parentId && !input.parent_id
  if (stageLevel && MANAGER_ROLES.has(role) && String(mission.acceptance || '').trim() && !acceptance) {
    return { code: 'bad_request', text: 'acceptance fehlt fuer delegierenden Missionsjob', feld: 'acceptance' }
  }
  return null
}

// Ein delegierender Auftrag braucht eine Abnahme. Vorher hing die Regel oben an
// `String(mission.acceptance || '').trim()` — und die Mission startet mit ''.
// Der Check konnte deshalb nie feuern: 0 von 448 Kindjobs hatten eine Abnahme.
// Jetzt gilt er fuer jeden Job mit Parent, unabhaengig von der Mission. Das ist
// die Hintertuer-Pruefung; `dispatch.mjs` weist den Fall schon vorher ab.
function acceptanceProblem(input = {}) {
  const role = String(input.role || '').trim().toLowerCase()
  if (!MANAGER_ROLES.has(role)) return null
  if (String(input.acceptance ?? '').trim()) return null
  const parentId = input.parentId ?? input.parent_id
  if (!parentId) return null
  return { code: 'bad_request', text: 'acceptance fehlt: delegierender Auftrag ohne Abnahmekriterium', feld: 'acceptance' }
}

export async function enqueueBatch(inputs = [], options = {}) {
  const list = Array.isArray(inputs) ? inputs : [inputs]
  await ensureKnownRoles(list)
  if (!list.length && !options.guard) return []
  // Repo-Bindung vor der Transaktion auflosen: ein fehlender Klon wird hier
  // geklont, nicht spaeter im laufenden Turn als „nicht verbunden" abgelehnt.
  const prepared = []
  for (const input of list) {
    const repo = await resolveRepoBinding(input)
    prepared.push(repo ? { ...input, repoId: repo.id, repo: null, repo_id: null } : input)
  }
  // Der optionale guard laeuft INNERHALB derselben BEGIN-IMMEDIATE-Transaktion
  // wie die Inserts. So bleiben Dedupe, Max-12-Pruefung und Schreiben atomar,
  // auch wenn zwei Manager-Tool-Calls gleichzeitig planen. Der guard validiert
  // und liefert die tatsaechlich einzufuegenden Eingaben; ein Fehler rollt
  // alles zurueck, auch bereits geplante Jobs.
  // Ein Batch gehoert zu genau einem Store: alle Eingaben muessen auf
  // denselben Workspace zeigen (Session-Bindung oder expliziter Eintrag).
  // Gemischte Batches wuerden eine Transaktion ueber zwei Dateien brauchen.
  const batchWorkspaces = new Set(list.map((input) => {
    const sid = input?.sessionId ?? input?.session_id ?? null
    if (sid) {
      const ws = workspaceOfSession(sid)
      return ws === null ? '' : ws
    }
    return String(input?.workspace || '')
  }))
  if (batchWorkspaces.size > 1) {
    throw Object.assign(new Error('Batch ueber mehrere Workspaces ist nicht erlaubt'), { code: 'bad_request', feld: 'workspace' })
  }
  // Guard-only batches (e.g. manager dispatch) start with no input rows. Keep
  // their transaction in the caller's store instead of silently switching to
  // the global database before the guard has materialized its inputs.
  const sessionWorkspace = options.sessionId ? workspaceOfSession(options.sessionId) : null
  const batchWorkspace = batchWorkspaces.size
    ? [...batchWorkspaces][0] || ''
    : String(options.workspace || sessionWorkspace || '')
  const jobs = withWorkspace(batchWorkspace, () => tx(() => {
    const finalInputs = options.guard ? options.guard() : prepared
    // Dieselben Caps wie an der HTTP-Tuer (domain/job-input.mjs). Mission,
    // Manager und Schwarm rufen hier vorbei an server.mjs — ohne diese Pruefung
    // ist nur die Tuer bewacht, nicht das Haus. Die Session-Existenz bleibt
    // Sache der Tuer: intern gibt es Mission-Sessions.
    for (const input of (Array.isArray(finalInputs) ? finalInputs : [finalInputs])) {
      // Ein Kind entsteht nur ueber dispatchJobs. Der Pfad validiert Parent,
      // Rolle, Abnahme, Dedupe und Max-12 in einer Transaktion; ein direkter
      // `parentId`-Insert umginge genau diese Pruefungen.
      const parentId = input?.parentId ?? input?.parent_id
      if (parentId && !options.allowChildren) {
        throw Object.assign(new Error('Kind-Jobs entstehen nur ueber dispatchJobs'), { code: 'bad_request', feld: 'parentId' })
      }
      const problem = jobShapeProblem(input)
      if (problem) throw Object.assign(new Error(problem.text), { code: 'bad_request', feld: problem.feld })
      const legacy = legacyTargetProblem(input)
      if (legacy) throw Object.assign(new Error(legacy.text), { code: legacy.code, feld: legacy.feld })
      // Missionsbindung und Revision sind Pflicht, nicht Empfehlung: sonst
      // laeuft Arbeit unter einer Revision, die niemand mehr abnimmt.
      const mission = missionProblem(input)
      if (mission) throw Object.assign(new Error(mission.text), { code: mission.code, feld: mission.feld })
      // Die Abnahme eines delegierten Auftrags ist keine Missionsfrage.
      const acceptance = acceptanceProblem(input)
      if (acceptance) throw Object.assign(new Error(acceptance.text), { code: acceptance.code, feld: acceptance.feld })
    }
    return enqueueBatchInTx(finalInputs)
  }))
  for (const job of jobs) await trace('job.queued', { jobId: job.id, role: job.role, threadId: job.threadId, parentId: job.parentId, workspace: job.workspace || null })
  // Job-Dispatch ist eine Routing-Entscheidung: der Auftrag verlaesst die
  // Buehne und geht ueber das Tor in die Hallen. Ohne diesen Eintrag wuerde
  // der Dispatch selbst unsichtbar bleiben, weil die Modellwahl erst im Turn
  // (und nur bei vorhandenem Schluessel) folgt.
  for (const job of jobs) await trace('routing.dispatch', { jobId: job.id, role: job.role, model: job.model, provider: null, batchId: job.batchId, parentId: job.parentId })
  runtime.pump()
  return jobs
}

// Nur fuer Aufrufer, die ihre eigene Transaktion bereits halten. Diese Funktion
// validiert und schreibt synchron; sie darf nicht ausserhalb von tx() laufen.
function enqueueBatchInTx(inputs = []) {
  const list = Array.isArray(inputs) ? inputs : [inputs]
  // Eine Welle bekommt eine Adresse. Gemischte Missionen/Revisionen sind kein
  // Batch: dann bleibt die Zeile ohne Bindung, statt eine falsche zu behaupten.
  const missionId = list[0]?.missionId || null
  const revision = list[0]?.revision ?? null
  const uniform = list.every((input) => (input?.missionId || null) === missionId
    && (input?.revision ?? null) === revision)
  const batchId = list.length ? newId('batch') : null
  if (batchId) {
    run(
      'INSERT INTO batches(id, mission_id, revision, state, created_at) VALUES (?, ?, ?, ?, ?)',
      batchId,
      uniform ? missionId : null,
      uniform ? revision : null,
      'open',
      nowIso(),
    )
  }
  const jobs = list.map((input) => queuedJob({ ...(input || {}), batchId: input?.batchId || batchId }))
  for (const job of jobs) {
    run(
      `INSERT INTO jobs(id, run_id, role, task, context, model, thread_id, state, created_at, approvals, session_id, parent_id, workspace, replaces_job_id, mission_id, repo_id, revision, acceptance, dedupe_key, batch_id, job_kind, target_agent_key, source_job_id, skill_outjob, priority)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'queued', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      job.id,
      runtime.runId(),
      job.role,
      job.task,
      job.context,
      job.model,
      job.threadId,
      job.createdAt,
      JSON.stringify(job.approvals),
      job.sessionId,
      job.parentId,
      job.workspace,
      job.replacesJobId,
      job.missionId,
      job.repoId,
      job.revision,
      job.acceptance,
      job.dedupeKey,
      job.batchId,
      job.jobKind,
      job.targetAgentKey,
      job.sourceJobId,
      job.skillOutjob,
      job.priority,
    )
  }
  return jobs
}

export async function enqueue(input = {}) {
  const [job] = await enqueueBatch([input])
  return job
}
