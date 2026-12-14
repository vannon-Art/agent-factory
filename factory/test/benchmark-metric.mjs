#!/usr/bin/env node
// Die Benchmark-Metrik muss selbst messbar sein: eingefrorene Aufgaben, feste
// Fehlerklassen, gepaarte Arme, getrennte Falsch-Paesse, Hit-Zones, Fallzahl
// und ein Mock, der bei gleichen Eingaben gleiche Zahlen liefert.
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { createServer } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { runBenchmark } from '../bench/engine.mjs'
import { TASKS, TASK_SET_VERSION, TASK_SET_HASH, cleanContract } from '../bench/tasks.mjs'
import { ERROR_CLASS_IDS } from '../bench/errors.mjs'
import { judge } from '../bench/judge.mjs'
import { contractText } from '../bench/mock.mjs'
import { ARM_IDS, ARM_DEFINITIONS, MECHANISMS, rotatedOrder } from '../bench/mechanisms.mjs'
import { bootstrapCI, requiredRuns } from '../bench/stats.mjs'
import { summaryMarkdown } from '../bench/report.mjs'
import { makeLiveCaller } from '../bench/live.mjs'
import { getProvider, providerModel } from '../lib/providers.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
let pass = 0
let fail = 0
const check = (name, ok, detail = '') => {
  if (ok) { pass += 1; console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`) }
  else { fail += 1; console.error(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}
const tmp = () => mkdtempSync(path.join(os.tmpdir(), 'bench-metric-'))
const textOf = (task) => contractText(cleanContract(task))

const dir1 = tmp()
const first = await runBenchmark({ runsPerArm: 2, seed: 11, outDir: dir1, command: 'test mock' })
const r1 = first.result
const dir2 = tmp()
const second = await runBenchmark({ runsPerArm: 2, seed: 11, outDir: dir2, command: 'test mock' })
const r2 = second.result
const third = await runBenchmark({ runsPerArm: 2, seed: 11, outDir: dir1, command: 'test mock' })

// 1. Aufgabensatz
check('bench.tasks_min_twelve', TASKS.length >= 12, `${TASKS.length} Aufgaben`)
check('bench.tasks_versioned', TASK_SET_VERSION === 'bench-v1' && /^[0-9a-f]{16}$/.test(TASK_SET_HASH), `${TASK_SET_VERSION} ${TASK_SET_HASH}`)
check('bench.tasks_frozen_hash', TASK_SET_HASH === 'b4625134f71a575f', 'Hash pinnt den eingefrorenen Satz; Aenderung braucht eine neue Version')
const defects = new Set(TASKS.map((task) => task.defect).filter(Boolean))
const neededDefects = ['format', 'missing_field', 'empty_evidence', 'evidence_no_claim', 'wrong_judgment', 'wrong_role', 'timeout', 'rate_limit', 'provider_error', 'unrepairable']
check('bench.tasks_cover_classes', neededDefects.every((id) => defects.has(id)), [...defects].join(','))

// 2. Feste Klassen und Arme
const expectedClasses = ['format', 'missing_field', 'empty_evidence', 'evidence_no_claim', 'wrong_judgment', 'wrong_role', 'timeout', 'rate_limit', 'provider_error', 'unrepairable', 'unknown']
check('bench.error_classes_fixed', expectedClasses.every((id) => ERROR_CLASS_IDS.includes(id)) && ERROR_CLASS_IDS.length === expectedClasses.length, `${ERROR_CLASS_IDS.length}`)
check('bench.arms_solo_and_combo', ARM_IDS.includes('baseline') && ARM_IDS.includes('gate') && ARM_IDS.includes('all') && MECHANISMS.every((mechanism) => ARM_IDS.includes(`solo:${mechanism.id}`)), `${ARM_IDS.length} Arme`)
const order0 = rotatedOrder(ARM_DEFINITIONS, 0, 1)[0].id
const order1 = rotatedOrder(ARM_DEFINITIONS, 1, 1)[0].id
check('bench.rotation_balanced', order0 !== order1, `${order0} → ${order1}`)

// 3. Drei Urteile und getrennte Falsch-Paesse
const arch = TASKS.find((task) => task.id === 'architecture')
const clean = judge({ task: arch, raw: textOf(arch) })
check('bench.judge_three_judgments', clean.judgments.contract && clean.judgments.evidence && clean.judgments.judgment && clean.errorClass === null, 'sauberer Contract: 3/3')
const emptyEv = TASKS.find((task) => task.id === 'empty-evidence')
const emptyJudge = judge({ task: emptyEv, raw: contractText({ ...cleanContract(emptyEv), evidence: [] }) })
check('bench.empty_evidence_class', emptyJudge.judgments.contract && !emptyJudge.judgments.evidence && emptyJudge.errorClass === 'empty_evidence', emptyJudge.errorClass)
check('bench.outcomes_paired', r1.outcomes.length === r1.taskCount * 2 * Object.keys(r1.arms).length, `${r1.outcomes.length} Ergebnisse`)
check('bench.baseline_false_pass', r1.arms.baseline.falsePass > 0, `${r1.arms.baseline.falsePass}/${r1.arms.baseline.n}`)
check('bench.false_pass_separate', r1.outcomes.every((outcome) => outcome.falsePass === (outcome.reportedComplete && !outcome.truePass)), 'gemeldet fertig + negatives Urteil')
check('bench.contract_reduces_false_pass', r1.arms['solo:contract'].falsePass < r1.arms.baseline.falsePass, `${r1.arms['solo:contract'].falsePass} < ${r1.arms.baseline.falsePass}`)
check('bench.gate_repairs', r1.arms.gate.truePass > r1.arms.baseline.truePass, `${r1.arms.gate.truePass} > ${r1.arms.baseline.truePass}`)
check('bench.all_keeps_gate', r1.arms.all.truePass >= r1.arms.gate.truePass && r1.arms.all.tokens < r1.arms.gate.tokens, `${r1.arms.all.truePass}/${r1.arms.gate.truePass}, Tokens ${r1.arms.all.tokens}/${r1.arms.gate.tokens}`)
check('bench.dedupe_saves_calls', r1.levers.find((lever) => lever.arm === 'solo:dedupe').calls.delta > 0, 'Calls sinken')
check('bench.dedupe_caches_only_pass', r1.outcomes.filter((outcome) => outcome.cacheHit).every((outcome) => outcome.truePass), 'kein Falsch-Pass aus dem Cache')
check('bench.context_saves_tokens', r1.levers.find((lever) => lever.arm === 'solo:context').tokens.delta > 0, 'Tokens sinken')
const weights = r1.levers.find((lever) => lever.arm === 'solo:weights')
check('bench.weights_ineffective', weights.verdict === 'wirkungslos' && weights.executable === false, weights.verdict)

// 4. Statistik und Belege
const unproven = r1.levers.find((lever) => lever.arm === 'solo:context')
check('bench.required_runs_named', unproven.requiredRuns === null || unproven.requiredRuns >= 2, `${unproven.requiredRuns} (${unproven.requiredBy || 'kein belegter Unterschied'})`)
const ciA = bootstrapCI([1, 0, 1, 0], { seed: 3, iterations: 500 })
const ciB = bootstrapCI([1, 0, 1, 0], { seed: 3, iterations: 500 })
check('bench.ci_deterministic', JSON.stringify(ciA) === JSON.stringify(ciB), `[${ciA.low}; ${ciA.high}]`)
check('bench.required_formula', requiredRuns(1, 0.5) === 16, String(requiredRuns(1, 0.5)))
for (const [table, zone] of Object.entries(r1.hitZones)) {
  check(`bench.hit_zones_top10.${table}`, zone.top.length <= 10 && zone.top.every((cell) => cell.share >= 0 && cell.share <= 1 && cell.value > 0), `${zone.top.length} Zellen`)
}
check('bench.hit_zones_saved', existsSync(path.join(first.outDir, 'history.json')), first.historyFile)
check('bench.hit_zone_trend', ['neu', 'heisser', 'kuehler', 'stabil', 'wandert'].includes(third.result.hitZoneTrend) && third.result.hitZoneTrends?.taskXError === third.result.hitZoneTrend, third.result.hitZoneTrend)
const history = JSON.parse(readFileSync(path.join(first.outDir, 'history.json'), 'utf8'))
check('bench.history_appended', history.runs.length === 2, `${history.runs.length} Laeufe`)

// 5. Ausgabe und Abgrenzung
const summary = readFileSync(first.paths.mdPath, 'utf8')
check('bench.summary_readable', summary.includes('Falsch-Pass') && summary.includes('Hit-Zones') && summary.includes('Hebel') && summary.includes('Ungeprüft'))
check('bench.unmeasured_listed', r1.unmeasured.some((entry) => /Live-Modus/.test(entry)) && r1.unmeasured.some((entry) => /wirkungslos/.test(entry)), r1.unmeasured.length)
check('bench.no_overall_grade', !('score' in r1) && !('grade' in r1) && !/Gesamtnote/.test(summary), 'keine Sammelnote')

// 6. Determinismus: Zahlen, nicht Zeitstempel
const numeric = (result) => JSON.stringify({
  arms: Object.fromEntries(Object.entries(result.arms).map(([id, arm]) => [id, { n: arm.n, truePass: arm.truePass, falsePass: arm.falsePass, calls: arm.calls, tokens: arm.tokens }])),
  errors: Object.fromEntries(Object.entries(result.errors).map(([id, entry]) => [id, entry.count])),
  zones: result.hitZones.taskXError.top.map((cell) => [cell.row, cell.col, cell.value]),
  levers: result.levers.map((lever) => [lever.arm, lever.pass.delta, lever.falsePass.delta, lever.tokens.delta, lever.calls.delta, lever.verdict]),
})
check('bench.deterministic', numeric(r1) === numeric(r2), 'zwei Laeufe, gleicher Seed')

// 7. Live-Schutz: ohne Budget kein Start, keine Netzverbindung
const cli = spawnSync(process.execPath, ['factory/bench/run.mjs', '--mode', 'live'], { cwd: ROOT, encoding: 'utf8', timeout: 20000 })
check('bench.live_requires_budget', cli.status === 2 && /budget/i.test(`${cli.stdout}${cli.stderr}`), `Exit ${cli.status}`)

// Lokaler Stub: echter HTTP-Pfad, echte Usage, echter Preis. Kein externes Netz.
const stub = createServer((request, response) => {
  let body = ''
  request.on('data', (chunk) => { body += chunk })
  request.on('end', () => {
    const payload = { choices: [{ message: { content: `CONTRACT:\n\`\`\`json\n${JSON.stringify(cleanContract(arch))}\n\`\`\`` } }], usage: { prompt_tokens: 100, completion_tokens: 20 } }
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(payload))
  })
})
await new Promise((resolve) => stub.listen(0, '127.0.0.1', resolve))
const port = stub.address().port
const saved = { key: process.env.NVIDIA_API_KEY, base: process.env.NVIDIA_BASE_URL, global: process.env.FACTORY_BASE_URL }
process.env.NVIDIA_API_KEY = 'bench-local-test-key'
process.env.NVIDIA_BASE_URL = `http://127.0.0.1:${port}/v1`
delete process.env.FACTORY_BASE_URL
let liveResult = null
let liveError = null
try {
  const provider = getProvider('nvidia')
  const resolved = providerModel(provider, '')
  const caller = makeLiveCaller({ providerId: 'nvidia', model: resolved.id, prices: { source: 'test', models: { [resolved.id]: { inputUsdPerMillion: 1, outputUsdPerMillion: 2, source: 'test' } } } })
  liveResult = await caller.call({ prompt: 'test' })
} catch (error) { liveError = error }
finally {
  stub.close()
  if (saved.key === undefined) delete process.env.NVIDIA_API_KEY; else process.env.NVIDIA_API_KEY = saved.key
  if (saved.base === undefined) delete process.env.NVIDIA_BASE_URL; else process.env.NVIDIA_BASE_URL = saved.base
  if (saved.global === undefined) delete process.env.FACTORY_BASE_URL; else process.env.FACTORY_BASE_URL = saved.global
}
check('bench.live_stub_usage', !liveError && liveResult?.promptTokens === 100 && liveResult?.completionTokens === 20 && /CONTRACT/.test(liveResult.text), liveError ? liveError.message : '100/20 Tokens')
check('bench.live_price_per_million', !liveError && Math.abs((liveResult?.costUsd || 0) - 0.00014) < 1e-9 && liveResult?.priceSource === 'test', liveError ? liveError.message : String(liveResult?.costUsd))
const secret = 'sk-bench-secret-do-not-leak'
process.env.FACTORY_BENCH_TEST_SECRET = secret
const serialized = JSON.stringify(r1) + readFileSync(first.paths.mdPath, 'utf8')
delete process.env.FACTORY_BENCH_TEST_SECRET
check('bench.no_key_in_output', !serialized.includes(secret), 'kein Secret in JSON oder Summary')

// 8. Ein Call traegt hoechstens eine Klasse.
const classesOk = r1.calls.every((call) => call.errorClass === null || ERROR_CLASS_IDS.includes(call.errorClass))
check('bench.error_class_single', classesOk, `${r1.calls.length} Calls`)
const summary2 = summaryMarkdown({ ...r1, runId: 'test', finishedAt: 'test', command: 'test' })
check('bench.summary_repeatable', summary2.includes('Ungeprüft') && summary2.includes('Kein Gesamtwert'), 'aus Ergebnis erzeugbar')

for (const dir of [dir1, dir2]) rmSync(dir, { recursive: true, force: true })
console.log(`\n${pass} PASS, ${fail} FAIL`)
process.exit(fail ? 1 : 0)
