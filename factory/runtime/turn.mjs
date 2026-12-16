// Der Turn: Rolle -> Skills -> Anbieter/Key -> Werkzeugschleife -> Vertrag ->
// Skill-Befunde -> Lieferung -> Fortschritt -> Abschluss. Jeder Ausgang endet
// in einem benannten Zustand, einem Exit-Code und einem Ereignis; nichts
// wartet auf eine Freigabe.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateContract } from '../core/contract.mjs'
import { EXIT, exitCodeForReason, exitCodeForStatus } from '../core/status.mjs'
import { createDeliverable } from '../delivery/deliverable.mjs'
import { buildReport } from '../delivery/report.mjs'
import { applySkillProgress } from '../skills/progression.mjs'
import { RuntimeError } from './errors.mjs'
import { resolveProvider } from './providers.mjs'
import { createToolRunner } from './tools.mjs'

const DEFAULT_ROLES_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'roles')
const ROLE_RE = /^[a-z0-9][a-z0-9-]*$/
const CONTINUE_STATUS = new Set(['complete', 'complete_with_warnings'])
export const CONTRACT_RULES = [
  'Du arbeitest als Agent der Factory. Antworte am Ende mit genau einem JSON-Objekt (Ergebnisvertrag) und sonst nichts.',
  'Pflichtfelder: role, status, summary, evidence (Liste konkreter Belege; eine leere Liste wird als Warnung gemeldet), board {state, summary, openTasks, knownIssues, checked, handoff} mit state aus working, idle, blocked, done.',
  'Rollenspezifisch: orchestrator, department-manager, team-lead, thinker und atomizer brauchen scope und acceptance; crosscheck, evil-twin und red-team brauchen verdict (pass, pass_with_notes, block) und findings [{problem, ...}].',
  'Status: complete, complete_with_warnings, partial (braucht missingInput), blocked (braucht blockedReason), invalid_input oder invalid_output (braucht reason).',
  'Bei Dateiaenderungen: tests: [{name, status: "passed", evidence}] und changeReasons: { "<pfad>": "<begruendung>" } mitgeben.',
  'Der Bericht muss pruefbar sein: summary mit mindestens drei Woertern und Satzzeichen am Ende, bei Dateiaenderungen mindestens ein Test mit status passed und Beleg, changeReasons genau fuer die geaenderten Pfade. Status complete ohne bestandenen Test wird zu partial.',
  'Werkzeuge: list_files, read_file, write_file. Schreibe Dateien ueber write_file, bevor du den Vertrag lieferst; Rollen ohne Schreibrecht rufen write_file nicht auf.',
].join('\n')

export function listRoles(rolesDir = DEFAULT_ROLES_DIR) {
  if (!fs.existsSync(rolesDir)) return []
  return fs.readdirSync(rolesDir)
    .filter((name) => name.endsWith('.txt'))
    .map((name) => name.slice(0, -4))
    .filter((name) => ROLE_RE.test(name))
    .sort()
}

export function loadRolePrompt(role, rolesDir = DEFAULT_ROLES_DIR) {
  const name = String(role ?? '').trim()
  if (!ROLE_RE.test(name)) throw new RuntimeError('unknown_role', `Rolle ungueltig: ${JSON.stringify(role)}`)
  const file = path.join(rolesDir, `${name}.txt`)
  if (!fs.existsSync(file)) throw new RuntimeError('unknown_role', `Rolle unbekannt: ${name}`)
  return fs.readFileSync(file, 'utf8')
}

function skillText(selected) {
  return selected
    .map((skill) => `### Skill ${skill.id} (${skill.name})\n${skill.guidance || skill.description || ''}`.trim())
    .join('\n\n')
}

export function buildMessages({ rolePrompt, goal, selected }) {
  const skills = skillText(selected)
  const target = String(goal ?? '')
  let system = String(rolePrompt ?? '').replaceAll('{{auftrag}}', target)
  // Alte Rollentexte tragen eigene Platzhalter; uebrige Tokens fliegen raus,
  // damit kein rohes {{...}} im Systemprompt landet.
  system = system.replace(/\{\{(?!"Skillinhalt"\}\})[^{}]*\}\}/g, '')
  system = system.replaceAll('{{"Skillinhalt"}}', skills || '(keine Skills ausgewaehlt)')
  system = system.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
  const messages = [
    { role: 'system', content: `${CONTRACT_RULES}\n\n${system}` },
    { role: 'user', content: target },
  ]
  if (skills && !system.includes(skills)) messages.push({ role: 'user', content: `Ausgewaehlte Skills:\n\n${skills}` })
  return messages
}

function extractContract(text) {
  const raw = String(text ?? '').trim()
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidates = [fenced?.[1], raw].filter((entry) => typeof entry === 'string' && entry.trim())
  for (const candidate of candidates) {
    const start = candidate.indexOf('{')
    const end = candidate.lastIndexOf('}')
    if (start < 0 || end <= start) continue
    let parsed = null
    try {
      parsed = JSON.parse(candidate.slice(start, end + 1))
    } catch (error) {
      parsed = null
    }
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed
  }
  return null
}

function candidatesOf(route) {
  if (Array.isArray(route.keys) && route.keys.length > 0) return route.keys
  if (route.apiKey) return [{ apiKey: route.apiKey, keyName: route.keyName }]
  return [{ apiKey: null, keyName: null }]
}

const keyLabel = (candidate) => candidate?.keyName || 'keyless'

function providerMeta(route, candidate) {
  return { providerId: route.provider.id, model: route.model, keyName: keyLabel(candidate) }
}

function isRetryableProviderError(error) {
  if (error?.code === 'key_rejected') return true
  if (error?.code !== 'provider_unavailable') return false
  return Number.isInteger(error?.status) && (error.status === 429 || error.status >= 500)
}

async function runToolLoop({ llm, route, candidate, tools, messages, maxSteps, timeoutMs }) {
  const working = messages.slice()
  for (let step = 0; step < maxSteps; step += 1) {
    const reply = await llm.chat({
      baseUrl: route.provider.baseUrl,
      apiKey: candidate?.apiKey ?? null,
      model: route.model,
      messages: working,
      tools: tools.definitions,
      maxTokens: route.provider.maxTokens,
      timeoutMs,
    })
    if (!reply.toolCalls || reply.toolCalls.length === 0) return reply.content
    working.push({
      role: 'assistant',
      content: reply.content || null,
      tool_calls: reply.toolCalls.map((call) => ({
        id: call.id, type: 'function', function: { name: call.name, arguments: call.arguments },
      })),
    })
    for (const call of reply.toolCalls) {
      let content
      try {
        content = tools.execute(call.name, call.arguments)
      } catch (error) {
        content = JSON.stringify({ error: error?.message || String(error), code: error?.code || 'tool_failed' })
      }
      working.push({ role: 'tool', tool_call_id: call.id, content })
    }
  }
  throw new RuntimeError('contract_invalid', `Kein Ergebnisvertrag nach ${maxSteps} Schritten`, { exit: EXIT.contractInvalid })
}

function changedFiles(before, after) {
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()
  return keys.filter((file) => (before[file] ?? null) !== (after[file] ?? null))
}

function exitFor(error) {
  if (typeof error?.exit === 'number') return error.exit
  return exitCodeForReason(error?.code || 'runtime_error')
}

function finish(ctx, { state, exit, result = null, deliverable = null }) {
  ctx.store.finishJob(ctx.job.id, { state, exit, result, deliverable, now: ctx.now() })
  const type = state === 'complete' || state === 'complete_with_warnings'
    ? 'job.completed'
    : state === 'blocked' ? 'job.blocked' : state === 'partial' ? 'job.waiting' : 'job.failed'
  ctx.eventLog.append({ type, jobId: ctx.job.id, payload: { state } })
  return { jobId: ctx.job.id, state, exit, deliverableId: deliverable?.id ?? null }
}

function fail(ctx, exit, code, message) {
  const result = { error: message, code }
  if (ctx.provider) {
    result.provider = ctx.provider
    result.attempts = ctx.attempts || []
  }
  return finish(ctx, { state: 'failed', exit, result })
}

function outcomeState(status) {
  if (status === 'complete' || status === 'complete_with_warnings') return status
  if (status === 'partial') return 'partial'
  if (status === 'blocked') return 'blocked'
  return 'failed'
}

function finishWithContract(ctx, { contract, selected, baseline, workspace }) {
  const { store, job, eventLog, skillEngine, now } = ctx
  const skillResult = skillEngine.run(selected, contract)
  const skillFindings = Array.isArray(skillResult.findings) ? skillResult.findings : []
  const effectiveStatus = contract.status === 'complete' && skillFindings.length > 0
    ? 'complete_with_warnings'
    : contract.status
  const resultTree = workspace.readTree()
  const files = changedFiles(baseline, resultTree)
  let deliverable = null
  if (files.length > 0) {
    try {
      const report = buildReport(contract, files)
      const hasPassed = report.tests.some((entry) => entry && entry.status === 'passed')
      const deliveryStatus = effectiveStatus === 'complete' && hasPassed
        ? 'complete'
        : effectiveStatus === 'blocked' ? 'blocked' : 'partial'
      deliverable = createDeliverable({ baseline, result: resultTree, report, status: deliveryStatus, now: new Date(now()).toISOString() })
    } catch (error) {
      return finish(ctx, {
        state: 'failed', exit: EXIT.runtimeError,
        result: { contract, skillFindings, error: error?.message || String(error), code: 'delivery_failed', provider: ctx.provider, attempts: ctx.attempts || [] },
      })
    }
    eventLog.append({ type: 'delivery.created', jobId: job.id, payload: { deliveryId: deliverable.id, status: deliverable.status } })
  }
  const progress = applySkillProgress({
    role: job.role,
    skillIds: selected.map((skill) => skill.id),
    status: effectiveStatus,
    progress: store.listSkillProgress(job.role),
  })
  for (const gain of progress.gains) {
    store.setSkillProgress(job.role, gain.skillId, { xp: gain.xp, level: gain.levelAfter, now: now() })
    if (gain.xpGained > 0) eventLog.append({ type: 'skill.learned', payload: { skillId: gain.skillId, role: job.role, xp: gain.xp } })
    if (gain.leveledUp) {
      eventLog.append({ type: 'skill.upgraded', payload: { skillId: gain.skillId, role: job.role, level: gain.levelAfter, xp: gain.xp } })
    }
  }
  if (progress.roleLevel?.leveledUp) {
    eventLog.append({ type: 'progression.level_up', payload: { role: job.role, level: progress.roleLevel.after } })
  }
  const state = outcomeState(effectiveStatus)
  return finish(ctx, {
    state, exit: exitCodeForStatus(effectiveStatus),
    result: { contract, skillFindings, provider: ctx.provider, attempts: ctx.attempts || [] }, deliverable,
  })
}

export async function runTurn({ job, settings = {}, store, eventLog, workspace, skillEngine, llm, rolesDir, now = Date.now } = {}) {
  if (!job || !store || !eventLog || !workspace || !skillEngine || !llm) {
    throw new RuntimeError('runtime_error', 'runTurn: Pflichtteile fehlen')
  }
  const clock = typeof now === 'function' ? now : () => now
  const ctx = { store, eventLog, job, skillEngine, now: clock }
  eventLog.append({ type: 'job.started', jobId: job.id, payload: { state: 'running' } })
  const resolvedRoles = rolesDir || DEFAULT_ROLES_DIR
  let rolePrompt
  try {
    rolePrompt = loadRolePrompt(job.role, resolvedRoles)
  } catch (error) {
    return fail(ctx, EXIT.unknownRole, 'unknown_role', error?.message || 'Rolle unbekannt')
  }
  const selected = skillEngine.select({ role: job.role, text: job.goal, stage: job.stage || 'implement' })
  for (const skill of selected) {
    eventLog.append({ type: 'skill.activated', payload: { skillId: skill.id, role: job.role } })
  }
  let route
  try {
    route = resolveProvider({
      providers: settings.providers, env: settings.env, root: settings.root,
      getValues: settings.getValues, requestedProvider: settings.provider, requestedModel: settings.model,
    })
  } catch (error) {
    return fail(ctx, exitFor(error), error?.code || 'no_key', error?.message || 'Anbieter nicht verfuegbar')
  }
  const baseline = workspace.readTree()
  const tools = createToolRunner({ workspace, role: job.role })
  const messages = buildMessages({ rolePrompt, goal: job.goal, selected })
  const candidates = candidatesOf(route)
  const attempts = []
  ctx.attempts = attempts
  ctx.provider = providerMeta(route, candidates[0])
  eventLog.append({
    type: 'provider.resolved', jobId: job.id,
    payload: { ...ctx.provider, keyNames: candidates.map(keyLabel) },
  })
  let contract
  try {
    let content = ''
    for (let index = 0; index < candidates.length; index += 1) {
      const candidate = candidates[index]
      ctx.provider = providerMeta(route, candidate)
      try {
        content = await runToolLoop({
          llm, route, candidate, tools, messages,
          maxSteps: settings.maxSteps ?? 6, timeoutMs: settings.timeoutMs ?? 120000,
        })
        break
      } catch (error) {
        attempts.push({
          keyName: keyLabel(candidate),
          code: error?.code || 'runtime_error',
          status: Number.isInteger(error?.status) ? error.status : null,
        })
        if (!isRetryableProviderError(error) || index === candidates.length - 1) throw error
      }
    }
    contract = extractContract(content)
    if (!contract) throw new RuntimeError('contract_invalid', 'Antwort enthaelt keinen gueltigen Ergebnisvertrag', { exit: EXIT.contractInvalid })
  } catch (error) {
    const code = error instanceof RuntimeError ? error.code : 'runtime_error'
    return fail(ctx, exitFor(error), code, error?.message || String(error))
  }
  const knownRoles = Array.isArray(settings.knownRoles) ? settings.knownRoles : listRoles(resolvedRoles)
  const check = validateContract(contract, { role: job.role, knownRoles })
  if (!check.ok) {
    return finish(ctx, {
      state: 'failed', exit: EXIT.contractInvalid,
      result: { contract, errors: check.errors, skillFindings: [], provider: ctx.provider, attempts: ctx.attempts || [] },
    })
  }
  return finishWithContract(ctx, { contract, selected, baseline, workspace })
}

export { CONTINUE_STATUS }
