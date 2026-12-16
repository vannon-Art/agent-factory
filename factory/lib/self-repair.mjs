// Selbstreparatur ist eine explizite, freigabepflichtige Faehigkeit. Kein
// Modell bekommt hier eine allgemeine Shell: Tests laufen nur als feste
// Node-Pruefungen in einem Workspace, und Manager duerfen nur ihre direkten
// Kinder freigeben oder reparieren. Die DB-Freigabe wird bei jedem Aufruf neu
// gelesen, damit ein Mid-Turn-Release nicht erst im naechsten Job wirkt.
// Die Test-Sandbox liegt in `self-repair/test-exec.mjs`; hier bleiben Freigabe
// und Reparatur. `runApprovedTest` wird unveraendert re-exportiert.
import { all, get, mapStores, withWorkspace } from './db.mjs'
import { MANAGER_ROLES, dispatchJobs } from './dispatch.mjs'
import { enqueue } from './job-queue.mjs'
import { HIERARCHY, RELEASE_SCOPES, WRITE_ROLES, isFailedJob, isOpenJob } from './domain/hierarchy.mjs'
import { blockingFindings } from './domain/contract.mjs'
import { trace } from './trace.mjs'; import { config } from './store.mjs'; import { getWorkspace } from './workspaces.mjs'; import { requestPermission } from './factory-tool.mjs'; import { hasWorkCapability } from './capabilities.mjs'; export { runApprovedTest } from './self-repair/test-exec.mjs'

// Der Sweep fragt alle 30 s nach offenen Jobs; ein und dieselbe ausstehende
// Freigabe darf nicht alle 30 s denselben Trace schreiben. Live gesehen:
// Die Debug-Uebersicht fuellte sich mit Phantom-Zeilen (11 Events, 0 Tokens)
// und die Trace-DB wuchs ohne jeden neuen Sachverhalt. Einmal je
// ausstehender Freigabe und Prozesslauf melden reicht.
const pendingApprovalTraced = new Set()
async function traceApprovalPendingOnce(type, jobId, payload = {}, subjectId = '') {
  const key = `${type}:${jobId}:${subjectId}`
  if (pendingApprovalTraced.has(key)) return
  pendingApprovalTraced.add(key)
  await trace(type, { jobId, ...payload })
}

export async function releaseChild(args = {}, context = {}) {
  const role = String(context.role || '').toLowerCase()
  if (!MANAGER_ROLES.has(role)) throw new Error('release_job ist nur fuer Managerrollen erlaubt')
  const id = String(args.job_id || '').trim()
  if (!id) throw new Error('release_job: job_id fehlt')
  const target = get('SELECT id, role, parent_id, session_id, state FROM jobs WHERE id = ?', id)
  if (!target) throw new Error(`release_job: Job ${id} unbekannt`)
  if (String(target.parent_id || '') !== String(context.jobId || '')) {
    throw new Error('release_job: nur direkte Kinder duerfen freigegeben werden')
  }
  if (String(target.session_id || '') !== String(context.sessionId || '')) {
    throw new Error('release_job: Kind gehoert nicht zu dieser Session')
  }
  if (!['queued', 'running'].includes(String(target.state || ''))) {
    throw new Error(`release_job: Kind ist nicht aktiv (${target.state})`)
  }
  const scope = String(args.scope || 'test-exec').trim()
  if (!RELEASE_SCOPES.has(scope)) throw new Error(`release_job: Scope ${scope} nicht erlaubt`)
  if (scope === 'test-exec' && String(target.role || '').toLowerCase() !== 'test-agent') {
    throw new Error('release_job: test-exec nur fuer test-agent')
  }
  if (scope === 'edit' && !WRITE_ROLES.has(String(target.role || '').toLowerCase())) {
    throw new Error('release_job: edit nur fuer die Schreibrolle')
  }
  const { releaseJob } = await import('./orchestrator.mjs')
  const job = await releaseJob(id, { scope, note: String(args.note || `Manager ${context.jobId}`).slice(0, 300) })
  return { jobId: id, scope, approvals: job.approvals, state: job.state }
}

// Ein blockierender Review ("verdict: block") ist `complete`, nicht `failed`.
// `dispatch.validateReplacements` akzeptiert beide Faelle als Vorgaenger;
// deshalb laeuft jede Reparatur ueber denselben Kind-Pfad. Dieselben Felder,
// dieselbe Kennung: `replaces_job_id` zeigt auf den blockierten Job, der
// Reparaturjob haengt unter demselben Parent. Kein zweites Reparatur-Vokabular.
async function createRepair(target, context, text) {
  const job = await dispatchJobs(context, {
    role: target.role,
    task: text.task,
    context: text.context,
    replaces_job_id: target.id,
  })
  return { ...job, replacesJobId: target.id }
}

// Eigenstaendige Jobs setzen sich autonom fort (kein Opt-in, keine
// Freigabe-Frage); Kinder unter einem Manager bleiben im Opt-in des
// Managers (session workspace schreibbar oder Konfig/Env). Grenzen
// bleiben Tiefe (max. 3), Dedup und der Abbruch-Wunsch am Job selbst.
function repairAutoAllowed(sessionId) {
  if (config.autoRepair === true || process.env.FACTORY_AUTO_REPAIR === '1') return true
  try {
    const session = get('SELECT workspace FROM sessions WHERE id = ?', sessionId)
    const ws = session?.workspace ? getWorkspace(session.workspace) : null
    return ws?.readOnly === false
  } catch {
    return false
  }
}

function sessionWorkspaceName(sessionId) {
  try {
    return String(get('SELECT workspace FROM sessions WHERE id = ?', sessionId)?.workspace || '')
  } catch {
    // Session-Zeile unlesbar: die Freigabe traegt den leeren Workspace und
    // `requestPermission` faellt auf den Session-Workspace zurueck.
    return ''
  }
}

// Die offenen Punkte eines Blocks, als Auftrag. Genau eine Reparatur pro
// Weckruf und genau eine pro blockiertem Kind: sobald ein spaeterer Job es
// ersetzt, ist der Punkt erledigt und wird nicht erneut beauftragt.
export async function queueBlockedRepairs(parentId, { source = 'child_end', force = false, approvedChildId = null } = {}) {
  const parent = get('SELECT id, role, state, session_id, cancel_requested FROM jobs WHERE id = ?', parentId)
  if (!parent || String(parent.state || '') !== 'waiting') return null
  if (Number(parent.cancel_requested) === 1) return null
  if (!parent.session_id) return null
  const managerRole = String(parent.role || '').toLowerCase()
  if (!MANAGER_ROLES.has(managerRole)) return null
  // ALLE Kinder lesen, nicht nur die terminalen: die bereits eingeordnete
  // Reparatur ist `queued` und muss ihren Vorgaenger trotzdem als erledigt
  // markieren. Sonst legt jeder Weckruf eine weitere Reparatur an.
  const children = all(
    `SELECT id, role, state, exit, contract, replaces_job_id FROM jobs
      WHERE parent_id = ? ORDER BY rowid ASC`,
    parentId,
  )
  const replaced = new Set(children.map((row) => String(row.replaces_job_id || '')).filter(Boolean))
  const blocked = children.filter((row) => {
    if (['queued', 'running', 'waiting'].includes(row.state)) return false
    if (replaced.has(row.id)) return false
    let contract = null
    try { contract = JSON.parse(row.contract || 'null') } catch { contract = null }
    return blockingFindings(contract).length > 0
  })
  const child = approvedChildId ? blocked.find((row) => row.id === approvedChildId) : blocked[0]
  if (!child) return null
  // Dieselbe Grenze wie dispatch: nur Rollen, die dieser Manager beauftragen darf.
  if (!HIERARCHY[managerRole]?.includes(child.role)) return null
  let contract = null
  try { contract = JSON.parse(child.contract || 'null') } catch { contract = null }
  const findings = blockingFindings(contract)
  const fixes = findings.map((finding) => finding.required_correction || finding.problem).filter(Boolean)
  // Freigabe vor Automatik: ohne Opt-in/Schreibrecht entsteht eine
  // Freigabe-Anfrage statt eines Reparaturjobs. Die erteilte Freigabe kommt
  // ueber `decidePermission` mit force=true hierher zurueck.
  if (!force && !repairAutoAllowed(parent.session_id)) {
    let request = null
    try {
      request = requestPermission({
        sessionId: parent.session_id,
        jobId: parentId,
        workspace: sessionWorkspaceName(parent.session_id),
        action: 'repair',
        command: `repair:${child.id}`,
        reason: `Blockierte Abnahme ${child.id} (${child.role}) reparieren? Befunde: ${fixes.slice(0, 3).join(' | ')}`,
      })
    } catch (error) {
      await trace('repair.approval_error', { jobId: parentId, kindId: child.id, fehler: error.message })
      return null
    }
    if (!request?.autoGranted) {
      await traceApprovalPendingOnce('repair.approval_pending', parentId, {
        role: parent.role, kindId: child.id,
        freigabeId: request?.id || null, quelle: source,
      }, child.id)
      return null
    }
  }
  const task = [
    `Reparatur der blockierten Abnahme ${child.id} (${child.role}).`,
    'Der Review hat den Auftrag mit `verdict: block` abgelehnt. Behebe genau die offenen Punkte und liefere einen neuen Contract mit Evidenz.',
    ...fixes.map((fix, index) => `${index + 1}. ${fix}`),
    'Punkte, die du nicht beheben kannst, bleiben offen und werden benannt — nicht als erledigt gefuehrt.',
  ].join('\n').slice(0, 8000)
  const job = await createRepair(child, { jobId: parentId, role: parent.role, sessionId: parent.session_id, allowWaiting: true }, {
    task,
    context: [`Blockierter Vorgaenger ${child.id}.`, 'Befunde:', ...fixes.map((fix) => `- ${fix}`)].join('\n').slice(0, 20000),
  })
  await trace('repair.blocking_queued', {
    jobId: parentId,
    role: parent.role,
    repariert: job.id,
    ersetzt: child.id,
    befunde: findings.length,
    quelle: source,
  })
  return job
}

// Die erteilte Reparatur-Freigabe loest genau ihre Reparatur aus (Weg 1):
// `decidePermission` ruft dies nach einem Allow fuer `action === 'repair'`.
export async function runApprovedRepair(request) {
  const childId = String(request?.command || '').replace(/^repair:/, '').trim().split(/\s+/)[0] || null
  return queueBlockedRepairs(request.job_id, { force: true, approvedChildId: childId, source: 'repair_approval' })
}

// Autonome Fortsetzung offener Arbeit (Exit 96): Ein eigenstaendiger Job
// ohne Manager-Eltern hat niemanden, der ihn repariert — queueBlocked-
// Repairs und repairChild greifen nur ueber wartende Manager. Der
// Heartbeat-Sweep legt deshalb eine Fortsetzung als neuen Spawn unter
// denselben Auftrag (Respawn-Mechanik der Battle-Kette): gleiche Rolle,
// Session, Workspace und Mission, Freigaben uebernommen, Vorgaenger
// ueber replaces_job_id verlinkt. Als eigenstaendiger Job statt Kind-Job,
// weil Kind-Jobs nur ueber dispatchJobs entstehen duerfen und ein
// blockierter Arbeiter kein Manager-Elternteil ist. Gedeckelt auf drei
// Generationen (Tiefe ueber die Ersetzt-Kette), dedupliziert je Vorgaenger
// und nur mit Auto-Repair-Opt-in oder Schreibrecht. Gescheiterte Nachfolger
// zaehlen mit, sonst spawnt der Sweep bei Provider-Ausfall endlos.
export const MAX_OPEN_CONTINUATIONS = 3

function continuationDepth(job) {
  let depth = 0
  const seen = new Set([job.id])
  let cursor = job
  while (cursor?.replaces_job_id && depth < 12 && !seen.has(cursor.replaces_job_id)) {
    seen.add(cursor.replaces_job_id)
    const predecessor = get('SELECT id, replaces_job_id FROM jobs WHERE id = ?', cursor.replaces_job_id)
    if (!predecessor) break
    depth += 1
    cursor = predecessor
  }
  return depth
}

export async function queueOpenContinuation(jobId, { source = 'heartbeat' } = {}) {
  const job = get('SELECT * FROM jobs WHERE id = ?', String(jobId || ''))
  if (!job) return null
  // Offen (96) oder am Vertrag gescheitert (95/88 mit benanntem
  // contract_error): beides ist fortsetzbare Arbeit, kein Endurteil.
  // Provider-/Auth-/Kapazitaetsfehler (3/90/91/93/94) bleiben aussen vor.
  const open96 = ['blocked', 'complete_with_errors'].includes(String(job.state || '')) && Number(job.exit) === 96
  // Ein Manager-Block (Delegationslimit, Kind-Fehler, Warte-Timeout) ist ein
  // Ergebnis seiner Kette, keine offene Arbeit: Der autonome Sweep wuerde sonst
  // einen Ersatz-Manager starten, den Deckel umgehen und den Agentenstatus
  // ueberschreiben. Manager-Reparaturen laufen ueber Parent und Wake-Pfad.
  if (open96 && MANAGER_ROLES.has(String(job.role || '').toLowerCase())) return null
  const contractFailed = ['failed', 'complete_with_errors'].includes(String(job.state || ''))
    && [95, 88].includes(Number(job.exit))
    && Boolean(String(job.contract_error || '').trim())
  if (!open96 && !contractFailed) return null
  if (Number(job.cancel_requested || 0) === 1) return null
  const active = get(
    `SELECT id FROM jobs WHERE replaces_job_id = ? AND state IN ('queued', 'running', 'waiting') ORDER BY created_at ASC LIMIT 1`,
    job.id,
  )
  if (active) return { id: active.id, deduped: true, replacesJobId: job.id }
  // Eine erfolgreiche Ersatzkopie irgendwo in der Kette erledigt den
  // Vorgaenger dauerhaft. Ohne diesen Halt erzeugt der Heartbeat fuer den
  // alten Fehler immer neue Generationen, obwohl die Arbeit laengst fertig ist.
  const resolved = get(
    `WITH RECURSIVE chain(id) AS (SELECT id FROM jobs WHERE replaces_job_id = ? UNION ALL SELECT j.id FROM jobs j JOIN chain c ON j.replaces_job_id = c.id) SELECT id FROM jobs WHERE id IN (SELECT id FROM chain) AND state IN ('complete', 'complete_with_warnings') LIMIT 1`,
    job.id,
  )
  if (resolved) return null
  const depth = continuationDepth(job)
  // Gescheiterte Nachfolger zaehlen mit: Ein Nachfolger, der mit einem
  // Provider-/Auth-Fehler (Exit 3/90/91/93/94) oder als failed endet,
  // loest den Vorgaenger nicht auf und ist nicht aktiv — ohne diese
  // Zaehlung spawnt der Sweep endlos Geschwister, weil die Tiefe des
  // Vorgaengers fuer immer 0 bleibt. Gezaehlt werden alle terminalen
  // Nachfolger ausser dem erfolgreichen (oben schon behandelt).
  const failedSuccessors = Number(get(
    `SELECT COUNT(*) AS n FROM jobs
      WHERE replaces_job_id = ?
        AND state IN ('failed', 'blocked', 'cancelled', 'complete_with_errors', 'retired')`,
    job.id,
  )?.n || 0)
  if (depth >= MAX_OPEN_CONTINUATIONS || failedSuccessors >= MAX_OPEN_CONTINUATIONS) {
    await traceApprovalPendingOnce('continuation.limit_reached', job.id, { role: job.role, depth, failedSuccessors, quelle: source })
    return null
  }
  let approvals = []
  try { approvals = JSON.parse(job.approvals || '[]') } catch { approvals = [] }
  // Die edit-Freigabe am Job ist die Schreibentscheidung des Betreibers fuer
  // genau diesen Arbeitsbaum (schreibbarer Workspace oder Repo-Bindung) —
  // sie traegt die Fortsetzung wie das Session-Opt-in. Ohne sie bliebe ein
  // Repo-Job ganz ohne Session fuer immer offen stehen.
  if (job.parent_id && !repairAutoAllowed(job.session_id) && !approvals.includes('edit')) {
    await traceApprovalPendingOnce('continuation.approval_pending', job.id, { role: job.role, quelle: source })
    return null
  }
  const preview = String(job.result_preview || '').slice(0, 3000)
  // Das Board des Vorgaengers ist sein Arbeitsstand: offene Punkte und
  // Uebergabe ersetzen den Ursprungsauftrag. Wer den Originaltext mit der
  // Lese-Anweisung wiederholt, verbrennt das Budget der Fortsetzung mit
  // erneutem Lesen statt mit dem Schreiben (live an Generation 2 gesehen).
  let predecessorContract = null
  try { predecessorContract = JSON.parse(job.contract || 'null') } catch { predecessorContract = null }
  const board = predecessorContract?.board && typeof predecessorContract.board === 'object' ? predecessorContract.board : null
  const boardTasks = Array.isArray(board?.openTasks) ? board.openTasks.map((entry) => String(entry)).filter(Boolean) : []
  const boardText = boardTasks.length
    ? ['Offene Punkte des Vorgaengers (diese Reihenfolge):',
      ...boardTasks.map((entry, index) => `${index + 1}. ${entry}`),
      board.handoff ? `Uebergabe des Vorgaengers: ${String(board.handoff)}` : ''].filter(Boolean).join('\n')
    : ''
  const canWrite = hasWorkCapability(job.role, null), grund = contractFailed
    ? `Fortsetzung von ${job.id} nach Vertragsfehler (Exit ${job.exit}): Der Contract war ungueltig (${String(job.contract_error).slice(0, 300)}). Korrigiere die Contract-Ausgabe (valides JSON nach CONTRACT:) und liefere ${canWrite ? 'Patch plus Evidenz' : 'den korrigierten Bericht mit Evidenz (keine Dateiänderung, deine Rolle ist read-only)'} erneut ab.`
    : `Fortsetzung von ${job.id} nach Rundenlimit (Exit 96): Die Arbeit ist offen, nicht gescheitert.`
  const baseInput = {
    role: job.role,
    task: [
      grund,
      boardText || `Ursprungsauftrag: ${String(job.task || '').slice(0, 2000)}`,
      preview ? `Vorarbeit des Vorgaengers:\n${preview}` : '',
      boardText
        ? (canWrite ? 'Schreibe jetzt die eigentliche Aenderung (Patch) und liefere den Contract mit Evidenz ab. Lies nur die Stellen, die du fuer die Ersetzung brauchst — keine erneute Grundanalyse, keine Volllektüre von Tests oder Beispielen ohne Anlass.' : 'Liefere jetzt den korrigierten Bericht mit gültigem Contract und Evidenz ab. Keine Dateiänderung — deine Rolle ist read-only. Lies nur die Stellen, die du für die Korrektur brauchst — keine erneute Grundanalyse, keine Volllektüre von Tests oder Beispielen ohne Anlass.')
        : (canWrite ? 'Schreibe jetzt die eigentliche Aenderung (Patch) und liefere den Contract mit Evidenz ab. Keine erneute Grundanalyse ohne Anlass.' : 'Liefere jetzt den korrigierten Bericht mit gültigem Contract und Evidenz ab. Keine Dateiänderung — deine Rolle ist read-only. Keine erneute Grundanalyse ohne Anlass.'),
    ].filter(Boolean).join('\n').slice(0, 8000),
    context: [
      `Vorgaenger ${job.id} (${job.role}, ${contractFailed ? `Vertragsfehler/${job.exit}` : 'blocked/96'}, Generation ${depth + 1}/${MAX_OPEN_CONTINUATIONS}).`,
      contractFailed ? `Contract-Fehler: ${String(job.contract_error).slice(0, 1000)}` : '',
      preview ? `Vorarbeit:\n${preview.slice(0, 6000)}` : '',
    ].filter(Boolean).join('\n').slice(0, 20000),
    model: job.model || undefined,
    approvals,
    sessionId: job.session_id || undefined,
    workspace: job.workspace || '',
    // Die Repo-Bindung wandert mit, aber nur ohne Session-Workspace: eine
    // Mission traegt ihre Bindung selbst, und Queue verweigert repo plus
    // Workspace zu Recht als zwei konkurrierende Ziele.
    // Die Fortsetzung bleibt im Missionsbaum: Abnahme, Revision und Bindung
    // sonst getrennt zu uebergeben kostet genau diese Bindung.
    acceptance: job.acceptance || '',
    repo: job.session_id ? undefined : (job.repo_id || undefined),
    replacesJobId: job.id,
  }
  let created
  try {
    created = await enqueue({
      ...baseInput,
      missionId: job.mission_id || undefined,
      revision: job.revision ?? undefined,
    })
  } catch (error) {
    // Verwaiste Mission-Kennung (Zeile fehlt oder Revision veraltet):
    // die Fortsetzung bleibt ein eigenstaendiger Spawn ohne Missions-
    // Bindung statt am toten Verweis zu sterben.
    if (!['bad_request', 'stale_revision'].includes(String(error?.code || ''))) throw error
    created = await enqueue(baseInput)
  }
  await trace('continuation.queued', {
    jobId: job.id, role: job.role, continuation: created?.id || null,
    depth: depth + 1, quelle: source,
  })
  return created
}

// Heartbeat-Sweep: je Store die offenen (blocked/96, Vertragsfehler) Jobs als
// Fortsetzungs-Kandidaten; die Entscheidung (Dedup, Tiefe, Freigabe) faellt
// queueOpenContinuation pro Job, das Limit zaehlt echte Spawns.
export async function sweepOpenContinuations({ limit = 3 } = {}) {
  // Rueckstau-Schutz: Bei tiefer Queue keine neuen Fortsetzungen spawnen,
  // sonst waechst der Rueckstau schneller als die Worker abarbeiten.
  const depthNow = mapStores(() => get(`SELECT COUNT(*) AS n FROM jobs WHERE state IN ('queued', 'waiting')`)?.n || 0).reduce((sum, hit) => sum + Number(hit?.value || 0), 0)
  if (depthNow > 30) { await trace('continuation.backpressure', { depth: depthNow, quelle: 'heartbeat_sweep' }); return { queued: 0, deferred: depthNow } }
  let queued = 0; const hits = mapStores(() => all(
    // Neueste zuerst, Erledigtes per SQL ausgeschlossen: frische Fehlschlaege verhungern sonst hinter Altlast.
    `SELECT id FROM jobs
     WHERE ((state = 'blocked' AND exit = 96)
        OR (state = 'complete_with_errors' AND exit = 96)
        OR (state IN ('failed', 'complete_with_errors') AND exit IN (95, 88) AND contract_error IS NOT NULL AND contract_error != ''))
       AND NOT EXISTS (SELECT 1 FROM jobs s WHERE s.replaces_job_id = jobs.id AND s.state IN ('complete', 'complete_with_warnings', 'queued', 'running', 'waiting'))
       AND (SELECT COUNT(*) FROM jobs f WHERE f.replaces_job_id = jobs.id AND f.state IN ('failed', 'blocked', 'cancelled', 'complete_with_errors', 'retired')) < 3
     ORDER BY created_at DESC LIMIT ?`,
    Math.max(50, limit * 10),
  ))
  for (const hit of hits) {
    const rows = Array.isArray(hit?.value) ? hit.value : []
    for (const row of rows) {
      if (queued >= limit) return { queued }
      const created = await withWorkspace(hit.storeId || '', async () => queueOpenContinuation(row.id, { source: 'heartbeat_sweep' }))
      if (created && !created.deduped) queued += 1
    }
  }
  return { queued }
}

export async function repairChild(args = {}, context = {}) {
  const role = String(context.role || '').toLowerCase()
  if (!MANAGER_ROLES.has(role)) throw new Error('repair_job ist nur fuer Managerrollen erlaubt')
  const id = String(args.job_id || '').trim()
  if (!id) throw new Error('repair_job: job_id fehlt')
  const target = get('SELECT id, role, task, parent_id, session_id, state, exit, contract FROM jobs WHERE id = ?', id)
  if (!target) throw new Error(`repair_job: Job ${id} unbekannt`)
  if (String(target.parent_id || '') !== String(context.jobId || '')) {
    throw new Error('repair_job: nur direkte Kinder duerfen repariert werden')
  }
  if (String(target.session_id || '') !== String(context.sessionId || '')) {
    throw new Error('repair_job: Kind gehoert nicht zu dieser Session')
  }
  let contract = null
  try { contract = JSON.parse(target.contract || 'null') } catch { contract = null }
  const findings = blockingFindings(contract)
  // Offen (Exit 96) ist reparierbar wie ein Fehlschlag: die Arbeit ist nicht
  // fertig. Nur zaehlt es nicht mehr als gescheitert.
  const failed = isFailedJob(target) || isOpenJob(target)
  // Ein blockierender Befund ist ein Reparaturgrund wie ein Fehlschlag. Vorher
  // verlangte dieser Pfad `isFailedJob` und ein Review mit `block` fiel durch.
  if (!failed && !findings.length) {
    throw new Error(`repair_job: Kind ist nicht fehlgeschlagen (${target.state}/${target.exit ?? '-'}) und hat keinen blockierenden Befund`)
  }
  const extra = String(args.task || '').trim()
  const fix = String(args.finding ?? '').trim() || findings[0]?.required_correction || ''
  const task = (extra || (fix
    ? `Reparatur von ${target.id}: ${fix}`
    : `Reparatur von ${target.id}: ${target.task}`)).slice(0, 8000)
  const repairContext = String(args.context || (failed
    ? `Fehlversuch ${target.id}: ${target.state}/${target.exit ?? '-'}`
    : `Blockierte Abnahme ${target.id}: ${findings.map((finding) => finding.required_correction || finding.problem).join(' | ')}`)).slice(0, 20000)
  const job = await createRepair(target, context, { task, context: repairContext })
  return { ...job, replacesJobId: target.id }
}
