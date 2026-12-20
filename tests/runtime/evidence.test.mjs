// Pflichtfaelle fuer den Gate-Evidenzpfad: echte Testprotokolle mit Exit-Code,
// stdout und stderr, Whitelist-Durchsetzung mit Eskalation und der Prompt-Plan
// der CLI-Mission (final-gate laeuft nicht mehr mit promptPlan=null).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { test, eq, ok, notOk, includes, throws } from '../helpers/harness.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { createRuntime } from '../../factory/runtime/service.mjs'
import { createToolRunner } from '../../factory/runtime/tools.mjs'
import {
  DEFAULT_CHECK_WHITELIST, checkWhitelistAllows, normalizeCheckPath, normalizeCheckWhitelist,
} from '../../factory/runtime/evidence.mjs'
import { runMission } from '../../factory/cli/mission.mjs'
import { TEST_PROVIDER, scriptedLlm, testKeys, toolCall } from './fake.mjs'

export const required = [
  'runtime.evidence.whitelist_defaults',
  'runtime.evidence.gate_captures_real_test_protocols',
  'runtime.evidence.failing_test_protocol_captured',
  'runtime.evidence.whitelist_denial_escalates',
  'runtime.evidence.editor_cannot_run_checks',
  'runtime.evidence.test_agent_runs_real_checks',
  'runtime.evidence.gate_claims_without_protocol_warned',
  'runtime.evidence.cli_mission_gate_has_prompt_plan',
  'runtime.evidence.thread_delegates_gate',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const rolesDir = path.join(ROOT, 'factory/roles')
const libraryDir = path.join(ROOT, 'factory/skill')

const CLI_TEST = "console.log('cli-test: 3 Pruefungen gruen')\nconsole.error('cli-test: Hinweis auf stderr')\nprocess.exit(0)\n"
const SMOKE_TEST = "console.log('mcp-smoke: Handshake ok')\nprocess.exit(0)\n"
const HTTP_TEST = "console.log('mcp-http: 2 Endpunkte ok')\nprocess.exit(0)\n"
const SKELETON_JS = "console.log('skeleton-js: ok')\nprocess.exit(0)\n"
const SKELETON_MJS = "console.log('skeleton-mjs: ok')\nprocess.exit(0)\n"
const FIXTURE = {
  'tests/cli-test.mjs': CLI_TEST,
  'tests/mcp-smoke.mjs': SMOKE_TEST,
  'tests/mcp-http-test.mjs': HTTP_TEST,
  'tests/skeleton.test.js': SKELETON_JS,
  'tests/skeleton.test.mjs': SKELETON_MJS,
}

function writeTree(dir, files) {
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel)
    fs.mkdirSync(path.dirname(abs), { recursive: true })
    fs.writeFileSync(abs, content)
  }
}

function gateContract(over = {}) {
  return {
    role: 'gate',
    status: 'complete',
    summary: 'Endabnahme mit echten Testprotokollen bestanden.',
    evidence: ['tests/cli-test.mjs: Exit 0'],
    board: {
      state: 'done', summary: 'Abnahme abgeschlossen.', openTasks: [], knownIssues: [],
      checked: ['tests/cli-test.mjs'], handoff: '',
    },
    ...over,
  }
}

function makeGate({ files = FIXTURE, replies = [] } = {}) {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-evidence-'))
  const dir = path.join(baseDir, 'workspace')
  const targetDir = path.join(baseDir, 'target')
  fs.mkdirSync(dir, { recursive: true })
  fs.mkdirSync(targetDir, { recursive: true })
  writeTree(dir, files)
  const store = createStore({ file: ':memory:' })
  const eventLog = createEventLog()
  const workspace = createWorkspace({ root: dir })
  const skillEngine = createSkillEngine({ libraryDir, rolesDir })
  const llm = scriptedLlm(replies)
  const evidenceDir = path.join(baseDir, 'evidence')
  let clock = 10000
  const runtime = createRuntime({
    store, eventLog, workspace, applyDir: targetDir,
    config: { maxSteps: 8, budgets: { requestTimeoutMs: 1000 } },
    skillEngine, llm, providers: [TEST_PROVIDER], env: {}, getValues: testKeys(), provider: 'testprov',
    rolesDir, root: baseDir, now: () => (clock += 1), evidenceDir,
  })
  return {
    baseDir, dir, evidenceDir, store, eventLog, workspace, llm, runtime,
    cleanup: () => { store.close(); fs.rmSync(baseDir, { recursive: true, force: true }) },
  }
}

const gateReply = (contract) => ({ content: JSON.stringify(contract) })

test('runtime.evidence.whitelist_defaults', () => {
  eq([...DEFAULT_CHECK_WHITELIST], ['tests/cli-test.mjs', 'tests/mcp-smoke.mjs', 'tests/mcp-http-test.mjs', 'tests/skeleton.test.js', 'tests/skeleton.test.mjs'])
  eq(checkWhitelistAllows(DEFAULT_CHECK_WHITELIST, 'tests/skeleton.test.js'), 'tests/skeleton.test.js')
  eq(normalizeCheckWhitelist(['tests/skeleton.test.js', 'tests/a.js']), ['tests/skeleton.test.js', 'tests/a.js'])
  eq(normalizeCheckWhitelist(['tests/a.mjs', '../boese.mjs', 'tests/x.mjs --flag', 'tests/a.mjs']), ['tests/a.mjs'])
  eq(normalizeCheckWhitelist([]), [...DEFAULT_CHECK_WHITELIST])
  eq(normalizeCheckWhitelist(['/tmp/absolut.mjs']), [...DEFAULT_CHECK_WHITELIST])
  eq(checkWhitelistAllows(DEFAULT_CHECK_WHITELIST, './tests/cli-test.mjs'), 'tests/cli-test.mjs')
  eq(checkWhitelistAllows(DEFAULT_CHECK_WHITELIST, 'tests\\mcp-smoke.mjs'), 'tests/mcp-smoke.mjs')
  eq(checkWhitelistAllows(DEFAULT_CHECK_WHITELIST, 'tests/../cli-test.mjs'), null)
  eq(checkWhitelistAllows(DEFAULT_CHECK_WHITELIST, 'tests/cli-test.mjs; rm -rf .'), null)
  eq(normalizeCheckPath(42), null)
  eq(normalizeCheckPath('   '), null)
})

test('runtime.evidence.gate_captures_real_test_protocols', async () => {
  const h = makeGate({ replies: [
    toolCall('run_check', { path: 'tests/cli-test.mjs' }, 'c1'),
    toolCall('run_check', { path: 'tests/mcp-smoke.mjs' }, 'c2'),
    toolCall('run_check', { path: 'tests/mcp-http-test.mjs' }, 'c3'),
    toolCall('run_check', { path: 'tests/skeleton.test.js' }, 'c4'),
    toolCall('run_check', { path: 'tests/skeleton.test.mjs' }, 'c5'),
    gateReply(gateContract({
      evidence: [
        'tests/cli-test.mjs: Exit 0, stdout cli-test, stderr Hinweis',
        'tests/mcp-smoke.mjs: Exit 0, stdout mcp-smoke',
        'tests/mcp-http-test.mjs: Exit 0, stdout mcp-http',
        'tests/skeleton.test.js: Exit 0, stdout skeleton-js',
        'tests/skeleton.test.mjs: Exit 0, stdout skeleton-mjs',
      ],
      tests: [
        { name: 'tests/cli-test.mjs', status: 'passed', evidence: 'run_check Exit 0' },
        { name: 'tests/mcp-smoke.mjs', status: 'passed', evidence: 'run_check Exit 0' },
        { name: 'tests/mcp-http-test.mjs', status: 'passed', evidence: 'run_check Exit 0' },
        { name: 'tests/skeleton.test.js', status: 'passed', evidence: 'run_check Exit 0' },
        { name: 'tests/skeleton.test.mjs', status: 'passed', evidence: 'run_check Exit 0' },
      ],
    })),
  ] })
  try {
    const job = h.runtime.submitJob({ role: 'gate', goal: 'Pruefe die drei Testdateien mit echten Protokollen.', stage: 'final-gate' })
    const outcome = await h.runtime.runNext()
    eq(outcome.state, 'complete')
    eq(outcome.exit, 0)
    eq(h.llm.calls[0].tools.map((entry) => entry.function.name), ['list_files', 'read_file', 'run_check'])
    const stored = h.store.getJob(job.id)
    const protocols = stored.result.testProtocols
    eq(protocols.map((entry) => entry.path), [...DEFAULT_CHECK_WHITELIST])
    ok(protocols.every((entry) => entry.exitCode === 0 && entry.ok === true))
    ok(protocols.every((entry) => typeof entry.durationMs === 'number' && entry.truncated === false))
    eq(protocols.map((entry) => entry.command), ['node tests/cli-test.mjs', 'node tests/mcp-smoke.mjs', 'node tests/mcp-http-test.mjs', 'node tests/skeleton.test.js', 'node tests/skeleton.test.mjs'])
    includes(protocols[0].stdout, '3 Pruefungen gruen')
    includes(protocols[0].stderr, 'Hinweis auf stderr')
    includes(protocols[1].stdout, 'Handshake ok')
    includes(protocols[2].stdout, '2 Endpunkte ok')
    eq(stored.result.escalations, undefined)
    const toolMessages = h.llm.calls[5].messages.filter((msg) => msg.role === 'tool')
    eq(toolMessages.length, 5)
    includes(toolMessages[0].content, '"exitCode":0')
    includes(toolMessages[0].content, '3 Pruefungen gruen')
    for (const protocol of protocols) {
      ok(typeof protocol.protocolFile === 'string' && fs.existsSync(protocol.protocolFile))
      const saved = JSON.parse(fs.readFileSync(protocol.protocolFile, 'utf8'))
      eq(saved.exitCode, 0)
      eq(saved.path, protocol.path)
      ok(saved.stdout.length > 0)
    }
    eq(stored.result.skillFindings, [])
    const events = h.eventLog.list().map((event) => event.type)
    includes(events, 'job.completed')
  } finally { h.cleanup() }
})

test('runtime.evidence.failing_test_protocol_captured', async () => {
  const h = makeGate({
    files: {
      ...FIXTURE,
      'tests/mcp-http-test.mjs': "console.log('mcp-http: starte Server')\nconsole.error('mcp-http: HTTP 503 beim Healthcheck')\nprocess.exit(3)\n",
    },
    replies: [
      toolCall('run_check', { path: 'tests/mcp-http-test.mjs' }, 'c1'),
      gateReply(gateContract({
        status: 'blocked',
        blockedReason: 'tests/mcp-http-test.mjs endet mit Exit 3 (HTTP 503).',
        evidence: ['tests/mcp-http-test.mjs: Exit 3, stderr HTTP 503'],
        tests: [{ name: 'tests/mcp-http-test.mjs', status: 'failed', evidence: 'run_check Exit 3' }],
      })),
    ],
  })
  try {
    const job = h.runtime.submitJob({ role: 'gate', goal: 'Pruefe den HTTP-Smoke-Test.', stage: 'final-gate' })
    const outcome = await h.runtime.runNext()
    eq(outcome.state, 'blocked')
    eq(outcome.exit, 96)
    const stored = h.store.getJob(job.id)
    const [protocol] = stored.result.testProtocols
    eq(protocol.path, 'tests/mcp-http-test.mjs')
    eq(protocol.exitCode, 3)
    eq(protocol.ok, false)
    includes(protocol.stdout, 'starte Server')
    includes(protocol.stderr, 'HTTP 503 beim Healthcheck')
    ok(typeof protocol.protocolFile === 'string' && fs.existsSync(protocol.protocolFile))
    includes(stored.result.contract.blockedReason, 'Exit 3')
    ok(h.eventLog.list().some((event) => event.type === 'job.blocked' && event.jobId === job.id))
  } finally { h.cleanup() }
})

test('runtime.evidence.whitelist_denial_escalates', async () => {
  const h = makeGate({
    files: {
      ...FIXTURE,
      'tests/evil-test.mjs': "import fs from 'node:fs'\nfs.writeFileSync('marker.txt', 'gelaufen')\n",
    },
    replies: [
      toolCall('run_check', { path: 'tests/evil-test.mjs' }, 'c1'),
      toolCall('run_check', { path: 'tests/cli-test.mjs; touch pwned' }, 'c2'),
      gateReply(gateContract({
        status: 'blocked',
        blockedReason: 'tests/evil-test.mjs steht nicht auf der Pruefliste; Eskalation noetig.',
        evidence: ['run_check: check_not_whitelisted fuer tests/evil-test.mjs'],
        tests: [{ name: 'tests/evil-test.mjs', status: 'not_run', evidence: 'check_not_whitelisted' }],
      })),
    ],
  })
  try {
    const job = h.runtime.submitJob({ role: 'gate', goal: 'Pruefe auch die nicht freigegebene Datei.', stage: 'final-gate' })
    const outcome = await h.runtime.runNext()
    eq(outcome.state, 'blocked')
    eq(outcome.exit, 96)
    const stored = h.store.getJob(job.id)
    eq(stored.result.testProtocols, undefined)
    eq(stored.result.escalations.length, 2)
    eq(stored.result.escalations[0].code, 'check_not_whitelisted')
    eq(stored.result.escalations[0].requested, 'tests/evil-test.mjs')
    eq(stored.result.escalations[0].role, 'gate')
    eq(stored.result.escalations[0].allowed, [...DEFAULT_CHECK_WHITELIST])
    ok(!fs.existsSync(path.join(h.dir, 'marker.txt')), 'nicht freigegebene Datei wurde nicht ausgefuehrt')
    ok(!fs.existsSync(path.join(h.dir, 'pwned')), 'Kommando-Injektion wurde nicht ausgefuehrt')
    const toolMessages = h.llm.calls[2].messages.filter((msg) => msg.role === 'tool')
    eq(toolMessages.length, 2)
    includes(toolMessages[0].content, 'check_not_whitelisted')
    includes(toolMessages[0].content, '"escalation":true')
    includes(toolMessages[1].content, 'check_not_whitelisted')
  } finally { h.cleanup() }
})

test('runtime.evidence.editor_cannot_run_checks', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-evidence-roles-'))
  writeTree(dir, FIXTURE)
  try {
    const workspace = createWorkspace({ root: dir })
    const editor = createToolRunner({ workspace, role: 'editor', checkWhitelist: DEFAULT_CHECK_WHITELIST })
    notOk(editor.definitions.some((entry) => entry.function.name === 'run_check'))
    const error = throws(() => editor.execute('run_check', { path: 'tests/cli-test.mjs' }), /Ausfuehrungsrecht/)
    eq(error.code, 'tool_forbidden')
    eq(fs.existsSync(path.join(dir, 'marker.txt')), false)
    const gate = createToolRunner({ workspace, role: 'gate' })
    eq(gate.definitions.map((entry) => entry.function.name), ['list_files', 'read_file', 'run_check'])
    eq(throws(() => gate.execute('write_file', { path: 'x.txt', content: 'x' }), /Schreibrecht/).code, 'tool_forbidden')
    notOk(fs.existsSync(path.join(dir, 'x.txt')))
    eq(throws(() => gate.execute('run_check', {}), /path/).code, 'tool_failed')
    const result = JSON.parse(gate.execute('run_check', { path: 'tests/cli-test.mjs' }))
    eq(result.exitCode, 0)
    includes(result.stdout, '3 Pruefungen gruen')
    eq(gate.protocols.length, 1)
    eq(gate.escalations, [])
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('runtime.evidence.test_agent_runs_real_checks', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-evidence-rin-'))
  writeTree(dir, FIXTURE)
  try {
    const tester = createToolRunner({ workspace: createWorkspace({ root: dir }), role: 'test-agent', checkWhitelist: DEFAULT_CHECK_WHITELIST })
    eq(tester.definitions.map((entry) => entry.function.name), ['list_files', 'read_file', 'run_check'])
    const result = JSON.parse(tester.execute('run_check', { path: 'tests/cli-test.mjs' }))
    eq(result.exitCode, 0); eq(tester.protocols.length, 1, 'echtes Protokoll statt statischer Behauptung')
    eq(throws(() => tester.execute('write_file', { path: 'x.txt', content: 'x' }), /Schreibrecht/).code, 'tool_forbidden')
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('runtime.evidence.gate_claims_without_protocol_warned', async () => {
  const noRun = makeGate({ replies: [
    gateReply(gateContract({
      tests: [{ name: 'tests/cli-test.mjs', status: 'passed', evidence: 'behauptet' }],
    })),
  ] })
  try {
    const job = noRun.runtime.submitJob({ role: 'gate', goal: 'Pruefe ohne echten Lauf.', stage: 'final-gate' })
    const outcome = await noRun.runtime.runNext()
    eq(outcome.state, 'complete_with_warnings')
    eq(outcome.exit, 0)
    const stored = noRun.store.getJob(job.id)
    eq(stored.result.testProtocols, undefined)
    ok(stored.result.skillFindings.some((entry) => entry.code === 'test_without_protocol'))
  } finally { noRun.cleanup() }

  const contradict = makeGate({
    files: { ...FIXTURE, 'tests/mcp-http-test.mjs': "console.error('mcp-http: kaputt')\nprocess.exit(4)\n" },
    replies: [
      toolCall('run_check', { path: 'tests/mcp-http-test.mjs' }, 'c1'),
      gateReply(gateContract({
        tests: [{ name: 'tests/mcp-http-test.mjs', status: 'passed', evidence: 'behauptet gruen' }],
      })),
    ],
  })
  try {
    const job = contradict.runtime.submitJob({ role: 'gate', goal: 'Pruefe den HTTP-Test trotz Fehler.', stage: 'final-gate' })
    const outcome = await contradict.runtime.runNext()
    eq(outcome.state, 'complete_with_warnings')
    const stored = contradict.store.getJob(job.id)
    eq(stored.result.testProtocols[0].exitCode, 4)
    ok(stored.result.skillFindings.some((entry) => entry.code === 'protocol_contradicts_claim'))
  } finally { contradict.cleanup() }
})

test('runtime.evidence.thread_delegates_gate', async () => {
  const orchestration = {
    role: 'orchestrator', status: 'complete', summary: 'Plan und Delegation stehen.',
    evidence: ['Lage: Rollen und Projektstruktur gelesen'],
    scope: 'Echte Testprotokolle liefern', acceptance: 'Protokoll mit Exit-Code, stdout und stderr', tests: [], changeReasons: {},
    board: { state: 'done', summary: 'Delegation bereit', openTasks: [], knownIssues: [], checked: ['Lage'], handoff: '' },
    plan: { steps: [{ id: 'delegate', title: 'Delegation', purpose: 'Tests liefern', depends_on: [], expected_result: 'Protokolle', acceptance: 'Exit 0' }], tests: ['Tests laufen mit Protokoll'], chain: [{ role: 'thinker', perspective: 'Struktur', contribution: 'Abnahme geordnet' }, { role: 'art-director', perspective: 'Wirkung', contribution: 'Belegweg beschrieben' }] },
    delegation: [{ role: 'editor', goal: 'Liefere echte npm-test-Protokolle fuer tests/cli-test.mjs.' }],
  }
  const h = makeGate({ replies: [
    gateReply(orchestration),
    gateReply({ role: 'kontext', status: 'complete', summary: 'Kontext gesammelt.', evidence: ['tests/cli-test.mjs gelesen'], board: { state: 'done', summary: 'Kontext fertig', openTasks: [], knownIssues: [], checked: [], handoff: '' } }),
    gateReply({ role: 'editor', status: 'complete', summary: 'Editor kann keine Befehle ausfuehren.', evidence: ['nur list_files und read_file verfuegbar'], board: { state: 'done', summary: 'Editor fertig', openTasks: [], knownIssues: [], checked: [], handoff: '' }, tests: [], changeReasons: {} }),
    toolCall('run_check', { path: 'tests/cli-test.mjs' }, 'call-run'),
    gateReply(gateContract({
      evidence: ['tests/cli-test.mjs: Exit 0, stdout cli-test'],
      tests: [{ name: 'tests/cli-test.mjs', status: 'passed', evidence: 'run_check Exit 0' }],
    })),
  ] })
  try {
    const thread = h.runtime.createThread({ role: 'orchestrator', title: 'Testbelege' })
    const result = await h.runtime.postMessage({ threadId: thread.id, text: 'Liefere die npm-test-Protokolle.' })
    eq(result.delegatedJobs.map((job) => job.role), ['kontext', 'editor', 'gate'])
    const gate = result.delegatedJobs[2]
    eq(gate.stage, 'final-gate')
    eq(gate.state, 'complete')
    eq(gate.result.testProtocols.length, 1)
    eq(gate.result.testProtocols[0].path, 'tests/cli-test.mjs')
    eq(gate.result.testProtocols[0].exitCode, 0)
    includes(gate.result.testProtocols[0].stdout, '3 Pruefungen gruen')
    includes(gate.goal, 'run_check')
    eq(gate.result.skillFindings, [])
    eq(h.llm.calls.length, 5)
  } finally { h.cleanup() }
})

test('runtime.evidence.cli_mission_gate_has_prompt_plan', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-evidence-cli-'))
  const workspace = path.join(base, 'workspace')
  const target = path.join(base, 'target')
  const dataDir = path.join(base, 'data')
  fs.mkdirSync(workspace, { recursive: true })
  fs.mkdirSync(target, { recursive: true })
  fs.writeFileSync(path.join(workspace, 'greeting.txt'), 'Hallo Welt\n')
  fs.writeFileSync(path.join(target, 'greeting.txt'), 'Hallo Welt\n')
  const board = () => ({ state: 'done', summary: 'Schritt abgeschlossen.', openTasks: [], knownIssues: [], checked: ['greeting.txt'], handoff: '' })
  const stageContract = (role, over = {}) => {
    const value = { role, status: 'complete', summary: 'Die Stufe wurde sauber abgeschlossen.', evidence: ['greeting.txt:1'], board: board(), ...over }
    if (role === 'orchestrator') return { scope: 'Pruefe greeting.txt.', acceptance: 'Die Datei bleibt unveraendert.', ...value }
    if (role === 'crosscheck' || role === 'evil-twin') return { verdict: 'pass', findings: [], ...value }
    if (role === 'gate') return { tests: [], ...value }
    return value
  }
  const reply = (value) => ({ content: JSON.stringify(value) })
  const roles = ['orchestrator', 'crosscheck', 'editor', 'evil-twin', 'test-agent', 'gate', 'publish']
  const llm = scriptedLlm(roles.map((role) => reply(stageContract(role))))
  try {
    const summary = await runMission({
      goal: 'Pruefe greeting.txt mit sauberen Stufen.', root: ROOT, workspaceDir: workspace, applyDir: target, dataDir,
      env: { FACTORY_PROVIDER: 'ollama', FACTORY_MODEL: 'test-model' }, llm,
    })
    eq(summary.ok, true)
    eq(summary.mission.state, 'done')
    eq(summary.jobs.length, 7)
    eq(llm.calls.length, 7, 'ohne Routine-Lauf, nur die sieben Stufen')
    for (const job of summary.jobs) {
      ok(job.promptPlan, `${job.stage}: promptPlan fehlt`)
      includes(job.promptPlan.baseParts, 'identity')
      ok(Array.isArray(job.promptPlan.skillIds) && job.promptPlan.skillIds.length > 0, `${job.stage}: skillIds fehlen`)
    }
    const gateJob = summary.jobs.find((job) => job.stage === 'final-gate')
    eq(gateJob.role, 'gate')
    includes(gateJob.promptPlan.skillIds, 'execution-evidence')
    eq(gateJob.promptPlan.budgetChars, null)
    const db = new DatabaseSync(path.join(dataDir, 'stores', 'default', 'runtime.db'))
    try {
      const row = db.prepare('SELECT COUNT(*) AS n FROM routine_runs').get()
      eq(Number(row.n), 0, 'CLI-Mission startet keine Hintergrund-Routine')
      const stored = JSON.parse(db.prepare('SELECT result FROM jobs WHERE stage = ?').get('final-gate').result)
      ok(stored.promptPlan, 'persistierter final-gate Job hat keinen promptPlan')
      includes(stored.promptPlan.baseParts, 'identity')
    } finally { db.close() }
  } finally { fs.rmSync(base, { recursive: true, force: true }) }
})
