#!/usr/bin/env node
// Missions-CLI der Factory: startet eine Mission ohne HTTP-Server, arbeitet
// alle sieben Stufen ab und fasst das Ergebnis secret-frei zusammen. Keys
// werden nur indirekt ueber die Runtime gelesen; Werte erscheinen nie in Logs.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadConfig } from '../core/config.mjs'
import { ensureFactoryHome } from '../core/factory-home.mjs'
import { createWorkspaceRegistry } from '../runtime/workspaces.mjs'
import { createStoreRouter, migrateLegacyData } from '../runtime/store-router.mjs'
import { createSkillEngine } from '../skills/index.mjs'
import { createRuntime } from '../runtime/service.mjs'
import { MISSION_STAGES } from '../runtime/missions.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const USAGE = [
  'Aufruf: node factory/cli/mission.mjs --goal "<Ziel>" [Optionen]',
  'Optionen: --workspace <dir>, --target <dir>, --data-dir <dir>, --provider <id>,',
  '          --model <id>, --apply, --json, --max-ticks <n>, --help',
].join('\n')

function resolveDir(root, value, fallback) {
  const raw = String(value ?? '').trim() || fallback
  return path.isAbsolute(raw) ? path.normalize(raw) : path.resolve(root, raw)
}

function pickProvider(provider) {
  if (!provider || typeof provider !== 'object') return null
  const out = {}
  for (const key of ['providerId', 'model', 'keyName']) {
    if (typeof provider[key] === 'string' && provider[key]) out[key] = provider[key]
  }
  return Object.keys(out).length > 0 ? out : null
}

function pickAttempts(attempts) {
  if (!Array.isArray(attempts)) return []
  return attempts.map((entry) => ({
    keyName: typeof entry?.keyName === 'string' ? entry.keyName : null,
    code: typeof entry?.code === 'string' ? entry.code : null,
    status: Number.isInteger(entry?.status) ? entry.status : null,
  }))
}

function pickStrings(value) {
  return Array.isArray(value) ? value.filter((entry) => typeof entry === 'string') : []
}

function pickPromptPlan(plan) {
  if (!plan || typeof plan !== 'object' || Array.isArray(plan)) return null
  return {
    skillIds: pickStrings(plan.skillIds), baseParts: pickStrings(plan.baseParts),
    blockIds: pickStrings(plan.blockIds), intentIds: pickStrings(plan.intentIds),
    chars: Number.isInteger(plan.chars) ? plan.chars : null,
    budgetChars: Number.isInteger(plan.budgetChars) ? plan.budgetChars : null,
    budgetLower: Number.isInteger(plan.budgetLower) ? plan.budgetLower : null,
    budgetUpper: Number.isInteger(plan.budgetUpper) ? plan.budgetUpper : null,
  }
}

function pickProtocols(protocols) {
  if (!Array.isArray(protocols)) return []
  return protocols.map((entry) => ({
    path: typeof entry?.path === 'string' ? entry.path : '',
    command: typeof entry?.command === 'string' ? entry.command : '',
    exitCode: Number.isInteger(entry?.exitCode) ? entry.exitCode : null,
    ok: entry?.ok === true,
  }))
}

function pickTests(tests) {
  if (!Array.isArray(tests)) return []
  return tests.map((entry) => ({
    name: typeof entry?.name === 'string' ? entry.name : '',
    status: typeof entry?.status === 'string' ? entry.status : '',
  }))
}

function buildSummary({ runtime, missionId, applyResults, applyErrors }) {
  const { store, eventLog } = runtime
  const stored = store.getMission(missionId)
  const mission = stored
    ? { id: stored.id, state: stored.state, stageIndex: stored.stageIndex, stage: MISSION_STAGES[stored.stageIndex] ?? null }
    : { id: missionId, state: 'unknown', stageIndex: 0, stage: null }
  const jobs = store.listJobs().filter((job) => job.missionId === missionId)
  const ids = new Set(jobs.map((job) => job.id))
  const events = eventLog.list()
  const providerEvents = events
    .filter((event) => event.type === 'provider.resolved' && ids.has(event.jobId))
    .map((event) => {
      const payload = event.payload && typeof event.payload === 'object' ? event.payload : {}
      return {
        providerId: payload.providerId ?? null,
        model: payload.model ?? null,
        keyName: payload.keyName ?? null,
        keyNames: Array.isArray(payload.keyNames) ? payload.keyNames.filter((name) => typeof name === 'string') : [],
      }
    })
  const jobSummaries = jobs.map((job) => {
    const result = job.result && typeof job.result === 'object' ? job.result : {}
    const error = {}
    if (typeof result.code === 'string' && result.code) error.code = result.code
    if (typeof result.error === 'string' && result.error.trim()) error.message = result.error.trim().slice(0, 300)
    return {
      id: job.id, stage: job.stage, role: job.role, state: job.state, exit: job.exit ?? null,
      provider: pickProvider(result.provider), attempts: pickAttempts(result.attempts),
      error: Object.keys(error).length > 0 ? error : null,
      errorsCount: Array.isArray(result.errors) ? result.errors.length : 0,
      deliverableId: job.deliverable?.id ?? null,
      promptPlan: pickPromptPlan(result.promptPlan),
      testProtocols: pickProtocols(result.testProtocols),
      escalations: Array.isArray(result.escalations) ? result.escalations.length : 0,
    }
  })
  const deliverables = jobs.filter((job) => job.deliverable).map((job) => {
    const item = job.deliverable
    const report = item.report && typeof item.report === 'object' ? item.report : {}
    return {
      id: item.id, jobId: job.id, status: item.status,
      files: Array.isArray(item.files) ? item.files.filter((file) => typeof file === 'string') : [],
      summary: typeof report.summary === 'string' ? report.summary : '',
      tests: pickTests(report.tests),
      applied: Boolean(item.applied), appliedAt: item.appliedAt ?? null, appliedTo: item.appliedTo ?? null,
    }
  })
  return {
    mission, providerEvents, jobs: jobSummaries, deliverables,
    applied: applyResults, applyErrors,
    events: { count: events.length, lastSeq: eventLog.lastSeq() },
    ok: mission.state === 'done' && applyErrors.length === 0,
  }
}

export async function runMission(options = {}) {
  const {
    goal, workspaceDir, applyDir, dataDir, provider, model, apply = false,
    llm, config, providers, getValues, maxTicks = 100, now,
  } = options
  const env = options.env ?? process.env
  const rootDir = path.resolve(options.root ?? ROOT)
  const cleanGoal = typeof goal === 'string' ? goal.trim() : ''
  if (!cleanGoal) throw new Error('Mission braucht ein nicht-leeres Ziel (--goal)')
  if (!Number.isInteger(maxTicks) || maxTicks < 1) throw new Error('maxTicks muss eine ganze Zahl >= 1 sein')
  const layout = ensureFactoryHome({ root: rootDir, env })
  const workspacePath = resolveDir(rootDir, workspaceDir ?? env.FACTORY_WORKSPACE, layout.defaultWorkspaceDir)
  const dataPath = resolveDir(rootDir, dataDir ?? env.FACTORY_DATA_DIR, layout.dataDir)
  fs.mkdirSync(workspacePath, { recursive: true })
  fs.mkdirSync(dataPath, { recursive: true })
  const cfg = config ?? loadConfig({ env, root: rootDir })
  const rolesDir = path.join(rootDir, 'factory', 'roles')
  const skillEngine = createSkillEngine({ libraryDir: path.join(rootDir, 'factory', 'skill'), rolesDir })
  const applyTarget = resolveDir(rootDir, applyDir ?? env.FACTORY_APPLY_DIR, layout.defaultTargetDir)
  migrateLegacyData({ dataDir: dataPath })
  const registry = createWorkspaceRegistry({
    file: path.join(dataPath, 'registry.db'), rootDir, dataDir: dataPath, applyDir: applyTarget,
    workspaceRoot: workspacePath, env, now, managedRoot: layout.workspacesDir,
  })
  const router = createStoreRouter({ dataDir: dataPath, registry, now })
  const runtimeOptions = {
    router, config: cfg, skillEngine, env, root: rootDir, rolesDir,
    provider, model, applyDir: applyTarget, now,
    evolution: { routine: false }, evidenceDir: path.join(dataPath, 'evidence'),
  }
  if (llm !== undefined) runtimeOptions.llm = llm
  if (providers !== undefined) runtimeOptions.providers = providers
  if (getValues !== undefined) runtimeOptions.getValues = getValues
  try {
    const runtime = createRuntime(runtimeOptions)
    const submitted = runtime.submitMission({ goal: cleanGoal })
    const missionId = submitted.mission.id
    await runtime.tick({ max: maxTicks })
    const applyResults = []
    const applyErrors = []
    if (apply) {
      const open = runtime.store.listJobs()
        .filter((job) => job.missionId === missionId && job.deliverable && job.deliverable.applied !== true)
      for (const job of open) {
        const deliveryId = job.deliverable.id
        try {
          const result = await runtime.applyDeliverable(deliveryId)
          applyResults.push({
            deliveryId, applied: result?.applied ?? [], removed: result?.removed ?? [],
            target: result?.target ?? null, appliedAt: result?.appliedAt ?? null,
          })
        } catch (error) {
          applyErrors.push({ deliveryId, code: error?.code || 'apply_failed', message: String(error?.message || error).slice(0, 300) })
        }
      }
    }
    return buildSummary({ runtime, missionId, applyResults, applyErrors })
  } finally {
    router.close?.()
    registry.close?.()
  }
}

export function parseArgs(argv = []) {
  const options = { goal: '', apply: false, json: false, help: false, maxTicks: 100 }
  const valued = new Map([
    ['--goal', 'goal'], ['--workspace', 'workspaceDir'], ['--target', 'applyDir'],
    ['--data-dir', 'dataDir'], ['--provider', 'provider'], ['--model', 'model'], ['--max-ticks', 'maxTicks'],
  ])
  for (let index = 0; index < argv.length; index += 1) {
    let arg = argv[index]
    if (arg === '--apply') { options.apply = true; continue }
    if (arg === '--json') { options.json = true; continue }
    if (arg === '--help' || arg === '-h') { options.help = true; continue }
    let inline = null
    const eq = arg.indexOf('=')
    if (arg.startsWith('--') && eq > 0) { inline = arg.slice(eq + 1); arg = arg.slice(0, eq) }
    if (!valued.has(arg)) throw new Error(`unbekannte Option: ${arg}`)
    let value = inline
    if (value === null) {
      value = argv[index + 1]
      if (value === undefined) throw new Error(`Option ${arg} braucht einen Wert`)
      index += 1
    }
    if (String(value).trim() === '') throw new Error(`Option ${arg} braucht einen Wert`)
    options[valued.get(arg)] = value
  }
  if (options.help) return options
  options.goal = String(options.goal).trim()
  if (!options.goal) throw new Error('--goal fehlt')
  const ticks = Number(options.maxTicks)
  if (!Number.isInteger(ticks) || ticks < 1) throw new Error('--max-ticks muss eine ganze Zahl >= 1 sein')
  options.maxTicks = ticks
  return options
}

function formatSummary(summary) {
  const lines = [`Mission ${summary.mission.id}: ${summary.mission.state} (Stufe ${summary.mission.stageIndex + 1}/7 ${summary.mission.stage || '-'})`]
  for (const provider of summary.providerEvents) {
    const slots = provider.keyNames.length > 0 ? ` [${provider.keyNames.join(', ')}]` : ''
    lines.push(`Provider: ${provider.providerId} / ${provider.model} / Slot ${provider.keyName}${slots}`)
  }
  for (const job of summary.jobs) {
    const via = job.provider?.keyName ? ` ueber ${job.provider.keyName}` : ''
    const error = job.error ? ` — ${job.error.code || 'Fehler'}` : ''
    lines.push(`Job ${job.stage || '-'} ${job.role || '-'}: ${job.state} (Exit ${job.exit ?? '-'})${via}${error}`)
  }
  for (const item of summary.deliverables) {
    const target = item.applied ? `, angewendet in ${item.appliedTo}` : ''
    lines.push(`Lieferung ${item.id}: ${item.status}, Dateien: ${item.files.join(', ') || '-'}${target}`)
  }
  for (const result of summary.applied) {
    lines.push(`Angewendet: ${result.applied.join(', ') || '-'}${result.removed.length ? `, entfernt: ${result.removed.join(', ')}` : ''} → ${result.target}`)
  }
  for (const error of summary.applyErrors) lines.push(`Apply-Fehler ${error.deliveryId}: ${error.code}`)
  lines.push(`Ergebnis: ${summary.ok ? 'ok' : 'nicht ok'}`)
  return lines.join('\n')
}

function printSummary(summary) {
  console.log(formatSummary(summary))
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  let options
  try {
    options = parseArgs(process.argv.slice(2))
  } catch (error) {
    console.error(`mission: ${error?.message || error}`)
    process.exitCode = 2
  }
  if (options) {
    if (options.help) {
      console.log(USAGE)
    } else {
      runMission(options)
        .then((summary) => {
          if (options.json) console.log(JSON.stringify(summary))
          else printSummary(summary)
          process.exitCode = summary.ok ? 0 : 1
        })
        .catch((error) => {
          console.error(`mission: ${error?.message || error}`)
          process.exitCode = 1
        })
    }
  }
}
