// Orchestrator-Haertung: Lage aus Hierarchie/Struktur/Blockern/Snapshots,
// deterministische Delegationsplanung, Contract-Snapshots im Workspace und
// echte Delegation im Service sowie im Chat-Thread.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, includes, throws } from '../helpers/harness.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { createRuntime } from '../../factory/runtime/service.mjs'
import {
  adaptContractSnapshot,
  getContractSnapshot,
  listContractSnapshots,
  saveContractSnapshot,
} from '../../factory/runtime/contract-snapshots.mjs'
import { buildOrchestratorBrief, planDelegation } from '../../factory/runtime/orchestrator.mjs'
import { DEFAULT_CHECK_WHITELIST } from '../../factory/runtime/evidence.mjs'
import { TEST_PROVIDER, contract, scriptedLlm, testKeys } from './fake.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

export const required = [
  'runtime.orchestrator.plan_editor_gets_context',
  'runtime.orchestrator.plan_empty_space_direct_editor',
  'runtime.orchestrator.plan_teamlead_gets_watch',
  'runtime.orchestrator.plan_review_gets_snapshot_ref',
  'runtime.orchestrator.plan_limit_and_unknown_roles',
  'runtime.orchestrator.brief_hierarchy_structure_blockers_snapshots',
  'runtime.orchestrator.snapshot_save_list_get_adapt',
  'runtime.orchestrator.snapshot_invalid_rejected',
  'runtime.orchestrator.service_enqueues_delegation_and_snapshot',
  'runtime.orchestrator.thread_delegates_children_in_order',
  'runtime.orchestrator.plan_evidence_gets_gate',
]

const board = (over = {}) => ({
  state: 'done', summary: '', openTasks: [], knownIssues: [], checked: [], handoff: '', ...over,
})

const orchestrationContract = (over = {}) => contract({
  role: 'orchestrator',
  summary: 'Plan und Delegation stehen.',
  evidence: ['Lage: Hierarchie und Struktur gelesen'],
  scope: 'Ansicht umbauen und pruefen',
  acceptance: 'Ansicht gebaut, Crosscheck bestanden',
  tests: [],
  changeReasons: {},
  board: board({ summary: 'Delegation vorbereitet', checked: ['Lage'] }),
  plan: { steps: [{ id: 'delegate', title: 'Delegieren', purpose: 'Kinder starten', depends_on: [], expected_result: 'Ergebnisse', acceptance: 'Tests gruen' }], tests: ['Delegation startet Kinder'], chain: [{ role: 'thinker', perspective: 'Struktur', contribution: 'Kinder in Reihenfolge gebracht' }, { role: 'art-director', perspective: 'Wirkung', contribution: 'Wirkung fuer den Nutzer beschrieben' }] },
  ...over,
})

const json = (value) => ({ content: JSON.stringify(value) })

function makeRuntime({ replies = [], files = { 'app.txt': 'alt\n' } } = {}) {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-orch-'))
  const dir = path.join(baseDir, 'workspace')
  const targetDir = path.join(baseDir, 'target')
  fs.mkdirSync(dir, { recursive: true })
  fs.mkdirSync(targetDir, { recursive: true })
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel)
    fs.mkdirSync(path.dirname(abs), { recursive: true })
    fs.writeFileSync(abs, content)
  }
  const store = createStore({ file: ':memory:' })
  const eventLog = createEventLog()
  const workspace = createWorkspace({ root: dir })
  const skillEngine = createSkillEngine({ libraryDir: path.join(ROOT, 'factory/skill'), rolesDir: path.join(ROOT, 'factory/roles') })
  const llm = scriptedLlm(replies)
  let clock = 10000
  const runtime = createRuntime({
    store, eventLog, workspace, applyDir: targetDir,
    config: { maxSteps: 5, budgets: { requestTimeoutMs: 1000 } },
    skillEngine, llm, providers: [TEST_PROVIDER], env: {}, getValues: testKeys(),
    provider: 'testprov', rolesDir: path.join(ROOT, 'factory/roles'), root: baseDir,
    now: () => (clock += 1),
  })
  return {
    baseDir, dir, store, eventLog, workspace, llm, runtime,
    cleanup: () => { store.close(); fs.rmSync(baseDir, { recursive: true, force: true }) },
  }
}

test('runtime.orchestrator.plan_editor_gets_context', () => {
  const planned = planDelegation({ contract: { delegation: [{ role: 'editor', goal: 'Baue src/app.jsx.' }] }, workspaceEmpty: false, knownRoles: ['editor', 'kontext', 'orchestrator'] })
  eq(planned.map((entry) => entry.role), ['kontext', 'editor'])
  eq(planned[0].origin, 'auto-context')
  includes(planned[0].goal, 'Baue src/app.jsx.')
  eq(planned[1].origin, 'orchestrator')
  const already = planDelegation({ contract: { delegation: [{ role: 'kontext', goal: 'Sammle Kontext.' }, { role: 'editor', goal: 'Baue.' }] }, workspaceEmpty: false, knownRoles: ['editor', 'kontext'] })
  eq(already.map((entry) => entry.role), ['kontext', 'editor'])
  eq(already.filter((entry) => entry.origin === 'auto-context').length, 0)
})

test('runtime.orchestrator.plan_empty_space_direct_editor', () => {
  const planned = planDelegation({
    contract: { delegation: [{ role: 'editor', goal: 'Analysiere und lege app.txt an.' }] },
    workspaceEmpty: true,
    knownRoles: ['editor', 'kontext'],
  })
  eq(planned.map((entry) => entry.role), ['editor'])
  eq(planned[0].origin, 'orchestrator')
})

test('runtime.orchestrator.plan_teamlead_gets_watch', () => {
  const planned = planDelegation({ contract: { delegation: [{ role: 'team-lead', goal: 'Bereich src/ fuehren.' }] }, workspaceEmpty: false, knownRoles: ['team-lead', 'crosscheck', 'evil-twin'] })
  eq(planned.map((entry) => entry.role), ['team-lead', 'crosscheck'])
  eq(planned[1].origin, 'auto-watch')
  includes(planned[1].goal, 'Bereich src/ fuehren.')
  const watched = planDelegation({ contract: { delegation: [{ role: 'team-lead', goal: 'Bereich src/ fuehren.' }, { role: 'evil-twin', goal: 'Pruefe Bereich.' }] }, workspaceEmpty: false, knownRoles: ['team-lead', 'crosscheck', 'evil-twin'] })
  eq(watched.map((entry) => entry.role), ['team-lead', 'evil-twin'])
  eq(watched.filter((entry) => entry.origin === 'auto-watch').length, 0)
})

test('runtime.orchestrator.plan_review_gets_snapshot_ref', () => {
  const snap = '.factory/contracts/contract-job-1.json'
  const planned = planDelegation({
    contract: { delegation: [{ role: 'evil-twin', goal: 'Pruefe den Umbau.' }] },
    workspaceEmpty: false,
    knownRoles: ['evil-twin', 'editor'],
    snapshotPath: snap,
  })
  eq(planned[0].role, 'evil-twin')
  eq(planned[0].contractRef, snap)
  const editor = planDelegation({
    contract: { delegation: [{ role: 'editor', goal: 'Baue um.' }] },
    workspaceEmpty: true, knownRoles: ['editor'], snapshotPath: snap,
  })
  eq(editor[0].contractRef, null)
})

test('runtime.orchestrator.plan_limit_and_unknown_roles', () => {
  const raw = [
    { role: 'orchestrator', goal: 'Selbst.' },
    { role: 'gibt-es-nicht', goal: 'Unbekannt.' },
    { role: 'editor', goal: '  ' },
  ]
  const list = Array.from({ length: 12 }, (_, index) => ({ role: 'editor', goal: `Teil ${index}.` }))
  const planned = planDelegation({
    contract: { delegation: [...raw, ...list] },
    workspaceEmpty: true, knownRoles: ['orchestrator', 'editor', 'kontext'],
  })
  ok(planned.length <= 10)
  eq(planned.every((entry) => entry.role === 'editor'), true)
  notOk(planned.some((entry) => entry.role === 'orchestrator'))
  eq(planDelegation({}).length, 0)
})

test('runtime.orchestrator.brief_hierarchy_structure_blockers_snapshots', () => {
  const store = { listJobs: () => [
    {
      id: 'job-alt', role: 'editor', state: 'blocked', goal: 'Setze den Export um.', updatedAt: 5,
      result: { contract: { blockedReason: 'Export-Token fehlt in ENV.', findings: [] } },
    },
    { id: 'job-jetzt', role: 'orchestrator', state: 'running', goal: 'Aktuell.', updatedAt: 9, result: null },
  ] }
  const brief = buildOrchestratorBrief({
    store, job: { id: 'job-jetzt' },
    workspaceFiles: ['src/a.js', 'src/b.js', 'docs/readme.md'],
    roles: ['orchestrator', 'team-lead', 'editor', 'kontext', 'crosscheck'],
    snapshots: [{
      id: 'contract-job-alt', revision: 2, title: 'Export-Contract', derivedFrom: 'contract-alt',
      contract: { scope: 'Export bauen', acceptance: 'Export laeuft' },
    }],
  })
  includes(brief, '## Lage (echte Runtime-Daten; keine Dateiinhalte)')
  includes(brief, '### Rollenhierarchie')
  includes(brief, 'Leitung: orchestrator, team-lead')
  includes(brief, 'Umsetzung: editor')
  includes(brief, '### Projektstruktur')
  includes(brief, 'src/ 2')
  includes(brief, '### Fruehere Blocker und Ergebnisse (historisch)')
  includes(brief, 'Export-Token fehlt in ENV.')
  includes(brief, 'job-alt')
  notOk(brief.includes('Aktuell.'))
  includes(brief, 'contract-job-alt (r2, basiert auf contract-alt)')
  includes(brief, 'Export bauen')
  const empty = buildOrchestratorBrief({ store: { listJobs: () => [] }, job: null, workspaceFiles: [], roles: [] })
  includes(empty, 'Leerer Workspace ohne Dateien')
  includes(empty, 'Keine frueheren Blocker')
  includes(empty, 'Noch keine Contract-Snapshots')
})

test('runtime.orchestrator.snapshot_save_list_get_adapt', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-snap-'))
  try {
    const saved = saveContractSnapshot({
      workspaceRoot: dir,
      job: { id: 'job-abc', role: 'orchestrator', missionId: 'm1' },
      contract: orchestrationContract(),
      now: 1000,
    })
    eq(saved.id, 'contract-job-abc')
    eq(saved.revision, 1)
    eq(saved.path, '.factory/contracts/contract-job-abc.json')
    eq(saved.source.missionId, 'm1')
    eq(fs.existsSync(path.join(dir, saved.path)), true)
    eq(listContractSnapshots({ workspaceRoot: dir }).map((entry) => entry.id), [saved.id])
    eq(getContractSnapshot({ workspaceRoot: dir, id: saved.id }).contract.scope, 'Ansicht umbauen und pruefen')
    const adapted = adaptContractSnapshot({
      workspaceRoot: dir, id: saved.id, patch: { title: 'Umbau v2', summary: 'Angepasster Plan.' },
      knownRoles: ['orchestrator', 'editor'], now: 2000,
    })
    eq(adapted.revision, 2)
    eq(adapted.title, 'Umbau v2')
    eq(adapted.contract.summary, 'Angepasster Plan.')
    eq(adapted.createdAt, saved.createdAt)
    ok(adapted.updatedAt > saved.updatedAt)
    const archive = path.join(dir, '.factory/contracts/contract-job-abc.rev1.json')
    eq(fs.existsSync(archive), true)
    eq(JSON.parse(fs.readFileSync(archive, 'utf8')).revision, 1)
    eq(listContractSnapshots({ workspaceRoot: dir }).length, 1)
    const reused = saveContractSnapshot({
      workspaceRoot: dir, job: { id: 'job-def' },
      contract: orchestrationContract({ baseContractId: saved.id }), now: 3000,
    })
    eq(reused.id, saved.id)
    eq(reused.revision, 3)
    eq(reused.derivedFrom, null)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('runtime.orchestrator.snapshot_invalid_rejected', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-snap-bad-'))
  try {
    saveContractSnapshot({ workspaceRoot: dir, job: { id: 'job-x' }, contract: orchestrationContract(), now: 1 })
    eq(throws(() => getContractSnapshot({ workspaceRoot: dir, id: 'contract-fehlt' }), /fehlt/).code, 'contract_snapshot_missing')
    eq(throws(() => getContractSnapshot({ workspaceRoot: dir, id: 'X' }), /ungueltig/).code, 'bad_request')
    eq(throws(() => adaptContractSnapshot({ workspaceRoot: dir, id: 'contract-job-x', patch: { scope: '  ' } }), /leer/).code, 'contract_snapshot_invalid')
    eq(throws(() => adaptContractSnapshot({ workspaceRoot: dir, id: 'contract-job-x', patch: { role: 'editor' } }), /nicht anpassbar/).code, 'bad_request')
    eq(throws(() => adaptContractSnapshot({ workspaceRoot: dir, id: 'contract-job-x', patch: {} }), /mindestens/).code, 'bad_request')
    eq(listContractSnapshots({ workspaceRoot: dir })[0].revision, 1)
    eq(listContractSnapshots({}), [])
    eq(saveContractSnapshot({ workspaceRoot: '', contract: orchestrationContract() }), null)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('runtime.orchestrator.service_enqueues_delegation_and_snapshot', async () => {
  const h = makeRuntime({
    files: { 'src/app.txt': 'alt\n' },
    replies: [
      json(orchestrationContract({
        delegation: [
          { role: 'editor', goal: 'Aendere src/app.txt.' },
          { role: 'crosscheck', goal: 'Pruefe src/app.txt gegen die Abnahme.' },
        ],
      })),
      json(contract({ role: 'kontext', summary: 'Kontext gesammelt.', tests: [], changeReasons: {} })),
      json(contract({ role: 'editor', summary: 'Editor fertig.', tests: [], changeReasons: {} })),
      json(contract({ role: 'crosscheck', summary: 'Crosscheck gruen.', verdict: 'pass', findings: [], tests: [], changeReasons: {} })),
    ],
  })
  try {
    const parent = h.runtime.submitJob({ role: 'orchestrator', goal: 'Baue src/app.txt um.' })
    await h.runtime.tick({ max: 10 })
    const jobs = h.store.listJobs()
    eq(jobs.length, 4)
    const children = jobs.filter((job) => job.id !== parent.id)
    eq(children.map((job) => job.role), ['kontext', 'editor', 'crosscheck'])
    for (const child of children) {
      ok(child.goal.includes('Auftrag von orchestrator'))
      const assigned = h.eventLog.list().find((event) => event.type === 'job.assigned' && event.jobId === child.id)
      eq(assigned.payload.delegatedBy, parent.id)
      eq(assigned.payload.state, 'queued')
    }
    includes(children[2].goal, '.factory/contracts/contract-')
    includes(children[2].goal, 'ZUERST statisch vollstaendig')
    const snapshots = h.runtime.listContractSnapshots({})
    eq(snapshots.length, 1)
    eq(snapshots[0].source.jobId, parent.id)
    eq(snapshots[0].contract.role, 'orchestrator')
    eq(fs.existsSync(path.join(h.dir, snapshots[0].path)), true)
    const systemPrompt = h.llm.calls[0].messages[0].content
    includes(systemPrompt, '## Lage (echte Runtime-Daten; keine Dateiinhalte)')
    includes(systemPrompt, 'Dateien: 1;')
    eq(h.store.getJob(parent.id).state, 'complete')
    eq(children.every((job) => job.state === 'complete'), true)
  } finally {
    h.cleanup()
  }
})

test('runtime.orchestrator.plan_evidence_gets_gate', () => {
  const planned = planDelegation({
    contract: { delegation: [{ role: 'editor', goal: 'Besorge echte npm-test-Protokolle fuer tests/cli-test.mjs.' }] },
    workspaceEmpty: false,
    knownRoles: ['editor', 'kontext', 'gate'],
    snapshotPath: '.factory/contracts/contract-job-1.json',
  })
  eq(planned.map((entry) => entry.role), ['kontext', 'editor', 'gate'])
  eq(planned[2].origin, 'auto-evidence')
  includes(planned[2].goal, 'run_check')
  includes(planned[2].goal, 'tests/cli-test.mjs')
  eq(planned[2].contractRef, '.factory/contracts/contract-job-1.json')
  const parentOnly = planDelegation({
    contract: { delegation: [{ role: 'editor', goal: 'Setze die Aenderung um.' }] },
    workspaceEmpty: true, knownRoles: ['editor', 'gate'],
    parentGoal: 'Liefere die fehlenden Testprotokolle nach.',
  })
  eq(parentOnly.map((entry) => entry.role), ['editor', 'gate'])
  eq(parentOnly[1].origin, 'auto-evidence')
  const already = planDelegation({
    contract: { delegation: [{ role: 'gate', goal: 'Fuehre tests/cli-test.mjs mit run_check aus.' }, { role: 'editor', goal: 'Repariere.' }] },
    workspaceEmpty: true, knownRoles: ['editor', 'gate'],
  })
  eq(already.filter((entry) => entry.origin === 'auto-evidence').length, 0)
  const skeleton = planDelegation({
    contract: { delegation: [{ role: 'editor', goal: 'Fuehre tests/skeleton.test.mjs mit run_check aus.' }] },
    workspaceEmpty: false, knownRoles: ['editor', 'kontext', 'gate'],
  })
  eq(skeleton.map((entry) => entry.role), ['kontext', 'editor', 'gate'])
  eq(skeleton[2].origin, 'auto-evidence')
  includes(skeleton[2].goal, 'tests/skeleton.test.mjs')
  const noRole = planDelegation({
    contract: { delegation: [{ role: 'editor', goal: 'Liefere npm-test-Protokolle.' }] },
    workspaceEmpty: true, knownRoles: ['editor'],
  })
  eq(noRole.some((entry) => entry.role === 'gate'), false)
  const brief = buildOrchestratorBrief({ store: { listJobs: () => [] }, job: null, workspaceFiles: [], roles: ['editor', 'gate'], snapshots: [] })
  includes(brief, '### Ausfuehrungsrecht')
  includes(brief, 'gate und test-agent duerfen')
  for (const path of DEFAULT_CHECK_WHITELIST) {
    includes(brief, path)
  }
  includes(brief, 'kein Ausfuehrungsrecht')
})

test('runtime.orchestrator.thread_delegates_children_in_order', async () => {
  const perspectiveReply = (role, summary) => json(contract({ role, summary, tests: [], changeReasons: {}, board: board({ summary: 'Perspektive geliefert.' }), ...(role === 'thinker' ? { scope: 'Umbau planen', acceptance: 'Sichtbare Aenderung' } : {}) }))
  const h = makeRuntime({
    files: {},
    replies: [
      perspectiveReply('thinker', 'Struktur der Idee steht.'),
      perspectiveReply('art-director', 'Wirkung beschrieben.'),
      perspectiveReply('reason', 'Gegenprobe gemacht.'),
      json(orchestrationContract({ delegation: [{ role: 'editor', goal: 'Lege app.txt im leeren Space an.' }] })),
      json(contract({ role: 'editor', summary: 'Datei angelegt.', tests: [], changeReasons: {} })),
    ],
  })
  try {
    const thread = h.runtime.createThread({ role: 'orchestrator', title: 'Umbau' })
    const result = await h.runtime.postMessage({ threadId: thread.id, text: 'Starte den Umbau.' })
    eq(result.job.state, 'complete')
    eq(result.job.result.skillFindings, [], 'Orchestrator ohne Dateiaenderung wird nicht von diff-guard gedowngraded')
    eq(result.delegatedJobs.length, 1, 'leerer Space spawnt Editor direkt ohne Auto-Kontext')
    const child = result.delegatedJobs[0]
    eq(child.role, 'editor')
    eq(child.state, 'complete')
    includes(child.goal, '.factory/contracts/contract-')
    includes(child.goal, 'Auftrag von orchestrator')
    // Neues Projekt (leerer Workspace): erst die Perspektiven, dann der Vertrag.
    const jobs = h.store.listJobs()
    eq(jobs.map((job) => job.role), ['orchestrator', 'thinker', 'art-director', 'reason', 'editor'])
    eq(jobs.slice(0, 4).every((job) => job.state === 'complete'), true)
    includes(jobs[0].goal, '[planungskette]')
    includes(jobs[0].goal, 'Struktur der Idee steht.')
    includes(jobs[1].goal, 'Starte den Umbau.')
    includes(h.llm.calls[3].messages.at(-1).content, 'Die kreative Planungskette ist abgeschlossen')
    const messages = h.store.listMessages(thread.id)
    eq(messages.map((entry) => entry.author), ['user', 'assistant', 'assistant'])
    eq(messages[1].jobId, result.job.id)
    eq(messages[1].role, 'orchestrator')
    eq(messages[2].jobId, child.id)
    eq(messages[2].role, 'editor')
    eq(messages[2].text, 'Datei angelegt.')
    eq(messages[2].status, 'ok')
    const snapshots = h.runtime.listContractSnapshots({})
    eq(snapshots.length, 1)
    eq(snapshots[0].source.kind, 'thread')
    eq(snapshots[0].source.threadId, thread.id)
    eq(fs.existsSync(path.join(h.dir, snapshots[0].path)), true)
    const events = h.eventLog.list().filter((event) => event.type === 'job.assigned')
    eq(events.length, 5, 'Orchestrator, drei Perspektiven, ein Editor')
    const delegated = events.find((event) => event.jobId === child.id)
    eq(delegated.payload.delegatedBy, result.job.id)
    eq(h.llm.calls.length, 5)
    const childUsers = h.llm.calls[4].messages.filter((message) => message.role === 'user')
    eq(childUsers.length, 1, 'Kind startet ohne Thread-Historie')
    includes(childUsers[0].content, 'Kontrakt-Snapshot')
    includes(childUsers[0].content, 'Auftrag von orchestrator')
  } finally {
    h.cleanup()
  }
})
