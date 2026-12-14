// Charakterisierung des heutigen Loop-Zustands. Kein Gate-Test, keine
// Verhaltensänderung: der Test pinnt, was heute gilt, damit der Umbau einen
// Vergleichspunkt hat.
//
// Gepinnt werden: Zustandsautomat, CAS, Wake-Idempotenz, Eskalations-Idempotenz,
// Dispatch-Guards und die Missionsstufen. Nicht gepinnt: echte Modellaufrufe,
// Routing, UI, Nebenläufigkeit, Timing.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const dir = mkdtempSync(path.join(tmpdir(), 'factory-loop-char-'))
process.env.FACTORY_DATA_DIR = dir
process.env.FACTORY_DB = path.join(dir, 'loop.db')

const { get, run, closeDb } = await import('../lib/db.mjs')
const { JOB_STATES, TERMINAL_JOB_STATES, canTransition, transition } = await import('../lib/domain/transitions.mjs')
const { configureManager, wakeParent } = await import('../lib/orchestrator/manager.mjs')
const { escalate, resolveEscalation } = await import('../lib/escalations.mjs')
const { dispatchJobs } = await import('../lib/dispatch.mjs')
const { MISSION_STAGES } = await import('../lib/mission/stages.mjs')

const results = []
const ok = (name, condition, detail = '') => {
  results.push({ name, ok: Boolean(condition), detail })
}

const at = new Date().toISOString()
const insertJob = (id, role, state, parentId = null) => run(
  `INSERT INTO jobs(id, role, task, state, parent_id, created_at)
   VALUES (?, ?, 'characterization', ?, ?, ?)`,
  id, role, state, parentId, at,
)

// --- 1. Zustandsautomat ----------------------------------------------------
ok('states.count', JOB_STATES.size === 9, [...JOB_STATES].join(','))
ok('states.terminal',
  TERMINAL_JOB_STATES.size === 6 && !TERMINAL_JOB_STATES.has('queued'),
  [...TERMINAL_JOB_STATES].join(','))
ok('edge.claim', canTransition('queued', 'claim', 'running'))
ok('edge.claim_rejects_running', !canTransition('running', 'claim', 'running'))
ok('edge.wait_resume',
  canTransition('queued', 'wait', 'waiting') && canTransition('waiting', 'resume', 'queued'))
ok('edge.cancel_rejects_running', !canTransition('running', 'cancel', 'cancelled'))
ok('edge.finish',
  canTransition('running', 'finish', 'complete') && !canTransition('queued', 'finish', 'complete'))

// --- 2. CAS ----------------------------------------------------------------
insertJob('cas-job', 'editor', 'queued')
const stale = transition('cas-job', 'claim', {}, { expectVersion: 99 })
ok('cas.stale_version',
  stale.changed === false && stale.reason === 'stale_version',
  stale.reason)
const claimed = transition('cas-job', 'claim', { started_at: at }, { expectState: 'queued' })
ok('cas.claim_once',
  claimed.changed === true && claimed.state === 'running' && claimed.version === 2,
  JSON.stringify(claimed))
const secondClaim = transition('cas-job', 'claim', {})
ok('cas.second_claim_rejected',
  secondClaim.changed === false && secondClaim.reason === 'illegal_transition',
  secondClaim.reason)

// --- 3. Wake-Pfad ----------------------------------------------------------
insertJob('parent-1', 'team-lead', 'waiting')
insertJob('child-1', 'editor', 'running', 'parent-1')
configureManager({ pump: () => {} })

const blockedWake = await wakeParent('parent-1', 'characterization')
ok('wake.blocked_by_active_child',
  blockedWake === false && get("SELECT state FROM jobs WHERE id = 'parent-1'")?.state === 'waiting',
  `woke=${blockedWake}`)

run("UPDATE jobs SET state = 'complete', status = 'complete', exit = 0, finished_at = ? WHERE id = 'child-1'", at)
const woke = await wakeParent('parent-1', 'characterization')
ok('wake.resumes_once',
  woke === true && get("SELECT state FROM jobs WHERE id = 'parent-1'")?.state === 'queued',
  `woke=${woke}`)

const wokeAgain = await wakeParent('parent-1', 'characterization')
ok('wake.idempotent',
  wokeAgain === false && get("SELECT state FROM jobs WHERE id = 'parent-1'")?.state === 'queued',
  `woke=${wokeAgain}`)

// --- 4. Eskalation ---------------------------------------------------------
const escalationInput = {
  missionId: 'mission-characterization',
  jobId: 'parent-1',
  cause: 'characterization_cause',
  evidence: '{"probe":true}',
  owner: 'orchestrator',
  nextAction: 'pruefen',
}
const first = escalate(escalationInput)
const second = escalate(escalationInput)
ok('escalation.idempotent_per_mission',
  first.created === true && second.created === false &&
  first.escalation.id === second.escalation.id,
  `first=${first.created} second=${second.created}`)

const resolved = resolveEscalation(first.escalation.id)
const resolvedAgain = resolveEscalation(first.escalation.id)
ok('escalation.resolve_cas',
  resolved.changed === true && resolvedAgain.changed === false,
  `first=${resolved.changed} second=${resolvedAgain.changed}`)

let invalid = null
try {
  escalate({ cause: 'x', evidence: '', owner: 'o', nextAction: 'n' })
} catch (error) {
  invalid = error
}
ok('escalation.evidence_required',
  invalid?.code === 'escalation_invalid' && invalid.feld === 'evidence',
  invalid ? `${invalid.code}/${invalid.feld}` : 'kein Fehler')

// --- 5. Dispatch-Guards ----------------------------------------------------
let managerOnly = null
try {
  await dispatchJobs(
    { role: 'editor', jobId: 'x', sessionId: 'y' },
    { jobs: [{ role: 'thinker', task: 't', acceptance: 'a' }] },
  )
} catch (error) {
  managerOnly = error
}
ok('dispatch.manager_only',
  /nur fuer Managerrollen/.test(String(managerOnly?.message || '')),
  managerOnly?.message || 'kein Fehler')

let acceptanceMissing = null
try {
  await dispatchJobs(
    { role: 'team-lead', jobId: 'x', sessionId: 'y' },
    { jobs: [{ role: 'editor', task: 't' }] },
  )
} catch (error) {
  acceptanceMissing = error
}
ok('dispatch.acceptance_required',
  /acceptance fehlt/.test(String(acceptanceMissing?.message || '')),
  acceptanceMissing?.message || 'kein Fehler')

// --- 6. Missionsstufen -----------------------------------------------------
const stageIds = MISSION_STAGES.map((stage) => stage.id)
ok('stages.count_and_order',
  stageIds.length === 7 &&
  stageIds.join(',') === 'plan,plan-review,implement,adversarial-review,harden,final-gate,push',
  stageIds.join(','))
ok('stages.plan_review_is_evil_twin',
  /evil-twin/.test(String(MISSION_STAGES[1]?.instruction || '')),
  'plan-review nennt evil-twin')
// Die Push-Stufe ist ein Release-Gate, kein Modelljob: kein Prompt, ein Gate.
// Der fruehere Prompt wurde nie gestartet; ein Text ohne Leser ist keine
// Anweisung, sondern Dekoration.
ok('stages.push_is_gate',
  MISSION_STAGES[6]?.gate === true && !MISSION_STAGES[6]?.instruction,
  'push ist Gate-Stufe ohne Modellprompt')

// --- Ausgabe ---------------------------------------------------------------
closeDb()
rmSync(dir, { recursive: true, force: true })

const failed = results.filter((entry) => !entry.ok)
for (const entry of results) {
  console.log(`${entry.ok ? 'PASS  ' : 'FAIL  '}${entry.name}${entry.detail ? ` — ${entry.detail}` : ''}`)
}
console.log(`\nLoop-Charakterisierung: ${results.length - failed.length}/${results.length} PASS`)
if (failed.length) process.exitCode = 1
