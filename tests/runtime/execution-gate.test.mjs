// Pflichtfaelle fuer die Runtime-Ausfuehrung der Gate-Rolle: echte npm-test-
// Protokolle ueber npm, Whitelist fuer Skripte, Eskalation und die
// Bindung von Gate-Behauptungen an Skript-Aliasse.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, includes, throws } from '../helpers/harness.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { createRuntime } from '../../factory/runtime/service.mjs'
import { createToolRunner } from '../../factory/runtime/tools.mjs'
import {
  DEFAULT_SCRIPT_ALLOWLIST, normalizeScriptAllowlist, normalizeScriptName, verifyGateClaims,
} from '../../factory/runtime/evidence.mjs'
import { TEST_PROVIDER, scriptedLlm, testKeys, toolCall } from './fake.mjs'

export const required = [
  'runtime.execution.script_allowlist_defaults_and_aliases',
  'runtime.execution.npm_test_protocol_captured',
  'runtime.execution.npm_test_failure_blocks_gate',
  'runtime.execution.script_not_whitelisted_escalates',
  'runtime.execution.run_check_requires_exactly_one_target',
  'runtime.execution.script_claims_need_explicit_alias',
  'runtime.execution.script_allowlist_configurable',
  'runtime.execution.missing_script_reports_reason',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const rolesDir = path.join(ROOT, 'factory/roles')
const libraryDir = path.join(ROOT, 'factory/skill')

const SUITE = [
  "console.log('suite-a: 3 Pruefungen gruen')",
  "console.error('suite-b: Hinweis auf stderr')",
  'process.exit(0)',
  '',
].join('\n')

function writeTree(dir, files) {
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel)
    fs.mkdirSync(path.dirname(abs), { recursive: true })
    fs.writeFileSync(abs, content)
  }
}

function gateContract(over = {}) {
  return {
    role: 'gate', status: 'complete',
    summary: 'Endabnahme mit echtem npm-test-Protokoll bestanden.',
    evidence: ['npm test: Exit 0, stdout suite-a'],
    tests: [{ name: 'npm test', status: 'passed', evidence: 'npm test, Exit 0' }],
    board: {
      state: 'done', summary: 'Abnahme abgeschlossen.', openTasks: [], knownIssues: [],
      checked: ['npm test'], handoff: '',
    },
    ...over,
  }
}

const gateReply = (value) => ({ content: JSON.stringify(value) })

function makeGate({ files = {}, scripts = { test: 'node tests/all.mjs' }, config = {}, replies = [] } = {}) {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-exec-'))
  const dir = path.join(baseDir, 'workspace')
  const targetDir = path.join(baseDir, 'target')
  fs.mkdirSync(dir, { recursive: true })
  fs.mkdirSync(targetDir, { recursive: true })
  writeTree(dir, { 'package.json': JSON.stringify({ name: 'ziel', version: '1.0.0', scripts }), ...files })
  const store = createStore({ file: ':memory:' })
  const eventLog = createEventLog()
  const workspace = createWorkspace({ root: dir })
  const skillEngine = createSkillEngine({ libraryDir, rolesDir })
  const llm = scriptedLlm(replies)
  const evidenceDir = path.join(baseDir, 'evidence')
  let clock = 10000
  const runtime = createRuntime({
    store, eventLog, workspace, applyDir: targetDir,
    config: { maxSteps: 8, budgets: { requestTimeoutMs: 1000 }, ...config },
    skillEngine, llm, providers: [TEST_PROVIDER], env: {}, getValues: testKeys(),
    provider: 'testprov', rolesDir, root: baseDir, now: () => (clock += 1), evidenceDir,
  })
  return {
    baseDir, dir, evidenceDir, store, eventLog, workspace, llm, runtime,
    cleanup: () => { store.close(); fs.rmSync(baseDir, { recursive: true, force: true }) },
  }
}

test('runtime.execution.script_allowlist_defaults_and_aliases', () => {
  eq([...DEFAULT_SCRIPT_ALLOWLIST], ['test'])
  eq(normalizeScriptName('test'), 'test')
  eq(normalizeScriptName(' npm test '), 'test')
  eq(normalizeScriptName('npm run test:unit'), 'test:unit')
  eq(normalizeScriptName('node --run test'), 'test')
  eq(normalizeScriptName('test; rm -rf .'), null)
  eq(normalizeScriptName('geheim'), 'geheim')
  eq(normalizeScriptAllowlist(['test', 'npm run test:unit', 'test; rm -rf .']), ['test', 'test:unit'])
  eq(normalizeScriptAllowlist([]), ['test'])
  eq(normalizeScriptAllowlist('test'), ['test'])
})

test('runtime.execution.npm_test_protocol_captured', async () => {
  const h = makeGate({ files: { 'tests/all.mjs': SUITE }, replies: [
    toolCall('run_check', { script: 'test' }, 'c1'),
    gateReply(gateContract()),
  ] })
  try {
    const job = h.runtime.submitJob({ role: 'gate', goal: 'Fuehre npm test aus und belege das Protokoll.', stage: 'final-gate' })
    const outcome = await h.runtime.runNext()
    eq(outcome.state, 'complete')
    eq(outcome.exit, 0)
    const stored = h.store.getJob(job.id)
    const [protocol] = stored.result.testProtocols
    eq(protocol.kind, 'script')
    eq(protocol.path, 'npm:test')
    eq(protocol.script, 'test')
    eq(protocol.command, 'npm run --silent test')
    eq(protocol.exitCode, 0)
    eq(protocol.ok, true)
    includes(protocol.stdout, 'suite-a: 3 Pruefungen gruen')
    includes(protocol.stderr, 'suite-b: Hinweis auf stderr')
    ok(typeof protocol.protocolFile === 'string' && fs.existsSync(protocol.protocolFile))
    eq(JSON.parse(fs.readFileSync(protocol.protocolFile, 'utf8')).script, 'test')
    eq(stored.result.skillFindings, [])
    eq(stored.result.escalations, undefined)
    const toolMessage = h.llm.calls[1].messages.find((msg) => msg.role === 'tool')
    includes(toolMessage.content, '"script":"test"')
    includes(toolMessage.content, '"exitCode":0')
  } finally { h.cleanup() }
})

test('runtime.execution.npm_test_failure_blocks_gate', async () => {
  const failing = [
    "console.log('suite-a: 1 gruen')",
    "console.error('suite-b: 2 gescheitert')",
    'process.exit(3)',
    '',
  ].join('\n')
  const h = makeGate({ files: { 'tests/all.mjs': failing }, replies: [
    toolCall('run_check', { script: 'test' }, 'c1'),
    gateReply(gateContract({
      status: 'blocked',
      blockedReason: 'npm test endet mit Exit 3 (suite-b: 2 gescheitert).',
      evidence: ['npm test: Exit 3, stderr suite-b: 2 gescheitert'],
      tests: [{ name: 'npm test', status: 'failed', evidence: 'npm test, Exit 3' }],
    })),
  ] })
  try {
    const job = h.runtime.submitJob({ role: 'gate', goal: 'Fuehre npm test aus.', stage: 'final-gate' })
    const outcome = await h.runtime.runNext()
    eq(outcome.state, 'blocked')
    eq(outcome.exit, 96)
    const stored = h.store.getJob(job.id)
    const [protocol] = stored.result.testProtocols
    eq(protocol.exitCode, 3)
    eq(protocol.ok, false)
    includes(protocol.stdout, 'suite-a: 1 gruen')
    includes(protocol.stderr, 'suite-b: 2 gescheitert')
    eq(stored.result.skillFindings, [])
    includes(stored.result.contract.blockedReason, 'Exit 3')
  } finally { h.cleanup() }
})

test('runtime.execution.script_not_whitelisted_escalates', async () => {
  const marker = "import fs from 'node:fs'\nfs.writeFileSync('marker.txt', 'gelaufen')\n"
  const h = makeGate({
    files: { 'tests/all.mjs': marker },
    scripts: { test: 'node tests/all.mjs', postinstall: 'node tests/all.mjs' },
    replies: [
      toolCall('run_check', { script: 'postinstall' }, 'c1'),
      toolCall('run_check', { script: 'test; touch pwned' }, 'c2'),
      gateReply(gateContract({
        status: 'blocked',
        blockedReason: 'Skript postinstall steht nicht auf der Pruefliste.',
        tests: [{ name: 'npm:postinstall', status: 'not_run', evidence: 'check_not_whitelisted' }],
      })),
    ],
  })
  try {
    const job = h.runtime.submitJob({ role: 'gate', goal: 'Fuehre postinstall aus.', stage: 'final-gate' })
    const outcome = await h.runtime.runNext()
    eq(outcome.state, 'blocked')
    const stored = h.store.getJob(job.id)
    eq(stored.result.testProtocols, undefined)
    eq(stored.result.escalations.length, 2)
    eq(stored.result.escalations[0].code, 'check_not_whitelisted')
    eq(stored.result.escalations[0].requested, 'npm:postinstall')
    eq(stored.result.escalations[0].allowed, ['npm:test'])
    eq(stored.result.escalations[1].code, 'check_not_whitelisted')
    ok(!fs.existsSync(path.join(h.dir, 'marker.txt')), 'nicht freigegebenes Skript wurde nicht ausgefuehrt')
    ok(!fs.existsSync(path.join(h.dir, 'pwned')), 'Kommando-Injektion wurde nicht ausgefuehrt')
    const toolMessages = h.llm.calls[2].messages.filter((msg) => msg.role === 'tool')
    eq(toolMessages.length, 2)
    includes(toolMessages[0].content, 'check_not_whitelisted')
  } finally { h.cleanup() }
})

test('runtime.execution.run_check_requires_exactly_one_target', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-exec-args-'))
  try {
    const gate = createToolRunner({ workspace: createWorkspace({ root: dir }), role: 'gate' })
    const none = throws(() => gate.execute('run_check', {}), /path/)
    eq(none.code, 'tool_failed')
    const both = throws(() => gate.execute('run_check', { path: 'tests/cli-test.mjs', script: 'test' }), /path oder script/)
    eq(both.code, 'tool_failed')
    const badScript = throws(() => gate.execute('run_check', { script: 42 }), /script/)
    eq(badScript.code, 'tool_failed')
    const badPath = throws(() => gate.execute('run_check', { path: '   ' }), /path/)
    eq(badPath.code, 'tool_failed')
    eq(gate.protocols, [])
    eq(gate.escalations, [])
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('runtime.execution.script_claims_need_explicit_alias', () => {
  const protocols = [{ path: 'npm:test', script: 'test', command: 'npm run --silent test', exitCode: 0, ok: true }]
  const claim = (name) => verifyGateClaims({
    role: 'gate', protocols,
    contract: { tests: [{ name, status: 'passed', evidence: 'Exit 0' }] },
  })
  eq(claim('npm test'), [])
  eq(claim('npm:test'), [])
  eq(claim('node --run test'), [])
  eq(claim('package.json#test'), [])
  const fileClaim = claim('tests/cli-test.mjs')
  eq(fileClaim.length, 1)
  eq(fileClaim[0].code, 'test_without_protocol')
  const failed = verifyGateClaims({
    role: 'gate', protocols: [{ ...protocols[0], exitCode: 2, ok: false }],
    contract: { tests: [{ name: 'npm test', status: 'passed', evidence: 'behauptet' }] },
  })
  eq(failed[0].code, 'protocol_contradicts_claim')
})

test('runtime.execution.missing_script_reports_reason', async () => {
  const h = makeGate({
    scripts: {},
    replies: [
      toolCall('run_check', { script: 'test' }, 'c1'),
      gateReply(gateContract({
        status: 'blocked', blockedReason: 'npm test: kein Testskript in package.json.',
        tests: [{ name: 'npm test', status: 'not_run', evidence: 'npm test nicht ausfuehrbar' }],
      })),
    ],
  })
  try {
    const job = h.runtime.submitJob({ role: 'gate', goal: 'Fuehre npm test aus.', stage: 'final-gate' })
    const outcome = await h.runtime.runNext()
    eq(outcome.state, 'blocked')
    const [protocol] = h.store.getJob(job.id).result.testProtocols
    eq(protocol.script, 'test')
    eq(protocol.ok, false)
    ok(protocol.exitCode !== 0 && protocol.exitCode !== null)
    includes(protocol.stderr, 'kein Testskript oder npm-Fehler')
    includes(protocol.stderr, 'package.json')
    eq(h.store.getJob(job.id).result.skillFindings, [])
  } finally { h.cleanup() }
})

test('runtime.execution.script_allowlist_configurable', async () => {
  const h = makeGate({
    files: { 'tests/unit.mjs': "console.log('unit-suite: gruen')\n" },
    scripts: { test: 'node tests/all.mjs', 'test:unit': 'node tests/unit.mjs' },
    config: { checkScripts: ['test', 'test:unit'] },
    replies: [
      toolCall('run_check', { script: 'npm run test:unit' }, 'c1'),
      gateReply(gateContract({
        evidence: ['npm run test:unit: Exit 0, stdout unit-suite'],
        tests: [{ name: 'npm run test:unit', status: 'passed', evidence: 'npm run test:unit, Exit 0' }],
      })),
    ],
  })
  try {
    const job = h.runtime.submitJob({ role: 'gate', goal: 'Fuehre test:unit aus.', stage: 'final-gate' })
    const outcome = await h.runtime.runNext()
    eq(outcome.state, 'complete')
    const stored = h.store.getJob(job.id)
    const [protocol] = stored.result.testProtocols
    eq(protocol.path, 'npm:test:unit')
    eq(protocol.script, 'test:unit')
    eq(protocol.command, 'npm run --silent test:unit')
    eq(protocol.exitCode, 0)
    includes(protocol.stdout, 'unit-suite: gruen')
    eq(stored.result.skillFindings, [])
    const defaultGate = makeGate({
      files: { 'tests/unit.mjs': "console.log('unit-suite: gruen')\n" }, scripts: { 'test:unit': 'node tests/unit.mjs' },
      replies: [
        toolCall('run_check', { script: 'test:unit' }, 'c1'),
        gateReply(gateContract({ status: 'blocked', blockedReason: 'test:unit nicht freigegeben.', tests: [] })),
      ],
    })
    try {
      defaultGate.runtime.submitJob({ role: 'gate', goal: 'Fuehre test:unit ohne Freigabe aus.', stage: 'final-gate' })
      const blocked = await defaultGate.runtime.runNext()
      eq(blocked.state, 'blocked')
      const escalations = defaultGate.store.listJobs()[0].result.escalations
      eq(escalations.length, 1)
      eq(escalations[0].requested, 'npm:test:unit')
      eq(escalations[0].allowed, ['npm:test'])
      eq(defaultGate.store.listJobs()[0].result.testProtocols, undefined)
    } finally { defaultGate.cleanup() }
    ok(stored.result.testProtocols.length > 0, 'konfigurierte Freigabe muss ein Protokoll liefern')
  } finally { h.cleanup() }
})
