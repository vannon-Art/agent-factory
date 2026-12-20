// Typisierte Blocker-Delegation: Der Editor-Reparaturjob entsteht nur aus einem
// schema-geprueften Objekt. Freitext als Blocker ist technisch unmoeglich, weil
// jeder Aufruf hier validiert und fehlende/falsche Felder ablehnt.
import { RuntimeError } from './errors.mjs'

export const BLOCKER_DELEGATION_FIELDS = Object.freeze([
  'errorType', 'exactMessage', 'affectedFile', 'jobId', 'deliveryId',
  'exitCode', 'expectedRole', 'actualRole',
])

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const text = (value) => (typeof value === 'string' ? value.trim() : '')
const push = (errors, code, field, message) => errors.push({ code, field, message })

export function validateBlockerDelegation(blocker) {
  const errors = []
  if (!isObject(blocker)) {
    push(errors, 'delegation_invalid', 'blocker', 'Delegation muss ein Objekt sein.')
    return { ok: false, errors }
  }
  for (const field of BLOCKER_DELEGATION_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(blocker, field)) {
      push(errors, 'delegation_field_missing', field, `Pflichtfeld fehlt: ${field}`)
    }
  }
  for (const field of ['errorType', 'exactMessage', 'affectedFile', 'jobId', 'expectedRole', 'actualRole']) {
    if (Object.prototype.hasOwnProperty.call(blocker, field) && !text(blocker[field])) {
      push(errors, 'delegation_field_invalid', field, `${field} muss ein nicht-leerer Text sein`)
    }
  }
  if (Object.prototype.hasOwnProperty.call(blocker, 'deliveryId')) {
    const value = blocker.deliveryId
    if (!(value === null || text(value))) {
      push(errors, 'delegation_field_invalid', 'deliveryId', 'deliveryId muss Text oder null sein')
    }
  }
  if (Object.prototype.hasOwnProperty.call(blocker, 'exitCode') && !Number.isInteger(blocker.exitCode)) {
    push(errors, 'delegation_field_invalid', 'exitCode', 'exitCode muss eine ganze Zahl sein')
  }
  return { ok: errors.length === 0, errors }
}

export function createBlockerDelegation(input) {
  const check = validateBlockerDelegation(input)
  if (!check.ok) {
    const detail = check.errors.map((entry) => `${entry.field}: ${entry.message}`).join('; ')
    throw new RuntimeError('delegation_invalid', `Delegation ungueltig: ${detail}`, { exit: 95, errors: check.errors })
  }
  return {
    errorType: text(input.errorType),
    exactMessage: text(input.exactMessage),
    affectedFile: text(input.affectedFile),
    jobId: text(input.jobId),
    deliveryId: input.deliveryId === null ? null : text(input.deliveryId),
    exitCode: input.exitCode,
    expectedRole: text(input.expectedRole),
    actualRole: text(input.actualRole),
  }
}

const clip = (value, max) => (value.length > max ? `${value.slice(0, max - 1)}…` : value)
const flat = (value, max) => clip(String(value ?? '').replace(/\s+/g, ' ').trim(), max)

export function delegationGoalText({ blocker, marker, round = 1, limit = 2, sourceJob = null, targetRole = 'editor', intro = '' } = {}) {
  const typed = createBlockerDelegation(blocker)
  const lines = [
    `${marker} Runde ${round}/${limit}: ${intro || `Typisierte Delegation an ${targetRole}.`}`,
    `Delegation (schema-geprueft): ${JSON.stringify(typed)}`,
    `Fehler: ${typed.errorType} · Exit ${typed.exitCode} · Datei ${typed.affectedFile}`,
    `Meldung: ${flat(typed.exactMessage, 900)}`,
    'Reproduktionspflicht: Der Ergebnisvertrag braucht reproduction {errorType, before, after, passed:true, regressionTest}; regressionTest ist ein gespeicherter Test unter tests/ und muss den Fehler vorher zeigen und nachher sauber oder typisiert abgelehnt belegen.',
    `Urspruenglicher Pruefauftrag (${typed.expectedRole} ${typed.jobId}):`,
    clip(text(sourceJob?.goal), 900),
  ]
  return lines.join('\n')
}

function sourceBlockerJob(ctx, blocker) {
  const id = text(blocker?.jobId)
  if (!id || typeof ctx?.store?.getJob !== 'function') return null
  return ctx.store.getJob(id)
}

// Die einzige Funktion, die einen Editor-Reparaturjob anlegt. Bei ungueltigem
// Blocker wird geworfen, bevor der Store beruehrt wird.
export function delegateBlockerToEditor({
  ctx, blocker, newJobId, now = Date.now, marker, round = 1, limit = 2,
  replacesJobId = null, generation = 1, missionId = null, stage = null, intro = '',
} = {}) {
  const typed = createBlockerDelegation(blocker)
  const sourceJob = sourceBlockerJob(ctx, typed)
  const created = ctx.store.createJob({
    id: typeof newJobId === 'function' ? newJobId() : newJobId,
    role: 'editor',
    goal: delegationGoalText({ blocker: typed, marker, round, limit, sourceJob, targetRole: 'editor', intro }),
    missionId, stage, replacesJobId, generation,
    now: typeof now === 'function' ? now() : now,
  })
  return created
}

function firstFilePath(contract, text) {
  const changes = isObject(contract?.changeReasons) ? Object.keys(contract.changeReasons) : []
  if (changes.length) return changes[0]
  const match = String(text ?? '').match(/(?:[A-Za-z0-9_.-]+\/)*[A-Za-z0-9_.-]+\.(?:mjs|js|jsx|ts|tsx|json|html|css)/)
  return match ? match[0] : 'nicht-benannt'
}

export function gateBlockerFor({ job, failures = [] } = {}) {
  const failure = failures[0] || {}
  const contract = isObject(job?.result?.contract) ? job.result.contract : {}
  const exactMessage = [failure.stderr, failure.stdout, contract.blockedReason, job?.result?.error]
    .map((entry) => text(entry)).filter(Boolean).join(' | ') || 'Gate-Pruefung an echtem Protokoll gescheitert.'
  const expectedRole = text(job?.role) || 'gate'
  return {
    errorType: text(job?.result?.code) || 'gate_check_failed',
    exactMessage, affectedFile: text(failure.path) || firstFilePath(contract, exactMessage),
    jobId: text(job?.id), deliveryId: job?.deliverable?.id ?? null,
    exitCode: Number.isInteger(failure.exitCode) ? failure.exitCode : (Number.isInteger(job?.exit) ? job.exit : 96),
    expectedRole, actualRole: text(contract.role) || expectedRole,
  }
}

export function reviewBlockerFor({ job, block } = {}) {
  const contract = isObject(job?.result?.contract) ? job.result.contract : {}
  const exactMessage = text(block?.text) || 'Verdict block ohne Begruendung.'
  const expectedRole = text(job?.role) || 'crosscheck'
  return {
    errorType: 'review_blocked', exactMessage,
    affectedFile: firstFilePath(contract, exactMessage), jobId: text(job?.id), deliveryId: job?.deliverable?.id ?? null,
    exitCode: Number.isInteger(job?.exit) ? job.exit : 96,
    expectedRole, actualRole: text(contract.role) || expectedRole,
  }
}

export function delegateBlocker({ ctx, targetRole = 'editor', blocker, newJobId, now = Date.now, marker, round = 1, limit = 2, replacesJobId = null, generation = 1, missionId = null, stage = null, intro = '' } = {}) {
  const typed = createBlockerDelegation(blocker)
  if (targetRole === 'editor') {
    return delegateBlockerToEditor({ ctx, blocker: typed, newJobId, now, marker, round, limit, replacesJobId, generation, missionId, stage, intro })
  }
  const sourceJob = sourceBlockerJob(ctx, typed)
  return ctx.store.createJob({
    id: typeof newJobId === 'function' ? newJobId() : newJobId,
    role: targetRole,
    goal: delegationGoalText({ blocker: typed, marker, round, limit, sourceJob, targetRole, intro }),
    missionId, stage, replacesJobId, generation,
    now: typeof now === 'function' ? now() : now,
  })
}
