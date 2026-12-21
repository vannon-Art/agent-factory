// Der Turn: Rolle -> Skills -> Anbieter/Key -> Werkzeuge -> Vertrag -> Lieferung -> Fortschritt -> Abschluss.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateContract } from '../core/contract.mjs'
import { EXIT, exitCodeForReason } from '../core/status.mjs'
import { RuntimeError } from './errors.mjs'
import { resolveProviderPool } from './providers.mjs'
import { isReviewRole, planRoutes, routeHistory, runWithRoutes } from './routing.mjs'
import { independenceProofFor } from '../core/review-independence.mjs'
import { createToolRunner } from './tools.mjs'
import { STAGE_ROLES } from './missions.mjs'
import { buildOrchestratorBrief } from './orchestrator.mjs'
import { normalizeBoardFields } from './contract-normalize.mjs'
import { compactContractValue, extractContract } from './contract-extract.mjs'
import { fail, finish, finishWithContract } from './turn-finish.mjs'
import { contractRoleProblem, selectedGuardInfo } from './role-guard.mjs'
const DEFAULT_ROLES_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'roles')
const ROLE_RE = /^[a-z0-9][a-z0-9-]*$/
const CONTINUE_STATUS = new Set(['complete', 'complete_with_warnings'])
export const CONTRACT_RULES = [
  'Du arbeitest als Agent der Factory. Antworte am Ende mit genau einem JSON-Objekt (Ergebnisvertrag) und sonst nichts. Halte es kompakt: eine Zeile, keine Einrueckung, keine Kommentare, kein Code-Block.',
  'Pflichtfelder: role, status, summary, evidence (Liste konkreter Belege; eine leere Liste wird als Warnung gemeldet), board {state, summary, openTasks, knownIssues, checked, handoff} mit state aus working, idle, blocked, done.',
  'Rollenspezifisch: orchestrator, department-manager, team-lead, thinker und atomizer brauchen scope und acceptance; crosscheck, evil-twin und red-team brauchen verdict (pass, pass_with_notes, block) und findings [{problem, ...}].',
  'Plan (orchestrator, falls vorhanden): steps [{id, title, purpose, expected_result, acceptance, depends_on}], plan.tests (nicht-leere Liste pruefbarer Testfaelle) und plan.chain (Planungskette aus mindestens zwei verschiedenen Perspektiven, je {role, perspective, contribution}). Ohne ausgeloeste Planungskette fuellst du plan.chain aus eigener Sicht mit verschiedenen Perspektiven. Beispiel: {"steps":[{"id":"konzept","title":"Konzept","purpose":"Rahmen klaeren","expected_result":"Konzeptdatei","acceptance":"Review bestanden","depends_on":[]}],"tests":["Konzept nennt Kernmechanik und Progression"],"chain":[{"role":"thinker","perspective":"Struktur","contribution":"Kernschleife und Progression in Etappen"},{"role":"art-director","perspective":"Wirkung","contribution":"klare Rueckmeldung bei jedem Fortschritt"}]}. Der Ergebnisvertrag ist der letzte Schritt der Planungskette.',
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
  system = system.replace(/\{\{(?!\"Skillinhalt\"\}\})[^{}]*\}\}/g, '')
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
// Belege liefern Modelle auch als einzelnen String oder Objekt statt als
// Liste. Die Runtime formt das verlustfrei um; fehlende Belege werden zu [],
// damit der Guard-Pfad (Befund/Warnung) statt Exit 95 greift und nichts erfunden
// wird.
function normalizeEvidenceValue(value) {
  if (Array.isArray(value)) return value
  if (typeof value === 'string') return value.trim() ? [value] : []
  if (value && typeof value === 'object' && Object.keys(value).length > 0) return [value]
  return []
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
  const boardPatch = hasBoard && Object.keys(patch).length > 0
  const evidenceMissing = !Array.isArray(normalized.evidence)
  const merged = {
    ...normalized,
    ...(evidenceMissing ? { evidence: normalizeEvidenceValue(normalized.evidence) } : {}),
    ...(boardPatch ? { board: { ...board, ...patch } } : {}),
  }
  return compactContractValue(merged)
}
function exitFor(error) {
  if (typeof error?.exit === 'number') return error.exit
  return exitCodeForReason(error?.code || 'runtime_error')
}
function rejectRole(ctx, { expectedRole, actualRole, message, extra = {} }) {
  ctx.eventLog.append({
    type: 'role.rejected', jobId: ctx.job.id,
    payload: { jobId: ctx.job.id, expectedRole: String(expectedRole || 'unbekannt'), actualRole: String(actualRole || 'unbekannt'), code: 'role_invalid' },
  })
  return fail(ctx, EXIT.contractInvalid, 'role_invalid', message, null, {
    expectedRole: String(expectedRole || 'unbekannt'), actualRole: String(actualRole || 'unbekannt'),
    anomaly: { type: 'role_violation', severity: 'high', cause: 'role_invalid' },
    errors: [{ code: 'role_invalid', field: 'role', message }], ...extra,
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
  let selected
  try {
    selected = skillEngine.select(
      { role: job.role, text: job.goal, stage: job.stage || (job.role === 'orchestrator' ? 'plan' : 'implement') },
      evolution ? { learned: evolution.learnedSkills() } : undefined,
    )
  } catch (error) {
    if (error?.code === 'role_invalid') return rejectRole(ctx, { expectedRole: job.role, actualRole: job.role, message: error?.message || 'Rolle nicht in der Whitelist.' })
    return fail(ctx, exitFor(error), error?.code || 'runtime_error', error?.message || String(error))
  }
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
  // Der Fehlerpfad braucht denselben Baumvergleich wie der Erfolgspfad.
  ctx.workspace = workspace
  ctx.baseline = baseline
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
  const guard = selectedGuardInfo(selected)
  let contract = null
  try {
    const content = await runWithRoutes({
      llm, routes, tools, messages, maxSteps: effort?.maxSteps ?? settings.maxSteps ?? 6,
      timeoutMs: effort?.timeoutMs ?? settings.timeoutMs ?? 120000, jobId: job.id, eventLog, ctx, keyPool,
    })
    contract = extractContract(content)
    if (!contract) {
      attempts.push({ keyName: ctx.provider?.keyName ?? null, code: 'contract_invalid', status: null })
      // Kaputtes JSON ist terminal: kein naechster Modell-Call, kein Folgejob.
      throw new RuntimeError('contract_invalid', 'Antwort enthaelt keinen gueltigen Ergebnisvertrag', { exit: EXIT.contractInvalid })
    }
  } catch (error) {
    const code = error instanceof RuntimeError ? error.code : 'runtime_error'
    const extra = code === 'contract_invalid'
      ? { anomaly: { type: 'contract_violation', severity: 'high', cause: 'contract_missing_or_invalid_json' }, ...(guard.jsonConstraint ? { jsonConstraint: 'enforced' } : {}) }
      : {}
    return fail(ctx, exitFor(error), code, error?.message || String(error), error?.responseKind || null, extra)
  }
  const knownRoles = Array.isArray(settings.knownRoles) ? settings.knownRoles : listRoles(resolvedRoles)
  contract = normalizeContract(contract, { role: job.role, knownRoles })
  if (isReviewRole(job.role)) contract = { ...contract, independence: independenceProofFor({ reviewer: ctx.provider, submissions: plan.independence?.submissions ?? [], pool }) }
  const roleProblem = contractRoleProblem(contract, { jobRole: job.role, selected })
  if (roleProblem) {
    return rejectRole(ctx, {
      expectedRole: roleProblem.expectedRole, actualRole: roleProblem.actualRole,
      message: `Rolle nicht in der Whitelist: ${roleProblem.actualRole}`,
      extra: guard.jsonConstraint ? { jsonConstraint: 'enforced' } : {},
    })
  }
  const check = validateContract(contract, { role: job.role, knownRoles, actualProvider: ctx.provider?.providerId, actualModel: ctx.provider?.model })
  if (!check.ok) {
    return finish(ctx, {
      state: 'failed', exit: EXIT.contractInvalid,
      result: {
        contract, errors: check.errors, code: 'contract_invalid', skillFindings: [],
        anomaly: { type: 'contract_violation', severity: 'high', cause: 'contract_validation_failed' },
        ...(guard.jsonConstraint ? { jsonConstraint: 'enforced' } : {}),
        provider: ctx.provider, attempts: ctx.attempts || [], steps: ctx.steps || 0,
        ...(ctx.promptPlan ? { promptPlan: ctx.promptPlan } : {}), ...(ctx.effort ? { effort: ctx.effort } : {}),
      },
    })
  }
  return finishWithContract(ctx, { contract, selected, baseline, workspace })
}

export { CONTINUE_STATUS }
