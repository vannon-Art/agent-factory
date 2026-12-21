// Abschluss des Turns: Vertrag, Evidenz, Wirkungsbeleg, Startbeweis, Lieferung
// und XP an einer Stelle. Die Fruehwarnungen (Exit 95/99) bleiben davor im Turn.
import { EXIT, exitCodeForStatus } from '../core/status.mjs'
import { createDeliverable } from '../delivery/deliverable.mjs'
import { buildReport } from '../delivery/report.mjs'
import { applySkillProgress } from '../skills/progression.mjs'
import { evidencePatch, verifyGateClaims } from './evidence.mjs'
import { validateReproduction } from './reproduction.mjs'
import { isRunnableProgram, validateStartProof } from './start-proof.mjs'
import { REPAIR_MARKER, RECHECK_MARKER, REVIEW_REPAIR_MARKER } from './repair-plan.mjs'

function changedFiles(before, after) {
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()
  return keys.filter((file) => (before[file] ?? null) !== (after[file] ?? null))
}

export function finish(ctx, { state, exit, result = null, deliverable = null }) {
  const patch = evidencePatch(ctx.tools)
  ctx.store.finishJob(ctx.job.id, { state, exit, result: patch && result ? { ...result, ...patch } : (patch ?? result), deliverable, now: ctx.now() })
  const type = state === 'complete' || state === 'complete_with_warnings'
    ? 'job.completed'
    : state === 'blocked' ? 'job.blocked' : state === 'partial' ? 'job.waiting' : 'job.failed'
  ctx.eventLog.append({ type, jobId: ctx.job.id, payload: { state } })
  return { jobId: ctx.job.id, state, exit, deliverableId: deliverable?.id ?? null }
}

export function usageSummary(ctx, startedAt) {
  if (!ctx?.usage || !Number.isInteger(startedAt)) return null
  const durationMs = Math.max(1, ctx.now() - startedAt)
  const completion = Number.isFinite(ctx.usage.completion) ? ctx.usage.completion : 0
  return { ...ctx.usage, durationMs, tokensPerSecond: Math.round((completion / (durationMs / 1000)) * 10) / 10 }
}

// Ein gescheiterter Lauf behaelt seine Arbeit: was auf der Platte liegt, wird
// als Lieferung mit Status partial festgehalten, statt unsichtbar zu bleiben.
// Den Bericht erfindet der Fehlerpfad nicht aus einem Vertrag, den es nicht gibt.
function failureDeliverable(ctx, code) {
  const { workspace, baseline } = ctx
  if (!workspace || typeof workspace.readTree !== 'function' || !baseline) return null
  const resultTree = workspace.readTree()
  const files = changedFiles(baseline, resultTree)
  if (files.length === 0) return null
  const report = {
    summary: `Der Lauf endete mit ${code}, nachdem Dateien geschrieben wurden; der Stand liegt auf der Platte.`,
    changes: files.map((file) => ({ file, reason: `Im Lauf geschrieben, bevor er mit ${code} endete.` })),
    tests: [],
    risks: [`Kein gueltiger Ergebnisvertrag (${code}); Tests und Begruendungen des Modells fehlen.`],
    nextActions: ['Lauf mit gueltigem Vertrag wiederholen oder die Dateien von Hand pruefen.'],
  }
  try {
    const deliverable = createDeliverable({ baseline, result: resultTree, report, status: 'partial', now: new Date(ctx.now()).toISOString() })
    ctx.eventLog.append({ type: 'delivery.created', jobId: ctx.job.id, payload: { deliveryId: deliverable.id, status: deliverable.status } })
    return deliverable
  } catch {
    return null
  }
}

export function fail(ctx, exit, code, message, responseKind = null, extra = {}) {
  const result = { error: message, code, steps: ctx.steps || 0, ...(responseKind ? { responseKind } : {}), ...extra }
  const usage = usageSummary(ctx, ctx.startedAt)
  if (usage) result.usage = usage
  if (ctx.provider) {
    result.provider = ctx.provider
    result.attempts = ctx.attempts || []
  }
  if (ctx.effort) result.effort = ctx.effort
  // Diagnose wie im Erfolgspfad: der Prompt-Plan des Assemblers und die
  // Skill-Befunde bleiben sichtbar, auch wenn der Lauf scheitert.
  if (ctx.promptPlan) result.promptPlan = ctx.promptPlan
  if (!Array.isArray(result.skillFindings)) result.skillFindings = []
  const deliverable = failureDeliverable(ctx, code)
  return finish(ctx, { state: 'failed', exit, result, deliverable })
}

function outcomeState(status) {
  if (status === 'complete' || status === 'complete_with_warnings') return status
  if (status === 'partial') return 'partial'
  if (status === 'blocked') return 'blocked'
  return 'failed'
}

function completeish(status) {
  return status === 'complete' || status === 'complete_with_warnings'
}

function proofFindings(job, contract, tools, workspace) {
  const goal = String(job?.goal ?? '')
  const findings = []
  let reproduction = null
  let reproOk = true
  if (goal.includes(REPAIR_MARKER) || goal.includes(REVIEW_REPAIR_MARKER)) {
    reproduction = validateReproduction(contract.reproduction, { files: workspace.readTree() })
    if (!reproduction.ok) {
      reproOk = false
      findings.push({
        skill: 'runtime-reproduction', validator: 'reproduction', code: 'reproduction_proof_missing',
        detail: reproduction.errors.map((entry) => `${entry.field}: ${entry.message}`).join('; '),
      })
    }
  }
  if ((job?.role === 'gate' || job?.role === 'test-agent') && goal.includes(RECHECK_MARKER)) {
    const protocols = Array.isArray(tools?.protocols) ? tools.protocols : []
    const green = protocols.length > 0 && protocols.every((entry) => entry && entry.ok === true && entry.exitCode === 0)
    if (!green) {
      reproOk = false
      findings.push({
        skill: 'runtime-reproduction', validator: 'recheck', code: 'recheck_without_green_protocol',
        detail: 'Nachpruefung braucht ein echtes gruenes Testprotokoll (Exit 0).',
      })
    }
  }
  return { findings, reproduction, reproOk, marked: goal.includes(REPAIR_MARKER) || goal.includes(REVIEW_REPAIR_MARKER) || goal.includes(RECHECK_MARKER) }
}

export function finishWithContract(ctx, { contract, selected, baseline, workspace }) {
  const { store, job, eventLog, skillEngine, now } = ctx
  const skillResult = skillEngine.run(selected, contract)
  const skillFindings = [
    ...(Array.isArray(skillResult.findings) ? skillResult.findings : []),
    ...verifyGateClaims({ role: job.role, contract, protocols: ctx.tools?.protocols ?? [] }),
  ]
  let effectiveStatus = contract.status === 'complete' && skillFindings.length > 0 ? 'complete_with_warnings' : contract.status
  const proofs = proofFindings(job, contract, ctx.tools, workspace)
  skillFindings.push(...proofs.findings)
  if (!proofs.reproOk && completeish(effectiveStatus)) effectiveStatus = 'partial'
  const resultTree = workspace.readTree()
  const files = changedFiles(baseline, resultTree)
  const runnable = files.length > 0 && isRunnableProgram(files)
  let startProof = null
  if (runnable) {
    startProof = validateStartProof(contract.startProof)
    if (!startProof.ok) {
      skillFindings.push({
        skill: 'runtime-start-proof', validator: 'start', code: 'start_proof_missing',
        detail: startProof.errors.map((entry) => `${entry.field}: ${entry.message}`).join('; '),
      })
      if (completeish(effectiveStatus)) effectiveStatus = 'partial'
    }
  }
  let deliverable = null
  if (files.length > 0) {
    try {
      const report = buildReport(contract, files)
      const invalidTests = new Set(skillFindings.filter((entry) => entry?.code === 'test_without_protocol' || entry?.code === 'protocol_contradicts_claim').map((entry) => String(entry?.testName ?? '').trim()).filter(Boolean))
      const hasPassed = report.tests.some((entry) => entry && entry.status === 'passed' && !invalidTests.has(entry.name))
      if (!hasPassed && completeish(effectiveStatus)) effectiveStatus = 'partial'
      const deliveryStatus = effectiveStatus === 'complete' && hasPassed ? 'complete' : effectiveStatus === 'blocked' ? 'blocked' : 'partial'
      deliverable = createDeliverable({ baseline, result: resultTree, report, status: deliveryStatus, now: new Date(now()).toISOString() })
      if (runnable) deliverable = { ...deliverable, verification: startProof.status }
      eventLog.append({ type: 'delivery.created', jobId: job.id, payload: { deliveryId: deliverable.id, status: deliverable.status } })
    } catch (error) {
      const message = error?.message || String(error)
      const reasonsMissing = error?.code === 'change_reasons_missing'
      return finish(ctx, {
        state: 'failed', exit: reasonsMissing ? EXIT.contractInvalid : EXIT.runtimeError,
        result: { contract, ...(reasonsMissing ? { errors: [{ code: 'change_reasons_missing', field: 'changeReasons', message }] } : {}), skillFindings, error: message, code: reasonsMissing ? 'contract_invalid' : 'delivery_failed', provider: ctx.provider, attempts: ctx.attempts || [], steps: ctx.steps || 0, ...(ctx.effort ? { effort: ctx.effort } : {}) },
      })
    }
  }
  const progress = applySkillProgress({
    role: job.role, skillIds: selected.map((skill) => skill.id), status: effectiveStatus,
    progress: store.listSkillProgress(job.role),
  })
  for (const gain of progress.gains) {
    store.setSkillProgress(job.role, gain.skillId, { xp: gain.xp, level: gain.levelAfter, now: now() })
    if (gain.xpGained > 0) eventLog.append({ type: 'skill.learned', payload: { skillId: gain.skillId, role: job.role, xp: gain.xp } })
    if (gain.leveledUp) eventLog.append({ type: 'skill.upgraded', payload: { skillId: gain.skillId, role: job.role, level: gain.levelAfter, xp: gain.xp } })
  }
  if (progress.roleLevel?.leveledUp) {
    eventLog.append({ type: 'progression.level_up', payload: { role: job.role, level: progress.roleLevel.after } })
  }
  const state = outcomeState(effectiveStatus)
  const usage = usageSummary(ctx, ctx.startedAt)
  const startInfo = runnable ? { startProofStatus: startProof.status, startProofErrors: startProof.errors } : {}
  const reproInfo = proofs.marked ? { reproduction: proofs.reproduction } : {}
  return finish(ctx, {
    state, exit: exitCodeForStatus(effectiveStatus),
    result: {
      contract, skillFindings, provider: ctx.provider, attempts: ctx.attempts || [], steps: ctx.steps || 0,
      ...(ctx.promptPlan ? { promptPlan: ctx.promptPlan } : {}), ...(ctx.effort ? { effort: ctx.effort } : {}),
      ...(usage ? { usage } : {}), ...startInfo, ...reproInfo,
    },
    deliverable,
  })
}
