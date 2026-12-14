// Session-Kontext: gewichtet, persistent, hart budgetiert. Der Test beweist
// nicht nur, dass Notizen gespeichert werden, sondern dass der Prompt-Digest
// das Budget nie ueberschreitet und wichtige Notizen zuerst ueberleben.
import path from 'node:path'
import { mkdir, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.sessions-test')
await rm(TMP, { recursive: true, force: true })
await mkdir(TMP, { recursive: true })
process.env.FACTORY_DATA_DIR = path.relative(ROOT, TMP)
process.env.FACTORY_DB = path.relative(ROOT, path.join(TMP, 'factory.db'))
await mkdir(path.join(TMP, 'perm-ws'), { recursive: true })
process.env.FACTORY_WORKSPACES = `PermWs=${path.join(TMP, 'perm-ws')}|rw`

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

try {
  const { createSession, recordSessionNote, sessionDigest, getSession, closeSession, rebudgetSession } = await import('../lib/session-repo.mjs')
  const { listRoles } = await import('../lib/roles.mjs')
  const { normalizeCheckedRoles, fitPromptText } = await import('../lib/orchestrator.mjs')
  const { closeDb, get, run, tx, withWorkspace } = await import('../lib/db.mjs')
  const { insertAgent } = await import('../lib/agent-repo.mjs')
  const { saveAgentStatus } = await import('../lib/agent-state.mjs')

  const roles = await listRoles({})
  ok('session.orchestrator_role', roles.includes('orchestrator'), roles.join(', '))
  ok('session.checked_alias', normalizeCheckedRoles(['orchestrator.mjs'])[0] === 'orchestrator', JSON.stringify(normalizeCheckedRoles(['orchestrator.mjs'])))
  ok('session.checked_path_alias', normalizeCheckedRoles(['factory/lib/orchestrator.mjs'])[0] === 'orchestrator', JSON.stringify(normalizeCheckedRoles(['factory/lib/orchestrator.mjs'])))
  const fitted = fitPromptText('ä'.repeat(10000), 500)
  ok('session.prompt_hard_cap', fitted.trimmed && Buffer.byteLength(fitted.text, 'utf8') <= 500, `${Buffer.byteLength(fitted.text, 'utf8')}/500 B`)

  const session = createSession({ name: 'Beweis-Session', project: 'factory', budgetBytes: 900 })
  ok('session.create', session.id.startsWith('session-') && session.budgetBytes === 900, JSON.stringify(session))

  recordSessionNote({
    sessionId: session.id,
    role: 'orchestrator',
    status: 'complete',
    weight: 1,
    contract: { summary: 'WICHTIG: Die Entscheidung bleibt im Session-Digest.', evidence: ['factory/config.json:1'] },
  })
  for (let i = 0; i < 12; i++) {
    recordSessionNote({
      sessionId: session.id,
      role: 'code-researcher',
      status: 'blocked',
      weight: 0.1,
      contract: { summary: `Kleiner Sammler ${i}: ${'x'.repeat(80)}`, evidence: [] },
    })
  }

  const stored = getSession(session.id)
  ok('session.budget_persisted', stored.bytes <= stored.budgetBytes, `${stored.bytes}/${stored.budgetBytes} B · ${stored.notes} Notizen`)
  const digest = sessionDigest(session.id, 500)
  ok('session.digest_bounded', digest.bytes <= digest.budget && digest.budget <= 500, `${digest.bytes}/${digest.budget} B`)
  const tiny = createSession({ name: 'N'.repeat(80), project: 'P'.repeat(240), budgetBytes: 256 })
  const tinyDigest = sessionDigest(tiny.id, 256)
  ok('session.digest_tiny_header', tinyDigest.bytes <= tinyDigest.budget, `${tinyDigest.bytes}/${tinyDigest.budget} B`)
  ok('session.weighted', digest.text.includes('WICHTIG'), digest.text.slice(0, 220))
  ok('session.dropped_reported', digest.dropped > 0, String(digest.dropped))
  const rebudgeted = rebudgetSession(session.id, { budgetBytes: 512, modelContextWindow: 1000 })
  ok('session.rebudget', rebudgeted.budget <= 512 && rebudgeted.session.bytes <= rebudgeted.session.budgetBytes && rebudgeted.digest.bytes <= rebudgeted.budget, `${rebudgeted.session.bytes}/${rebudgeted.budget} B`)
  ok('session.rebudget_weighted', rebudgeted.digest.text.includes('WICHTIG'), rebudgeted.digest.text.slice(0, 180))
  // Mehr als der alte 1000er-Guard: das Budget bleibt trotzdem hart.
  const many = createSession({ name: 'Rebudget Guard', project: 'factory', budgetBytes: 64000 })
  // Die Masse wird in einer Transaktion vorbereitet; der geprüfte Pfad ist
  // weiterhin das echte rebudgetSession()/pruneSession(), nicht ein Mock.
  withWorkspace(many.workspace, () => tx(() => {
    const at = new Date().toISOString()
    for (let i = 0; i < 1005; i += 1) {
      const body = `guard ${i}`
      run('INSERT INTO session_notes(id, session_id, job_id, role, body, weight, bytes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', `guard-${i}`, many.id, null, 'code-researcher', body, 0.1, Buffer.byteLength(body), at)
    }
  }))
  const squeezed = rebudgetSession(many.id, { budgetBytes: 512 })
  ok('session.rebudget_many_notes', squeezed.session.bytes <= 512 && squeezed.session.notes < 1005, `${squeezed.session.bytes}/512 B, ${squeezed.session.notes} Notizen`)

  const agent = insertAgent('orchestrator', 'main')
  run('UPDATE agents SET state = ? WHERE id = ?', 'retired', agent.id)
  saveAgentStatus(agent, { state: 'working', summary: 'darf nicht', openTasks: '[]', knownIssues: '[]', checked: '[]', handoff: '' })
  const retiredStatus = get("SELECT state FROM agent_status WHERE agent_id = ?", agent.id)
  ok('session.retired_guard', retiredStatus?.state !== 'working', retiredStatus?.state)
  saveAgentStatus(agent, { state: 'retired', summary: 'pensioniert', openTasks: '[]', knownIssues: '[]', checked: '[]', handoff: '' })
  ok('session.retired_status', get("SELECT state FROM agent_status WHERE agent_id = ?", agent.id)?.state === 'retired', 'retired')

  // Das Forum gehoert zur Session: ein Post in Session A ist in Session B
  // unsichtbar, eine neue Session startet mit leerem Forum, der globale
  // Bestand bleibt sichtbar.
  const { boardPostIn, threads } = await import('../lib/board-repo.mjs')
  const forumSessionB = createSession({ name: 'Forum-Zweite', project: 'factory' })
  const threadA = await boardPostIn(
    { author: 'main', sessionId: session.id, body: 'Punkt aus Session A @editor', mentions: ['editor'] },
    async () => null,
  )
  const listA = threads(session.id)
  const listB = threads(forumSessionB.id)
  const listGlobal = threads()
  ok('session.forum_scoped_to_session',
    listA.some((t) => t.id === threadA.id) && listA.every((t) => t.sessionId === session.id) &&
    !listB.some((t) => t.id === threadA.id) && listGlobal.some((t) => t.id === threadA.id),
    `A=${listA.length} B=${listB.length} global=${listGlobal.length}`)
  ok('session.forum_new_session_empty', listB.length === 0, `B=${listB.length}`)

  // Schreibrecht im Workspace ist die Freigabe des Betreibers: ein
  // schreibbarer Workspace entscheidet Terminal-Freigaben dauerhaft selbst,
  // ohne Workspace bleibt die Freigabe pending und wartet auf den Nutzer.
  const { requestPermission, listGrants } = await import('../lib/factory-tool.mjs')
  const writableSession = createSession({ name: 'Perm-Auto', workspace: 'PermWs' })
  const autoPerm = requestPermission({ sessionId: writableSession.id, command: 'node -e "console.log(1)"', reason: 'auto-test' })
  ok('session.workspace_auto_permission',
    autoPerm.status === 'allowed' && autoPerm.autoGranted === true &&
    listGrants({ sessionId: writableSession.id }).some((g) => g.commandKey === autoPerm.commandKey && g.scope === 'always'),
    JSON.stringify({ status: autoPerm.status, autoGranted: autoPerm.autoGranted }))
  const manualPerm = requestPermission({ sessionId: session.id, command: 'node -e "console.log(2)"', reason: 'manual-test' })
  ok('session.workspace_no_auto_permission',
    manualPerm.status === 'pending',
    JSON.stringify({ status: manualPerm.status }))

  const closed = closeSession(session.id)
  // Seit dem Archiv-Lifecycle schreibt closeSession den Zustand 'archived';
  // 'closed' bleibt nur als lesbarer Altbestand erhalten.
  ok('session.close', closed.state === 'archived', closed.state)
  closeDb()
} catch (error) {
  failed += 1
  console.error(`FAIL  session.lauf — ${error.stack || error.message}`)
} finally {
  await rm(TMP, { recursive: true, force: true })
}

if (failed) {
  console.error(`${failed} Session-Pruefung(en) rot`)
  process.exit(1)
}
console.log('Session-Pruefungen grün')
