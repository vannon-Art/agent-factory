// Session-Lebenszyklus, persistierter Direktchat und die Terminal-Freigabe.
// Isolierte DB; keine echten Workspace-Dateien, keine Modellaufrufe.
import path from 'node:path'
import { rm, mkdir } from 'node:fs/promises'
import { existsSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.session-lifecycle')
await rm(TMP, { recursive: true, force: true })
await mkdir(TMP, { recursive: true })
process.env.FACTORY_DATA_DIR = path.relative(ROOT, TMP)
process.env.FACTORY_DB = path.relative(ROOT, path.join(TMP, 'factory.db'))

let failed = 0
let closeDb = () => {}
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

try {
  const repo = await import('../lib/session-repo.mjs')
  const db = await import('../lib/db.mjs')
  const { run, get } = db
  closeDb = db.closeDb
  const tools = await import('../lib/factory-tool.mjs')

  const session = repo.createSession({ name: 'Lifecycle', project: 'probe' })
  ok('session.create', session.state === 'active' && session.retentionDays === 30, session.id)
  repo.appendSessionMessage({ sessionId: session.id, role: 'user', body: 'Hallo' })
  repo.appendSessionMessage({ sessionId: session.id, role: 'assistant', body: 'Antwort' })
  const messages = repo.listSessionMessages(session.id)
  ok('chat.persist', messages.length === 2 && messages[1].body === 'Antwort', String(messages.length))

  // closeSession ist seit dem Lifecycle ein Alias fuer Archivieren; der alte
  // Zustand 'closed' darf nicht mehr neu entstehen. Die Frist muss dabei
  // sofort sichtbar und persistiert sein.
  const archived = repo.closeSession(session.id)
  const left = Math.round((Date.parse(archived.purgeAfter) - Date.now()) / 86400000)
  ok('archive.close_metadata',
    archived.state === 'archived' && Boolean(archived.archivedAt) && archived.expiresAt === archived.purgeAfter && left >= 29 && left <= 30,
    `days=${left}, archivedAt=${archived.archivedAt}, expiresAt=${archived.expiresAt}`)
  ok('archive.restore', repo.restoreSession(session.id).state === 'active')
  const restoreEvent = get("SELECT seq FROM events WHERE type = 'session.restore' AND data LIKE ?", `%${session.id}%`)
  ok('audit.restore_trace', Boolean(restoreEvent), restoreEvent ? 'Event vorhanden' : 'kein Restore-Event')

  // Ein aktiver Job darf eine Session nicht unter laufender Arbeit archivieren.
  run(`INSERT INTO jobs(id, role, task, state, session_id, created_at)
       VALUES ('job-live', 'editor', 'x', 'running', ?, ?)`, session.id, new Date().toISOString())
  let blocked = ''
  try { repo.archiveSession(session.id) } catch (error) { blocked = error.message }
  ok('archive.active_job_blocked', /aktive Auftraege/.test(blocked), blocked)
  run("UPDATE jobs SET state = 'complete' WHERE id = 'job-live'")

  const archivedAgain = repo.archiveSession(session.id)
  run('UPDATE sessions SET purge_after = ? WHERE id = ?', '2000-01-01T00:00:00.000Z', session.id)
  const purged = repo.purgeExpiredSessions()
  ok('purge.expired', purged.includes(session.id) && !get('SELECT id FROM sessions WHERE id = ?', session.id), JSON.stringify(purged))
  ok('purge.workspace_untouched', archivedAgain.workspace === '', 'workspace bleibt Registry-Sache')

  // Altbestand: 'closed' ohne archiv_at/purge_after wurde vor dem Lifecycle
  // angelegt. Ein Archivaufruf muss ihn reparieren, nicht als erledigt abtun.
  const legacy = repo.createSession({ name: 'Legacy closed' })
  run("UPDATE sessions SET state = 'closed', archived_at = NULL, purge_after = NULL WHERE id = ?", legacy.id)
  const legacyAt = new Date().toISOString()
  run(`INSERT INTO jobs(id, role, task, state, session_id, created_at)
       VALUES ('job-legacy-live', 'editor', 'x', 'running', ?, ?)`, legacy.id, legacyAt)
  let legacyBlocked = ''
  try { repo.archiveSession(legacy.id) } catch (error) { legacyBlocked = error.message }
  ok('archive.legacy_job_blocked', /aktive Auftraege/.test(legacyBlocked), legacyBlocked)
  run("UPDATE jobs SET state = 'complete' WHERE id = 'job-legacy-live'")
  const repaired = repo.archiveSession(legacy.id)
  ok('archive.legacy_repair',
    repaired.state === 'archived' && Boolean(repaired.archivedAt) && Boolean(repaired.expiresAt),
    JSON.stringify({ state: repaired.state, archivedAt: repaired.archivedAt, expiresAt: repaired.expiresAt }))

  // Eine archivierte Zeile ohne Frist darf nicht unsterblich sein. Der Purge
  // repariert die Frist aus archived_at und loescht sie danach, wenn sie alt
  // genug ist; ein fehlendes Datum wird nicht als "gerade eben" geraten.
  const orphan = repo.createSession({ name: 'Archive ohne Frist' })
  run("UPDATE sessions SET state = 'archived', archived_at = '2000-01-01T00:00:00.000Z', purge_after = NULL WHERE id = ?", orphan.id)
  const repairedByPurge = repo.purgeExpiredSessions()
  ok('purge.repair_missing_deadline',
    repairedByPurge.includes(orphan.id) && !get('SELECT id FROM sessions WHERE id = ?', orphan.id),
    JSON.stringify(repairedByPurge))

  const brokenDate = repo.createSession({ name: 'Kaputtes Archivdatum' })
  run("UPDATE sessions SET state = 'archived', archived_at = 'not-a-date', purge_after = NULL WHERE id = ?", brokenDate.id)
  repo.purgeExpiredSessions()
  const repairedDate = get('SELECT archived_at, purge_after FROM sessions WHERE id = ?', brokenDate.id)
  ok('purge.repair_invalid_date',
    Boolean(repairedDate) && Number.isFinite(Date.parse(repairedDate.archived_at)) && Number.isFinite(Date.parse(repairedDate.purge_after)),
    JSON.stringify(repairedDate))
  repo.deleteSession(brokenDate.id)

  // Ein seit 30 Tagen faelliges Archiv darf nicht durch einen nie terminal
  // gewordenen Legacy-Job unsterblich werden. Der Sweep raeumt hart; ein
  // explizites Delete bleibt dagegen durch den Active-Job-Guard geschuetzt.
  const stuck = repo.createSession({ name: 'Haengender Altjob' })
  repo.archiveSession(stuck.id)
  run("UPDATE sessions SET purge_after = '2000-01-01T00:00:00.000Z' WHERE id = ?", stuck.id)
  run(
    `INSERT INTO jobs(id, role, task, state, created_at, session_id)
     VALUES ('job-stuck-legacy', 'editor', 'haengt', 'running', ?, ?)`,
    new Date().toISOString(), stuck.id,
  )
  const purgedStuck = repo.purgeExpiredSessions()
  // Der Sweep raeumt die Session-Zeile hart; der nie terminal gewordene Job
  // bleibt als Archivbeleg stehen, nicht als aktiver Job.
  const stuckJob = get("SELECT archived_at FROM jobs WHERE id = 'job-stuck-legacy'")
  ok('purge.expired_with_active_job',
    purgedStuck.includes(stuck.id) && !get('SELECT id FROM sessions WHERE id = ?', stuck.id) &&
    Boolean(stuckJob?.archived_at) && !get("SELECT id FROM jobs_active WHERE id = 'job-stuck-legacy'"),
    JSON.stringify({ purged: purgedStuck, job: stuckJob || null }))

  repo.deleteSession(legacy.id)

  const live = repo.createSession({ name: 'Terminal' })
  const first = await tools.factoryTool({ action: 'run_command', command: 'echo factory' }, { sessionId: live.id, jobId: null })
  ok('permission.requested', first.status === 'approval_required' && first.commandKey === 'echo factory', first.commandKey)
  const denied = tools.decidePermission(first.requestId, { decision: 'deny' })
  ok('permission.denied', denied.request.status === 'denied' && denied.grant === null, denied.request.status)
  const second = await tools.factoryTool({ action: 'run_command', command: 'echo factory' }, { sessionId: live.id, jobId: null })
  ok('permission.deny_blocks', second.status === 'approval_required', second.status)
  tools.decidePermission(second.requestId, { decision: 'allow', scope: 'once' })
  const third = await tools.factoryTool({ action: 'run_command', command: 'echo factory' }, { sessionId: live.id, jobId: null })
  ok('permission.once_executes', third.status === 'ok' && /factory/.test(third.stdout), `${third.status}:${String(third.stdout).trim()}`)
  const fourth = await tools.factoryTool({ action: 'run_command', command: 'echo factory' }, { sessionId: live.id, jobId: null })
  ok('permission.once_consumed', fourth.status === 'approval_required', fourth.status)

  // Der commandKey bleibt die sichtbare Kurzform; die Freigabe selbst ist an
  // den vollstaendigen normalisierten Befehl gebunden. Ein Grant fuer
  // "echo exact" darf kein angehaengtes "touch" ausfuehren.
  const marker = path.join(TMP, 'approval-bypass.marker')
  rmSync(marker, { force: true })
  const exact = await tools.factoryTool({ action: 'run_command', command: 'echo exact' }, { sessionId: live.id, jobId: null, workspaceRoot: TMP })
  tools.decidePermission(exact.requestId, { decision: 'allow', scope: 'always' })
  const exactRun = await tools.factoryTool({ action: 'run_command', command: 'echo exact' }, { sessionId: live.id, jobId: null, workspaceRoot: TMP })
  const bypass = await tools.factoryTool({ action: 'run_command', command: 'echo exact ; touch approval-bypass.marker' }, { sessionId: live.id, jobId: null, workspaceRoot: TMP })
  ok('permission.exact_command_bound',
    exactRun.status === 'ok' && bypass.status === 'approval_required' && !existsSync(marker),
    `${exactRun.status}/${bypass.status}/${existsSync(marker)}`)
  if (bypass.requestId) tools.decidePermission(bypass.requestId, { decision: 'deny' })

  const publish = await tools.factoryTool({ action: 'run_command', command: 'git push origin main' }, { sessionId: live.id, jobId: null })
    .then(() => 'allowed').catch((error) => error.message)
  ok('permission.publish_blocked', /Release-Service/.test(publish), publish)

  // Loeschen nimmt das Gespraech mit, die Job-Zeilen aber bleiben als Archiv.
  // XP, Ledger und Telemetrie bleiben ohnehin: ein Ledger darf nur anhaengen.
  // Der Beleg bleibt jetzt aufloesbar (ref_id/job_id zeigen weiter auf den
  // archivierten Job); die aktive Lesemenge `jobs_active` blendet ihn aus.
  const doomed = repo.createSession({ name: 'Doomed', project: 'probe' })
  repo.appendSessionMessage({ sessionId: doomed.id, role: 'user', body: 'verschwindet' })
  const at = new Date().toISOString()
  run(`INSERT INTO jobs(id, role, task, state, session_id, created_at)
       VALUES ('job-doomed', 'editor', 'x', 'complete', ?, ?)`, doomed.id, at)
  run("INSERT INTO agent_work_telemetry(job_id, agent_id, role, quality_score, composite_score, created_at) VALUES ('job-doomed', 'agent-1', 'editor', 0.3, 0.25, ?)", at)
  run("INSERT INTO progression_ledger(source_key, role, category, outcome, reason, ref_id, xp_delta, created_at) VALUES ('doomed-1', 'editor', 'job', 'complete', 'probe', 'job-doomed', 7, ?)", at)
  run("INSERT INTO skill_impulses(source_key, job_id, role, domain, skill_key, skill_name, action, summary, created_at) VALUES ('doomed-2', 'job-doomed', 'editor', 'planning', 'probe', 'Probe', 'learned', 'probe', ?)", at)
  run(`INSERT INTO jobs(id, role, task, state, session_id, created_at)
       VALUES ('job-keep', 'editor', 'bleibt', 'complete', ?, ?)`, live.id, at)
  run("INSERT INTO agent_work_telemetry(job_id, agent_id, role, created_at) VALUES ('job-keep', 'agent-2', 'editor', ?)", at)
  run("INSERT INTO progression_ledger(source_key, role, category, outcome, reason, ref_id, xp_delta, created_at) VALUES ('keep-1', 'editor', 'job', 'complete', 'probe', 'job-keep', 3, ?)", at)
  run("INSERT INTO skill_impulses(source_key, job_id, role, domain, skill_key, skill_name, action, summary, created_at) VALUES ('keep-2', 'job-keep', 'editor', 'planning', 'probe', 'Probe', 'learned', 'probe', ?)", at)
  // Vor dem Delete festhalten, was nicht sinken darf.
  const xpSum = () => Number(get("SELECT COALESCE(SUM(xp_delta), 0) AS xp FROM progression_ledger WHERE role = 'editor'")?.xp || 0)
  const xpBefore = xpSum()
  const removed = repo.deleteSession(doomed.id)
  ok('delete.returns', removed.deleted === true && removed.workspaceUntouched === null, JSON.stringify(removed))
  ok('delete.messages', !get('SELECT id FROM session_messages WHERE session_id = ?', doomed.id))
  const keptTelemetry = get("SELECT job_id, agent_id, quality_score, composite_score FROM agent_work_telemetry WHERE agent_id = 'agent-1'")
  ok('delete.keeps_telemetry',
    Boolean(keptTelemetry) && keptTelemetry.job_id === 'job-doomed' &&
    Number(keptTelemetry.quality_score) === 0.3 && Number(keptTelemetry.composite_score) === 0.25,
    JSON.stringify(keptTelemetry || null))
  const keptLedger = get("SELECT ref_id, xp_delta FROM progression_ledger WHERE source_key = 'doomed-1'")
  ok('delete.keeps_ledger', Boolean(keptLedger) && keptLedger.ref_id === 'job-doomed' && Number(keptLedger.xp_delta) === 7, JSON.stringify(keptLedger || null))
  ok('delete.xp_not_shrunk', xpBefore === 10 && xpSum() === xpBefore, `vorher=${xpBefore} nachher=${xpSum()}`)
  const keptImpulse = get("SELECT job_id FROM skill_impulses WHERE source_key = 'doomed-2'")
  ok('delete.keeps_skill_impulse', Boolean(keptImpulse) && keptImpulse.job_id === 'job-doomed', JSON.stringify(keptImpulse || null))
  const doomedJob = get("SELECT archived_at FROM jobs WHERE id = 'job-doomed'")
  ok('delete.archives_job', Boolean(doomedJob?.archived_at), JSON.stringify(doomedJob || null))
  ok('delete.hides_from_active', !get("SELECT id FROM jobs_active WHERE id = 'job-doomed'"))
  ok('delete.ledger_resolves',
    Number(get("SELECT COUNT(*) AS n FROM progression_ledger l JOIN jobs j ON j.id = l.ref_id WHERE l.source_key = 'doomed-1'")?.n) === 1)
  ok('delete.keeps_other_session_job', Boolean(get("SELECT id FROM jobs WHERE id = 'job-keep'")))
  ok('delete.keeps_other_telemetry', Boolean(get("SELECT id FROM agent_work_telemetry WHERE job_id = 'job-keep'")))
  ok('delete.keeps_other_ledger', Boolean(get("SELECT id FROM progression_ledger WHERE ref_id = 'job-keep'")))
  ok('delete.keeps_other_skill_impulse', Boolean(get("SELECT id FROM skill_impulses WHERE job_id = 'job-keep'")))
} catch (error) {
  failed += 1
  console.log(`FAIL  unerwartet — ${error.stack || error.message}`)
} finally {
  // Auch ein abgebrochener Lauf muss die SQLite-Handles schliessen, sonst
  // bleibt unter Windows eine gesperrte Testdatei liegen.
  closeDb()
}

await rm(TMP, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
if (failed) process.exit(1)
console.log('Session-/Freigabe-Pruefungen gruen')