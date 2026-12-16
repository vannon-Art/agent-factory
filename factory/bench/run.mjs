#!/usr/bin/env node
// Ein Befehl, zwei Betriebsarten. Mock ist Standard und braucht nichts.
// Live nur mit --live und --budget-usd; Schluessel ausschliesslich aus der
// Umgebung.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { runBenchmark, BudgetRequired } from './engine.mjs'
import { TASKS } from './tasks.mjs'
import { ARM_IDS } from './mechanisms.mjs'
import { config } from '../lib/store.mjs'
import { ERROR_CLASS_IDS } from './errors.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const argv = process.argv.slice(2)
const value = (name, fallback = '') => {
  const index = argv.indexOf(name)
  return index > -1 ? argv[index + 1] : fallback
}
const list = (name) => {
  const raw = value(name, '')
  return raw ? raw.split(',').map((entry) => entry.trim()).filter(Boolean) : null
}

if (argv.includes('--list')) {
  console.log(`TASKS  ${TASKS.length}`)
  for (const task of TASKS) console.log(`  ${task.id} — ${task.title}`)
  console.log(`ARMS  ${ARM_IDS.join(', ')}`)
  console.log(`ERRORS  ${ERROR_CLASS_IDS.join(', ')}`)
  process.exit(0)
}

const mode = argv.includes('--live') || value('--mode', 'mock') === 'live' ? 'live' : 'mock'
const budgetUsd = Number(value('--budget-usd', '0')) || 0
if (mode === 'live' && !(budgetUsd > 0)) {
  console.error('Live-Modus braucht --budget-usd groesser 0. Ohne Deckel startet kein Arm.')
  console.error('Beispiel: node factory/bench/run.mjs --live --budget-usd 2 --runs 2 --max-calls 20')
  process.exit(2)
}

const options = {
  mode,
  runsPerArm: Number(value('--runs', String(config.optimization.measurement.runs))) || config.optimization.measurement.runs,
  seed: Number(value('--seed', '7')) || 7,
  tasks: list('--tasks'),
  arms: list('--arms'),
  outDir: value('--out', config.optimization.measurement.outputDir),
  historyFile: value('--history', ''),
  budgetUsd,
  maxCalls: Number(value('--max-calls', String(config.optimization.measurement.maxCalls))) || config.optimization.measurement.maxCalls,
  provider: value('--provider', process.env.FACTORY_BENCH_PROVIDER || config.optimization.measurement.provider),
  model: value('--model', process.env.FACTORY_BENCH_MODEL || config.optimization.measurement.model),
  timeoutMs: Number(value('--timeout', String(config.optimization.measurement.timeoutMs))) || config.optimization.measurement.timeoutMs,
  command: `node factory/bench/run.mjs ${argv.join(' ')}`.trim(),
}

try {
  const { result, paths } = await runBenchmark(options)
  console.log(`BENCH   ${result.runId} mode=${result.mode} tasks=${result.taskCount} arms=${Object.keys(result.arms).length} calls=${result.calls.length}`)
  for (const lever of result.levers) {
    const ci = lever.pass.ci
    const interval = ci.low === null ? 'KI n/a' : `KI [${ci.low.toFixed(3)}; ${ci.high.toFixed(3)}]`
    console.log(`HEBEL   ${lever.arm} — ${lever.verdict}: Pass ${lever.pass.delta >= 0 ? '+' : ''}${lever.pass.delta.toFixed(3)} (${interval}), Falsch-Pass ${lever.falsePass.delta.toFixed(3)}, nötig ${lever.requiredRuns ?? 'n/a'}`)
  }
  if (result.aborted.length) console.log(`STOPP   ${result.aborted.join(', ')} — Budget oder Rate-Limit`)
  console.log(`JSON    ${path.relative(ROOT, paths.jsonPath)}`)
  console.log(`SUMMARY ${path.relative(ROOT, paths.mdPath)}`)
  process.exit(0)
} catch (error) {
  if (error instanceof BudgetRequired || error?.code === 'BUDGET_REQUIRED') {
    console.error(error.message)
    process.exit(2)
  }
  if (error?.code === 'NO_KEY') {
    console.error('Kein Schluessel in der Umgebung. Live startet nicht ohne Key; es wurde nichts gesendet.')
    process.exit(3)
  }
  console.error(`BENCH ABBRUCH: ${error.message}`)
  process.exit(1)
}
