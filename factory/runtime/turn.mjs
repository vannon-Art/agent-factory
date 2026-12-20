// Der Turn: Rolle -> Skills -> Anbieter/Key -> Werkzeuge -> Vertrag -> Lieferung -> Fortschritt -> Abschluss.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateContract } from '../core/contract.mjs'
import { EXIT, exitCodeForReason, exitCodeForStatus } from '../core/status.mjs'
import { createDeliverable } from '../delivery/deliverable.mjs'
import { buildReport } from '../delivery/report.mjs'
import { applySkillProgress } from '../skills/progression.mjs'
import { RuntimeError } from './errors.mjs'
import { resolveProviderPool } from './providers.mjs'
import { isReviewRole, planRoutes, routeHistory, runWithRoutes } from './routing.mjs'
import { independenceProofFor } from '../core/review-independence.mjs'
import { createToolRunner } from './tools.mjs'
import { evidencePatch, verifyGateClaims } from './evidence.mjs'
import { STAGE_ROLES } from './missions.mjs'
import { buildOrchestratorBrief } from './orchestrator.mjs'
import { normalizeBoardFields } from './contract-normalize.mjs'
import { compactContractValue, extractContract } from './contract-extract.mjs'
const DEFAULT_ROLES_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'roles')
const ROLE_RE = /^[a-z0-9][a-z0-9-]*$/
const CONTINUE_STATUS = new Set(['complete', 'complete_with_warnings'])
export const CONTRACT_RULES = [
  'Du arbeitest als Agent der Factory. Antworte am Ende mit genau einem JSON-Objekt (Ergebnisvertrag) und sonst nichts. Halte es kompakt: eine Zeile, keine Einrueckung, keine Kommentare, kein Code-Block.',
  'Pflichtfelder: role, status, summary, evidence (Liste konkreter Belege; eine leere Liste wird als Warnung gemeldet), board {state, summary, openTasks, knownIssues, checked, handoff} mit state aus working, idle, blocked, done.',
  'Rollenspezifisch: orchestrator, department-manager, team-lead, thinker und atomizer brauchen scope und acceptance; crosscheck, evil-twin und red-team brauchen verdict (pass, pass_with_notes, block) und findings [{problem, ...}].',
  'Status: complete, complete_with_warnings, partial (braucht missingInput), blocked (braucht blockedReason), invalid_input oder invalid_output (braucht reason).',
  'Bei Dateiaenderungen: tests: [{name, status: "passed", evidence}] und changeReasons: { "<pfad>": "<begruendung>" } mitgeben.',
  'Der Bericht muss pruefbar sein: summary mit mindestens drei Woertern und Satzzeichen am Ende, bei Dateiaenderungen mindestens ein Test mit status passed und Beleg, changeReasons genau fuer die geaenderten Pfade. Status complete ohne bestandenen Test wird zu partial.',
  'Werkzeuge: list_files, read_file, write_file (nur editor); run_check (gate und test-agent, genau ein Ziel: freigegebene Testdatei der Pruefliste oder freigegebenes package.json-Skript per script, z.B. test fuer npm test; liefert Exit-Code, stdout, stderr). Rollen ohne Schreibrecht rufen write_file nicht auf.',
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

const HISTORY_LIMIT = 20

function historyMessages(history) {
  if (!Array.isArray(history)) return []
  return history
    .filter((entry) => entry && (entry.role === 'user' || entry.role === 'assistant')
      && typeof entry.content === 'string' && entry.content.trim().length > 0)
    .slice(-HISTORY_LIMIT)
    .map((entry) => ({ role: entry.role, content: entry.content.trim() }))
}
export function buildMessages({ rolePrompt, goal, selected, history = [] }) {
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
    ...historyMessages(history),
    { role: 'user', content: target },
  ]
  if (skills && !system.includes(skills)) messages.push({ role: 'user', content: `Ausgewaehlte Skills:\n\n${skills}` })
  return messages
}
// Modelle schreiben die Rolle im Vertrag gern gross ("Editor") oder mit
// Leerraum. Die Runtime normalisiert nur auf eine bekannte Rolle; fremde
// Rollen bleiben unveraendert und fallen weiter ehrlich durch die Pruefung.
function normalizeContractRole(contract, { role, knownRoles = [] } = {}) {
  if (!contract || typeof contract !== 'object' || Array.isArray(contract)) return contract
  const raw = typeof contract.role === 'string' ? contract.role.trim() : ''
  if (!raw) return contract
  const lower = raw.toLowerCase()
  const known = Array.isArray(knownRoles) ? knownRoles : []
  const match = known.find((entry) => typeof entry === 'string' && entry.toLowerCase() === lower)
    || (STAGE_ROLES[lower] === role ? role : null)
    || (typeof role === 'string' && role.toLowerCase() === lower ? role : null)
  if (!match || match === contract.role) return contract
  return { ...contract, role: match }
}
// Manche Modelle setzen board.handoff auf null, wenn es nichts zu uebergeben
// gibt. Die Runtime macht daraus den leeren String; ein fehlendes Feld bleibt
// ein echter Vertragsfehler.
function normalizeContract(contract, options) {
  const normalized = normalizeContractRole(contract, options)
  if (!normalized || typeof normalized !== 'object' || Array.isArray(normalized)) return normalized
  const board = normalized.board
  const hasBoard = Boolean(board) && typeof board === 'object' && !Array.isArray(board)
  const patch = {}
  if (hasBoard) {
    Object.assign(patch, normalizeBoardFields(board))
    if (board.handoff === null) patch.handoff = ''
    if (typeof board.checked === 'boolean') patch.checked = board.checked ? ['checked'] : []
    if (typeof board.checked === 'string') patch.checked = board.checked.trim() ? [board.checked.trim()] : []
  }
  const merged = hasBoard && Object.keys(patch).length > 0 ? { ...normalized, board: { ...board, ...patch } } : normalized
  return compactContractValue(merged)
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
  const patch = evidencePatch(ctx.tools)
  ctx.store.finishJob(ctx.job.id, { state, exit, result: patch && result ? { ...result, ...patch } : (patch ?? result), deliverable, now: ctx.now() })
  const type = state === 'complete' || state === 'complete_with_warnings'
    ? 'job.completed'
    : state === 'blocked' ? 'job.blocked' : state === 'partial' ? 'job.waiting' : 'job.failed'
  ctx.eventLog.append({ type, jobId: ctx.job.id, payload: { state } })
  return { jobId: ctx.job.id, state, exit, deliverableId: deliverable?.id ?? null }
}
// Durchsatz aus echten Zahlen: nur wenn der Anbieter usage gemeldet hat, gibt
// es tokensPerSecond; sonst bleibt das Feld weg statt erfunden zu werden.
function usageSummary(ctx, startedAt) {
  if (!ctx?.usage || !Number.isInteger(startedAt)) return null
  const durationMs = Math.max(1, ctx.now() - startedAt)
  const completion = Number.isFinite(ctx.usage.completion) ? ctx.usage.completion : 0
  return { ...ctx.usage, durationMs, tokensPerSecond: Math.round((completion / (durationMs / 1000)) * 10) / 10 }
}

function fail(ctx, exit, code, message, responseKind = null) {
  const result = { error: message, code, steps: ctx.steps || 0, ...(responseKind ? { responseKind } : {}) }
  const usage = usageSummary(ctx, ctx.startedAt)
  if (usage) result.usage = usage
  if (ctx.provider) {
    result.provider = ctx.provider
    result.attempts = ctx.attempts || []
  }
  if (ctx.effort) result.effort = ctx.effort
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
  const skillFindings = [...(Array.isArray(skillResult.findings) ? skillResult.findings : []), ...verifyGateClaims({ role: job.role, contract, protocols: ctx.tools?.protocols ?? [] })]
  let effectiveStatus = contract.status === 'complete' && skillFindings.length > 0
    ? 'complete_with_warnings'
    : contract.status
  const resultTree = workspace.readTree()
  const files = changedFiles(baseline, resultTree)
  let deliverable = null
  if (files.length > 0) {
    try {
      const report = buildReport(contract, files)
      const invalidTests = new Set(skillFindings.filter((entry) => entry?.code === 'test_without_protocol' || entry?.code === 'protocol_contradicts_claim').map((entry) => String(entry?.testName ?? '').trim()).filter(Boolean))
      const hasPassed = report.tests.some((entry) => entry && entry.status === 'passed' && !invalidTests.has(entry.name))
      const unproven = !hasPassed && (effectiveStatus === 'complete' || effectiveStatus === 'complete_with_warnings')
      if (unproven) effectiveStatus = 'partial'
      const deliveryStatus = effectiveStatus === 'complete' && hasPassed
        ? 'complete'
        : effectiveStatus === 'blocked' ? 'blocked' : 'partial'
      deliverable = createDeliverable({ baseline, result: resultTree, report, status: deliveryStatus, now: new Date(now()).toISOString() })
    } catch (error) {
      const message = error?.message || String(error)
      const reasonsMissing = error?.code === 'change_reasons_missing'
      return finish(ctx, {
        state: 'failed', exit: reasonsMissing ? EXIT.contractInvalid : EXIT.runtimeError,
        result: { contract, ...(reasonsMissing ? { errors: [{ code: 'change_reasons_missing', field: 'changeReasons', message }] } : {}), skillFindings, error: message, code: reasonsMissing ? 'contract_invalid' : 'delivery_failed', provider: ctx.provider, attempts: ctx.attempts || [], steps: ctx.steps || 0, ...(ctx.effort ? { effort: ctx.effort } : {}) },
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
  const usage = usageSummary(ctx, ctx.startedAt)
  return finish(ctx, {
    state, exit: exitCodeForStatus(effectiveStatus),
    result: { contract, skillFindings, provider: ctx.provider, attempts: ctx.attempts || [], steps: ctx.steps || 0, ...(ctx.promptPlan ? { promptPlan: ctx.promptPlan } : {}), ...(ctx.effort ? { effort: ctx.effort } : {}), ...(usage ? { usage } : {}) }, deliverable,
  })
}
export async function runTurn({ job, settings = {}, store, eventLog, workspace, skillEngine, llm, rolesDir, now = Date.now, history = [], evolution = null, keyPool = null, effort = null } = {}) {
  if (!job || !store || !eventLog || !workspace || !skillEngine || !llm) {
    throw new RuntimeError('runtime_error', 'runTurn: Pflichtteile fehlen')
  }
  const clock = typeof now === 'function' ? now : () => now
  const ctx = { store, eventLog, job, skillEngine, now: clock, steps: 0, effort }
  ctx.startedAt = clock()
  eventLog.append({ type: 'job.started', jobId: job.id, payload: { state: 'running' } })
  const resolvedRoles = rolesDir || DEFAULT_ROLES_DIR
  let rolePrompt
  try {
    rolePrompt = loadRolePrompt(job.role, resolvedRoles)
  } catch (error) {
    return fail(ctx, EXIT.unknownRole, 'unknown_role', error?.message || 'Rolle unbekannt')
  }
  const selected = skillEngine.select(
    { role: job.role, text: job.goal, stage: job.stage || (job.role === 'orchestrator' ? 'plan' : 'implement') },
    evolution ? { learned: evolution.learnedSkills() } : undefined,
  )
  for (const skill of selected) {
    eventLog.append({ type: 'skill.activated', payload: { skillId: skill.id, role: job.role } })
  }
  let promptPlan = null
  let promptText = rolePrompt
  if (evolution && typeof evolution.assemblePrompt === 'function') {
    const composed = evolution.assemblePrompt({ rolePrompt, job, selected })
    promptText = composed.text
    promptPlan = composed.plan
    ctx.promptPlan = promptPlan
  }
  let pool
  try {
    pool = resolveProviderPool({
      providers: settings.providers, env: settings.env, root: settings.root,
      getValues: settings.getValues, requestedProvider: settings.provider, requestedModel: settings.model,
    })
  } catch (error) {
    return fail(ctx, exitFor(error), error?.code || 'no_key', error?.message || 'Anbieter nicht verfuegbar')
  }
  const baseline = workspace.readTree()
  const tools = createToolRunner({ workspace, role: job.role, jobId: job.id, checkWhitelist: settings.checkWhitelist, scriptAllowlist: settings.checkScripts, protocolDir: settings.evidenceDir, runTimeoutMs: settings.checkTimeoutMs })
  ctx.tools = tools
  const brief = job.role === 'orchestrator'
    ? buildOrchestratorBrief({ store, job, workspaceFiles: Object.keys(baseline), roles: listRoles(resolvedRoles), workspaceRoot: workspace.root })
    : ''
  const messages = buildMessages({ rolePrompt: promptText, goal: job.goal, selected: promptPlan ? [] : selected, history })
  if (brief) messages[0].content += `\n\n${brief}`
  const plan = planRoutes(pool, { role: job.role, history: routeHistory(store, job) })
  const routes = plan.routes
  const attempts = []
  ctx.attempts = attempts
  let contract = null
  let pending = routes.slice()
  try {
    while (!contract && pending.length > 0) {
      const content = await runWithRoutes({
        llm, routes: pending, tools, messages, maxSteps: effort?.maxSteps ?? settings.maxSteps ?? 6,
        timeoutMs: effort?.timeoutMs ?? settings.timeoutMs ?? 120000, jobId: job.id, eventLog, ctx, keyPool,
      })
      contract = extractContract(content)
      if (contract) break
      // Eine Antwort ohne Vertrag ist ein Anbieterfehler des Modells: dieselbe
      // Anfrage geht an die naechste Pool-Route, statt den Job zu beenden.
      attempts.push({ keyName: ctx.provider?.keyName ?? null, code: 'contract_invalid', status: null })
      const used = pending.findIndex((route) => route.provider.id === ctx.provider?.providerId && route.model === ctx.provider?.model)
      pending = used >= 0 ? pending.slice(used + 1) : []
    }
    if (!contract) throw new RuntimeError('contract_invalid', 'Antwort enthaelt keinen gueltigen Ergebnisvertrag', { exit: EXIT.contractInvalid })
  } catch (error) {
    const code = error instanceof RuntimeError ? error.code : 'runtime_error'
    return fail(ctx, exitFor(error), code, error?.message || String(error), error?.responseKind || null)
  }
  const knownRoles = Array.isArray(settings.knownRoles) ? settings.knownRoles : listRoles(resolvedRoles)
  contract = normalizeContract(contract, { role: job.role, knownRoles })
  if (isReviewRole(job.role)) contract = { ...contract, independence: independenceProofFor({ reviewer: ctx.provider, submissions: plan.independence?.submissions ?? [], pool }) }
  const check = validateContract(contract, { role: job.role, knownRoles, actualProvider: ctx.provider?.providerId, actualModel: ctx.provider?.model })
  if (!check.ok) {
    return finish(ctx, {
      state: 'failed', exit: EXIT.contractInvalid,
      result: { contract, errors: check.errors, skillFindings: [], provider: ctx.provider, attempts: ctx.attempts || [], steps: ctx.steps || 0, ...(ctx.promptPlan ? { promptPlan: ctx.promptPlan } : {}), ...(ctx.effort ? { effort: ctx.effort } : {}) },
    })
  }
  return finishWithContract(ctx, { contract, selected, baseline, workspace })
}

export { CONTINUE_STATUS }
