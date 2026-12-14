// Engine: Aufgaben und Arme paaren, rotieren, Mock oder Live ausfuehren,
// Budget je Arm beachten, Ergebnis schreiben. Keine Modellqualitaet im Mock.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { readHistory, buildResult, writeResult, appendHistory } from './report.mjs'
import { config } from '../lib/store.mjs'
import { makeLiveCaller } from './live.mjs'
import { mockCall } from './mock.mjs'
import { runTask } from './pipeline.mjs'
import { ARM_DEFINITIONS, armById, rotatedOrder } from './mechanisms.mjs'
import { TASKS, TASK_SET_HASH, TASK_SET_VERSION } from './tasks.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

export class BudgetRequired extends Error {
  constructor() {
    super('Live-Modus braucht --budget-usd groesser 0; ohne Deckel startet kein Arm.')
    this.code = 'BUDGET_REQUIRED'
  }
}

function relationHints(history) {
  const hints = new Map()
  for (const run of history.runs || []) {
    for (const cell of run.hitZones?.taskXError?.top || []) {
      if (!hints.has(cell.row)) hints.set(cell.row, `${cell.row}: ${cell.col} (${cell.value}x bestaetigt)`)
    }
  }
  return hints
}

function armList(filter) {
  const wanted = filter?.length ? new Set([...filter, 'baseline']) : null
  return ARM_DEFINITIONS.filter((arm) => !wanted || wanted.has(arm.id))
}

export async function runBenchmark(options = {}) {
  const mode = options.mode === 'live' ? 'live' : 'mock'
  const seed = Number(options.seed) || 7
  const runsPerArm = Math.max(1, Number(options.runsPerArm) || config.optimization.measurement.runs)
  const tasks = options.tasks?.length ? TASKS.filter((task) => options.tasks.includes(task.id)) : TASKS
  const arms = armList(options.arms)
  if (!tasks.length) throw new Error('keine Aufgabe ausgewaehlt')
  if (!arms.some((arm) => arm.id === 'baseline')) throw new Error('baseline fehlt; ohne sie gibt es kein Paar')
  const outDir = path.resolve(ROOT, options.outDir || path.join('factory', 'data', 'benchmarks'))
  const historyFile = path.resolve(ROOT, options.historyFile || path.join(outDir, 'history.json'))
  const history = readHistory(historyFile)
  const hints = relationHints(history)
  const budgetUsd = Number(options.budgetUsd) || 0
  const maxCalls = Math.max(1, Number(options.maxCalls) || config.optimization.measurement.maxCalls)
  if (mode === 'live' && !(budgetUsd > 0)) throw new BudgetRequired()

  let caller
  let provider = 'mock'
  let model = 'stub/mock'
  let priceSource = null
  let endpoint = null
  if (mode === 'mock') {
    caller = async (args) => mockCall(args)
  } else {
    const live = makeLiveCaller({
      providerId: options.provider || 'nvidia',
      model: options.model || '',
      timeoutMs: Number(options.timeoutMs) || 90000,
    })
    caller = (args) => live.call(args)
    provider = live.provider
    model = live.model
    endpoint = live.endpoint
    priceSource = live.price?.source || 'keine Preistabelle'
  }

  const startedAt = new Date().toISOString()
  const runId = `bench-${startedAt.replace(/[:.]/g, '-')}-${seed}`
  const calls = []
  const outcomes = []
  const aborted = []
  const states = new Map(arms.map((arm) => [arm.id, { cache: new Map(), spent: 0, calls: 0, stopped: null }]))
  const warnings = []

  for (let taskIndex = 0; taskIndex < tasks.length; taskIndex += 1) {
    const task = tasks[taskIndex]
    for (let repetition = 1; repetition <= runsPerArm; repetition += 1) {
      const order = rotatedOrder(arms, taskIndex, repetition)
      for (const arm of order) {
        const state = states.get(arm.id)
        if (state.stopped) continue
        if (mode === 'live' && (state.calls >= maxCalls || (state.spent >= budgetUsd && state.spent > 0))) {
          state.stopped = state.calls >= maxCalls ? 'max-calls' : 'budget'
          if (!aborted.includes(arm.id)) aborted.push(arm.id)
          continue
        }
        const result = await runTask({
          task, arm, repetition, caller,
          cache: state.cache,
          relationHint: hints.get(task.id) || null,
          model, provider,
          retryRateLimit: mode !== 'live',
        })
        calls.push(...result.calls)
        outcomes.push(result.outcome)
        state.calls += result.calls.filter((call) => !call.cacheHit).length
        const costs = result.outcome.costUsd
        if (Number.isFinite(costs)) state.spent += costs
        else if (mode === 'live') state.unknownCost = true
        const rateLimited = result.calls.some((call) => call.transport?.class === 'rate_limit')
        if (mode === 'live' && rateLimited) {
          state.stopped = 'rate-limit'
          if (!aborted.includes(arm.id)) aborted.push(arm.id)
        }
      }
    }
  }
  for (const [id, state] of states) {
    if (state.unknownCost) warnings.push(`${id}: Kosten unbekannt, USD-Deckel nicht pruefbar; Call-Deckel ${maxCalls} gilt.`)
    if (state.stopped === 'rate-limit') warnings.push(`${id}: Rate-Limit, Arm gestoppt.`)
  }
  if (!calls.length) throw new Error('kein Call ausgefuehrt; kein Ergebnis')

  const run = {
    runId, startedAt, mode, seed, runsPerArm,
    taskSetVersion: TASK_SET_VERSION, taskSetHash: TASK_SET_HASH,
    taskCount: tasks.length, tasks: tasks.map((task) => task.id),
    arms, aborted, warnings, provider, model, endpoint,
    historyRuns: history.runs.length,
    budget: mode === 'live' ? { usd: budgetUsd, maxCalls } : null,
    priceSource,
    command: options.command || `node factory/bench/run.mjs --mode ${mode} --runs ${runsPerArm} --seed ${seed}`,
  }
  const result = buildResult({ run, calls, outcomes, history })
  const paths = writeResult(result, { outDir })
  appendHistory(historyFile, result)
  return { result, paths, outDir, historyFile }
}

export function availableArms() {
  return ARM_DEFINITIONS.map((arm) => arm.id)
}

export { armById }
