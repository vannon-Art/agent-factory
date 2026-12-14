// Uebergabe-Integritaet ueber mehrere Agenten und einen Review (Szenarien
// A-H, soweit sie ohne Provider laufen). Alles echt: echte SQLite, echte
// Transition-Guard, echte Queue, echter Handoff, echter Outbox-Dispatcher,
// echter Reconciler. Kein Mock-Subsystem.
//
// Der Test zeigt zuerst die Schwachstellen, die behoben wurden:
// - korruptes Event-JSON wurde als `{}` zugestellt und galt als Erfolg,
// - Producer-Felder im Envelope verschwanden still,
// - der Payload einer Zeile war nirgends pruefbar,
// - HANDOFF_VERSION wurde geschrieben, aber nie gelesen,
// - der Review hatte keine maschinenlesbare Zuordnung zu den geprueften Jobs.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdir } from 'node:fs/promises'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.handoff-integrity')
process.env.FACTORY_DATA_DIR = path.relative(ROOT, TMP)
process.env.FACTORY_DB = path.relative(ROOT, path.join(TMP, 'factory.db'))
process.env.FACTORY_WORKERS = '0'

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

const { removeTree } = await import('./lib/tmp-cleanup.mjs')
await removeTree(TMP)
await mkdir(TMP, { recursive: true })

const { all, get, run, closeDb } = await import('../lib/db.mjs')
const { nowIso } = await import('../lib/store.mjs')
const { transition } = await import('../lib/domain/transitions.mjs')
const { enqueueBatch } = await import('../lib/job-queue.mjs')
const { recordRevision, revisionHistory } = await import('../lib/mission/plan.mjs')
const { jobRunnableProblem } = await import('../lib/orchestrator/queue-guard.mjs')
const { buildHandoff, renderHandoff, handoffProblems, HANDOFF_VERSION } = await import('../lib/orchestrator/manager/handoff.mjs')
const { emitEvent, dedupeKeyFor } = await import('../lib/events/emit.mjs')
const { dispatchPending } = await import('../lib/events/dispatcher.mjs')
const { sha256Hex, INTEGRITY_VERSION } = await import('../lib/domain/integrity.mjs')
const { reviewReferencesFor } = await import('../lib/review-independence.mjs')
const { reconcile } = await import('../lib/orchestrator/recovery.mjs')
await import('../lib/events/handlers.mjs')

const MISSION = 'mission-handoff-1'
const ROOT_JOB_PLACEHOLDER = 'job-root-handoff'

run(
  `INSERT INTO missions(id, session_id, goal, state, stage, created_at, updated_at)
   VALUES (?, ?, ?, 'running', 'plan', ?, ?)`,
  MISSION, 'sess-handoff-integrity', 'Datenintegritaet der Uebergabe', nowIso(), nowIso(),
)
recordRevision(MISSION, { revision: 1, scope: 'Slice A', acceptance: 'Alle Checks gruen', author: 'user' })

const finish = (jobId, { contract = null, preview = '', status = 'complete', exit = 0 } = {}) => {
  transition(jobId, 'claim')
  return transition(jobId, 'finish', {
    state: status === 'complete' ? 'complete' : 'failed',
    status,
    exit,
    contract: contract ? JSON.stringify(contract) : null,
    result_preview: preview,
    finished_at: nowIso(),
  })
}

// --- A. Normale Uebergabe: Agent 1 -> Agent 2, beide unter einem Root -------
const [first] = await enqueueBatch([{
  role: 'editor',
  task: 'Schritt implementieren',
  missionId: MISSION,
  revision: 1,
  acceptance: 'Implementierung liegt vor',
  parentId: ROOT_JOB_PLACEHOLDER,
}], { allowChildren: true })
ok('handover.identity_and_binding',
  Boolean(first.id) && first.missionId === MISSION && Number(first.revision) === 1 && first.parentId === ROOT_JOB_PLACEHOLDER,
  `id=${first.id} mission=${first.missionId} rev=${first.revision}`)

const firstContract = {
  version: 1,
  role: 'editor',
  status: 'complete',
  summary: 'Router gebaut',
  evidence: ['lib/router.mjs:1'],
  board: [],
}
ok('handover.finish_transition', finish(first.id, { contract: firstContract, preview: 'Ergebnis A' }).changed === true)

const [second] = await enqueueBatch([{
  role: 'editor',
  task: 'Ergebnis verarbeiten',
  missionId: MISSION,
  revision: 1,
  acceptance: 'Verarbeitung belegt',
  parentId: ROOT_JOB_PLACEHOLDER,
}], { allowChildren: true })
ok('handover.follow_up_enqueued', second.revision === 1 && second.missionId === MISSION)

// --- Envelope: Herkunft, Revision, Schema-Version, Hash ---------------------
const rows = all(
  `SELECT id, role, state, status, exit, mission_id, revision, contract, result_preview, finished_at
     FROM jobs WHERE id = ?`,
  first.id,
)
const bundle = buildHandoff(ROOT_JOB_PLACEHOLDER, rows)
const entry = bundle.entries[0]
ok('handoff.version_written', bundle.version === HANDOFF_VERSION && entry.schemaVersion === HANDOFF_VERSION)
ok('handoff.provenance_fields',
  entry.sourceJobId === ROOT_JOB_PLACEHOLDER && entry.missionId === MISSION
    && Number(entry.revision) === 1 && entry.resultRef === `job:${first.id}`,
  `source=${entry.sourceJobId} mission=${entry.missionId} rev=${entry.revision}`)
ok('handoff.produced_at', typeof bundle.producedAt === 'string' && !Number.isNaN(Date.parse(bundle.producedAt)))
ok('handoff.problems_clean', handoffProblems(bundle).length === 0, handoffProblems(bundle).join('; '))

// Der Hash ist nachrechenbar und deckt Roh-Contract + Vorschau ab.
const rawRow = get('SELECT contract, result_preview FROM jobs WHERE id = ?', first.id)
const expectedHash = sha256Hex({ contract: String(rawRow.contract ?? ''), preview: String(rawRow.result_preview ?? '') })
ok('handoff.result_hash_matches', entry.resultHash === expectedHash, `v${INTEGRITY_VERSION} ${String(entry.resultHash).slice(0, 12)}`)
ok('handoff.hash_is_full_sha256', /^[0-9a-f]{64}$/.test(String(entry.resultHash)))

// Ein manipulierter Contract ergibt einen anderen Hash: Integritaet ist
// pruefbar, nicht behauptet.
const tamperedHash = sha256Hex({ contract: rawRow.contract.replace('Router gebaut', 'Router gebaut!'), preview: String(rawRow.result_preview ?? '') })
ok('handoff.hash_detects_change', tamperedHash !== entry.resultHash)

// --- Review: maschinenlesbare Zuordnung -------------------------------------
const [review] = await enqueueBatch([{
  role: 'crosscheck',
  task: 'Ergebnis gegen Auftrag pruefen',
  missionId: MISSION,
  revision: 1,
  acceptance: 'Urteil mit Belegen',
  parentId: ROOT_JOB_PLACEHOLDER,
}], { allowChildren: true })
const refs = reviewReferencesFor(review.id, { all })
const ref = refs.find((item) => item.jobId === first.id)
ok('review.reference_present', Boolean(ref), `refs=${refs.map((item) => item.jobId).join(',') || 'keine'}`)
ok('review.reference_is_bound',
  Boolean(ref) && ref.missionId === MISSION && Number(ref.revision) === 1 && ref.resultHash === expectedHash,
  ref ? `rev=${ref.revision} hash=${String(ref.resultHash).slice(0, 12)}` : 'kein Ref')
// Ein Pruefer darf sich nicht selbst pruefen.
const selfRefs = reviewReferencesFor(first.id, { all }).filter((item) => item.jobId === first.id)
ok('review.excludes_self', selfRefs.length === 0)

// --- B. Veraltete Daten: Revision erhoeht, alte Arbeit wird abgewiesen -----
run('UPDATE missions SET revision = revision + 1, updated_at = ? WHERE id = ?', nowIso(), MISSION)
// Die Revision ist eine Zeile in der Historie, nicht nur ein Zaehler. Der
// Produktionspfad (updateMissionScope) schreibt sie mit; hier wird derselbe
// Schritt einzeln gefahren, damit der Test keinen Zaehler ohne Zeile erzeugt.
recordRevision(MISSION, { revision: 2, scope: 'Slice B', acceptance: 'Neue Abnahme', author: 'user' })
let staleError = null
try {
  await enqueueBatch([{ role: 'editor', task: 'Alte Revision', missionId: MISSION, revision: 1, acceptance: 'x' }])
} catch (error) {
  staleError = error
}
ok('stale.enqueue_rejected', staleError?.code === 'stale_revision', staleError ? String(staleError.code) : 'nicht abgewiesen')
const guardReason = jobRunnableProblem(get('SELECT id, state, mission_id, revision, parent_id, superseded_by FROM jobs WHERE id = ?', second.id))
ok('stale.running_input_flagged', guardReason === 'stale_revision' || guardReason === 'parent_missing', String(guardReason))
ok('stale.history_kept', revisionHistory(MISSION).length === 2, `revisionen=${revisionHistory(MISSION).length}`)

// Unter der neuen Revision geht es weiter: der Folgeagent arbeitet auf rev 2.
const [third] = await enqueueBatch([{
  role: 'editor',
  task: 'Neue Revision verarbeiten',
  missionId: MISSION,
  revision: 2,
  acceptance: 'Unter rev 2 erledigt',
  parentId: ROOT_JOB_PLACEHOLDER,
}], { allowChildren: true })
ok('revision.new_work_accepted', Number(third.revision) === 2)
finish(third.id, { contract: { version: 1, role: 'editor', status: 'complete', summary: 'rev 2', evidence: [], board: [] }, preview: 'Ergebnis rev2' })
const mixed = buildHandoff(ROOT_JOB_PLACEHOLDER, all(
  `SELECT id, role, state, status, exit, mission_id, revision, contract, result_preview, finished_at
     FROM jobs WHERE id IN (?, ?) ORDER BY rowid ASC`,
  first.id, third.id,
))
ok('revision.handoff_carries_each_revision',
  mixed.entries.map((item) => Number(item.revision)).join(',') === '1,2',
  mixed.entries.map((item) => item.revision).join(','))

// --- Event-Replay: derselbe Vorgang wirkt einmal ---------------------------
const [parent] = await enqueueBatch([{ role: 'orchestrator', task: 'Wartet auf Kind', acceptance: 'Kind fertig' }])
transition(parent.id, 'wait')
const child = first
const dedupe = dedupeKeyFor('job.end', { jobId: child.id, status: 'complete', exit: 0 })
const ev1 = emitEvent('job.end', { jobId: child.id, status: 'complete', exit: 0 })
const ev2 = emitEvent('job.end', { jobId: child.id, status: 'complete', exit: 0 })
ok('events.dedupe_identity', ev1.dedupeKey === ev2.dedupeKey && ev1.dedupeKey === dedupe)
ok('events.payload_hash_stored', /^[0-9a-f]{64}$/.test(String(get('SELECT payload_hash FROM events WHERE seq = ?', ev1.id)?.payload_hash)))

// Der Handler weckt den Wartenden genau einmal.
const noop = () => {}
transition(parent.id, 'resume')
transition(parent.id, 'claim')
transition(parent.id, 'finish', { state: 'complete', status: 'complete', exit: 0 })
const [waiter] = await enqueueBatch([{ role: 'orchestrator', task: 'Wartet auf Job-End', acceptance: 'Kind fertig' }])
const [lateChild] = await enqueueBatch([{
  role: 'editor', task: 'Spaetes Kind', missionId: MISSION, revision: 2, acceptance: 'fertig', parentId: waiter.id,
}], { allowChildren: true })
finish(lateChild.id, { preview: 'fertig' })
transition(waiter.id, 'wait')
const lateEvent = emitEvent('job.end', { jobId: lateChild.id, status: 'complete', exit: 0 })
await dispatchPending({ limit: 20 })
ok('events.wake_once', get('SELECT state FROM jobs WHERE id = ?', waiter.id)?.state === 'queued',
  String(get('SELECT state FROM jobs WHERE id = ?', waiter.id)?.state))
// Replay: dieselbe Zeile erneut zustellen. Kein zweiter Effekt, kein Fehler.
run(`UPDATE events SET status = 'new', next_at = NULL WHERE seq = ?`, lateEvent.id)
await dispatchPending({ limit: 20 })
ok('events.replay_idempotent',
  get('SELECT state FROM jobs WHERE id = ?', waiter.id)?.state === 'queued'
    && get('SELECT status FROM events WHERE seq = ?', lateEvent.id)?.status === 'done',
  `state=${get('SELECT state FROM jobs WHERE id = ?', waiter.id)?.state}`)
// Eine zweite Zeile mit derselben Identitaet wird als Duplikat geschlossen.
const duplicate = emitEvent('job.end', { jobId: lateChild.id, status: 'complete', exit: 0 })
await dispatchPending({ limit: 20 })
ok('events.duplicate_closed',
  ['ignored', 'done'].includes(String(get('SELECT status FROM events WHERE seq = ?', duplicate.id)?.status))
    && get('SELECT dedupe_key FROM events WHERE seq = ?', ev2.id)?.dedupe_key === ev2.dedupeKey)

// --- D. Fehlerhafte Uebergabe: kaputtes JSON ist kein Erfolg ---------------
run(
  `INSERT INTO events(at, type, data, status, dedupe_key, correlation_id)
   VALUES (?, 'job.end', '{kaputt', 'new', 'evt:test:corrupt-json', 'system')`,
  nowIso(),
)
const corruptSeq = Number(get(`SELECT seq FROM events WHERE dedupe_key = 'evt:test:corrupt-json'`).seq)
const corruptResult = await dispatchPending({ limit: 20 })
const corruptRow = get('SELECT status, handler FROM events WHERE seq = ?', corruptSeq)
ok('events.corrupt_json_not_done', corruptRow?.status === 'failed', `status=${corruptRow?.status} failed=${corruptResult.failed}`)
ok('events.corrupt_json_traced',
  Boolean(get(`SELECT seq FROM events WHERE type = 'event.corrupt' AND data LIKE ?`, `%${corruptSeq}%`)))

// Manipulierte Nutzdaten: Hash passt nicht mehr.
const sealed = emitEvent('job.end', { jobId: lateChild.id, status: 'failed', exit: 96 })
run(`UPDATE events SET data = ? WHERE seq = ?`, JSON.stringify({ jobId: 'job-gefaked', status: 'failed', exit: 96 }), sealed.id)
await dispatchPending({ limit: 20 })
ok('events.hash_mismatch_failed', get('SELECT status FROM events WHERE seq = ?', sealed.id)?.status === 'failed')
ok('events.hash_mismatch_traced',
  Boolean(get(`SELECT seq FROM events WHERE type = 'event.integrity' AND data LIKE ?`, `%${sealed.id}%`)))

// --- E. Prozessabbruch: abgelaufene Lease wird vom Reconciler repariert -----
const [abandoned] = await enqueueBatch([{ role: 'editor', task: 'Wird abgebrochen', missionId: MISSION, revision: 2, acceptance: 'fertig' }])
transition(abandoned.id, 'claim')
run('UPDATE jobs SET lease_until = ? WHERE id = ?', Date.now() - 5000, abandoned.id)
const sweep = await reconcile({ limit: 10 })
const afterSweep = get('SELECT state FROM jobs WHERE id = ?', abandoned.id)?.state
ok('recovery.lease_swept', ['queued', 'blocked'].includes(String(afterSweep)) || sweep.requeued + sweep.blocked > 0,
  `state=${afterSweep} requeued=${sweep.requeued} blocked=${sweep.blocked}`)
ok('recovery.entry_logged', Boolean(get('SELECT id FROM recoveries WHERE ref_id = ? LIMIT 1', abandoned.id)))

// --- F. Schema-/Envelope-Drift: falsche Handoff-Version faellt auf ---------
const oldBundle = { ...bundle, version: 1 }
const oldProblems = handoffProblems(oldBundle)
ok('handoff.old_version_rejected', oldProblems.some((item) => item.includes('Version')), oldProblems.join('; '))
ok('handoff.render_warns', renderHandoff(oldBundle).includes('UNGUELTIG'))
const missingHash = handoffProblems({ ...bundle, entries: [{ ...entry, resultHash: null }] })
ok('handoff.missing_hash_rejected', missingHash.some((item) => item.includes('resultHash')))

closeDb()
await removeTree(TMP)
if (failed) {
  console.log(`${failed} Pruefung(en) rot`)
  process.exit(1)
}
console.log('Uebergabe-Integritaet gruen (Herkunft, Revision, Hash, Replay, Abbruch)')
