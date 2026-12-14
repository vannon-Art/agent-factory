// Adaptive Gilde: Sitzplan, Auto-/Handwahl, belegte Relation Combo,
// Maker/Ticker/Marker, Fokus-Eskalation, persistenter Kontext und
// Editor-Rivalitaet. Eigene Temp-DB, kein Netz, keine Provider-Calls.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const dir = mkdtempSync(path.join(tmpdir(), 'factory-relation-'))
process.env.FACTORY_DATA_DIR = dir
process.env.FACTORY_DB = path.join(dir, 'relation.db')

const { run, get, closeDb } = await import('../lib/db.mjs')
const { upsertCatalogModel } = await import('../lib/model-catalog.mjs')
const { reloadProviders } = await import('../lib/providers.mjs')
const {
  GUILD_TARGET, TEAM_SIZE, bindJobIdentity, decayedRelationRisk, guildSnapshot,
  guildWeights, rankGuild, selectGuildIdentityForRole, setGuildSelection, syncGuild,
} = await import('../lib/guild.mjs')
const {
  classifyFindingError, computeFocus, contextDirective, escalationForFocus,
  poolBaseline, recordRelationEvidence, refreshEditorRivalry, refreshObserverFocus,
  refreshRivalry, relationComboForAgent, relationStatsFor, rivalryBiasFor,
  rivalryDirective, rivalryFor, selfVoteBlocked, setRivalryBias,
  updateAgentContextState,
} = await import('../lib/relation.mjs')

const results = []
const check = (name, faults, detail = '') => results.push({ name, ok: faults.length === 0, faults, detail })
const has = (text, needle) => String(text || '').includes(needle)

for (const [index, model] of ['test/rel-a', 'test/rel-b', 'test/rel-c'].entries()) {
  upsertCatalogModel('custom', {
    model,
    pool: true,
    contextWindow: 64000 + index * 16000,
    maxOutputTokens: 8192,
    priceIn: 0.5,
    priceOut: 1,
  })
}
reloadProviders()

const seeded = syncGuild()
check('guild.target', seeded.created === GUILD_TARGET ? [] : [JSON.stringify(seeded)], `${seeded.created} Sitze`)
const snapshot = guildSnapshot()
check('guild.identities', snapshot.identities.length === GUILD_TARGET ? [] : [`identities=${snapshot.identities.length}`])
check('guild.team_cap', snapshot.team.length === TEAM_SIZE && snapshot.teamSize === TEAM_SIZE
  ? [] : [`team=${snapshot.team.length}/${snapshot.teamSize}`])
check('guild.seats', snapshot.identities.some((entry) => entry.seat > 1) &&
  new Set(snapshot.identities.map((entry) => entry.key)).size === GUILD_TARGET
  ? [] : snapshot.identities.map((entry) => `${entry.key}:${entry.seat}`))
check('guild.weights', snapshot.basis.weights.competence >= 0.06 &&
  Math.abs(Object.entries(snapshot.basis.weights)
    .filter(([key]) => key !== 'basis' && key !== 'role')
    .reduce((sum, [, value]) => sum + Number(value || 0), 0) - 1) < 0.01
  ? [] : [JSON.stringify(snapshot.basis.weights)])

const editors = snapshot.identities.filter((entry) => entry.role === 'editor')
const reviewers = snapshot.identities.filter((entry) => entry.role === 'crosscheck')
check('guild.role_candidates', editors.length >= 1 && reviewers.length >= 1
  ? [] : [`editoren=${editors.length} review=${reviewers.length}`])
const maker = editors[0]
const reviewer = reviewers[0]

// --- Handwahl vs. Automatik ------------------------------------------------
const pinned = setGuildSelection({ role: 'editor', identityId: maker.id })
const pinnedPick = selectGuildIdentityForRole('editor', { jobId: 'pin-job' })
check('selection.pin', pinned.mode === 'manual' && pinnedPick?.id === maker.id && pinnedPick.reason.includes('manuell')
  ? [] : [JSON.stringify({ pinned, pinnedPick })])
let wrongRoleRejected = false
try {
  setGuildSelection({ role: 'editor', identityId: reviewer.id })
} catch (error) {
  wrongRoleRejected = error.code === 'bad_request'
}
check('selection.wrong_role_rejected', wrongRoleRejected ? [] : ['fremde Rolle wurde akzeptiert'])
const cleared = setGuildSelection({ role: 'editor', identityId: null })
const autoPick = selectGuildIdentityForRole('editor', { jobId: 'auto-job-1', taskDomain: 'coding' })
check('selection.auto', cleared.mode === 'auto' && autoPick?.role === 'editor' && autoPick.id.startsWith('gld_')
  ? [] : [JSON.stringify({ cleared, autoPick })])
const rotations = new Set()
for (let index = 0; index < 12; index += 1) {
  rotations.add(selectGuildIdentityForRole('editor', { jobId: `rotate-${index}` })?.id)
}
check('selection.explores_pool', rotations.size >= 2 ? [] : [...rotations])

// --- Eine belegte Review-Serie --------------------------------------------
const at = new Date().toISOString()
run(
  `INSERT INTO jobs(id, role, task, provider, model, guild_identity_id, state, status, exit, created_at, finished_at, job_kind)
   VALUES ('rel-maker-job', 'editor', 'Exporte schneiden', ?, ?, ?, 'complete', 'complete', 0, ?, ?, 'work')`,
  maker.provider, maker.model, maker.id, at, at,
)
const findings = []
for (let index = 0; index < 5; index += 1) {
  findings.push({
    type: 'import',
    title: 'Named export fehlt',
    message: 'Import verweist auf eine Variable, die das Modul nicht exportiert',
    file: `src/module-${index}.js`,
    line: index + 1,
    severity: 4,
  })
}
for (let index = 0; index < 3; index += 1) {
  findings.push({ type: 'import', title: 'Export unklar', severity: 2 })
}
const reviewerJob = {
  id: 'rel-review-job',
  role: 'crosscheck',
  agent_id: reviewer.id,
  guildIdentityId: reviewer.id,
  parent_id: 'rel-maker-job',
  contract: { findings },
}
check('relation.classify', classifyFindingError(findings[0]) === 'import' &&
  classifyFindingError({ message: 'Contract fehlt' }) === 'contract'
  ? [] : [classifyFindingError(findings[0])])
const evidence = recordRelationEvidence({
  job: reviewerJob,
  agent: { id: reviewer.id, role: 'crosscheck' },
  contract: { findings },
})
check('relation.evidence', evidence.recorded.length === 8 &&
  evidence.recorded.filter((entry) => entry.confirmed).length === 5
  ? [] : [JSON.stringify(evidence.recorded)])
const repeated = recordRelationEvidence({
  job: reviewerJob,
  agent: { id: reviewer.id, role: 'crosscheck' },
  contract: { findings },
})
check('relation.idempotent', repeated.recorded.length === 0 ? [] : [JSON.stringify(repeated.recorded)])
const stats = relationStatsFor(reviewer.id, { asObserver: true })
check('relation.stats', stats[0]?.errorClass === 'import' && stats[0]?.reported === 8 && stats[0]?.confirmed === 5
  ? [] : [JSON.stringify(stats[0])])
const combo = relationComboForAgent({ actorId: reviewer.id, role: 'crosscheck', jobId: 'rel-review-job' })
check('relation.combo_escalates', combo && combo.focus >= 1 && combo.escalation >= 1 &&
  combo.requestedChecks.includes('export-scan') &&
  has(combo.directive, 'Export-Gegenprobe')
  ? [] : [JSON.stringify(combo)])
check('relation.combo_counts', combo && has(combo.directive, `${maker.name}`) && has(combo.directive, '5 von 8')
  ? [] : [combo?.directive])
check('relation.focus_formula', computeFocus({ reported: 8, confirmed: 5, severityAvg: 3, threshold: 0.15 }) > 1 &&
  computeFocus({ reported: 8, confirmed: 0, severityAvg: 5, threshold: 0.15 }) === 0 &&
  escalationForFocus(3.1) === 3
  ? [] : [computeFocus({ reported: 8, confirmed: 5, severityAvg: 3, threshold: 0.15 })])
const makerState = get('SELECT * FROM agent_context_state WHERE actor_id = ?', maker.id)
const reviewerState = get('SELECT * FROM agent_context_state WHERE actor_id = ?', reviewer.id)
check('marker.maker', Number(makerState?.maker_ticks) === 8 && Number(makerState?.markers) === 5
  ? [] : [JSON.stringify(makerState)])
check('marker.reviewer', Number(reviewerState?.markers) === 0 && Number(reviewerState?.ticker_ticks) === 1 &&
  Number(reviewerState?.focus) >= 1
  ? [] : [JSON.stringify(reviewerState)])

// Ohne Beleg und ohne Fokus wird nichts injiziert.
const fresh = snapshot.identities.find((entry) => entry.role === 'static-analyst')

// Kanonisches Crosscheck-Finding: Ort steht im `problem`-Text, der Maker im
// `reviewedJobId`. Ohne diesen Adapter war jeder kanonische Befund "Sonstiges"
// und wurde nie bestaetigt.
const canonicalEvidence = recordRelationEvidence({
  job: {
    id: 'rel-canonical-job',
    role: 'crosscheck',
    agent_id: reviewer.id,
    guildIdentityId: reviewer.id,
  },
  agent: { id: reviewer.id, role: 'crosscheck' },
  contract: {
    findings: [{
      id: 'f-1',
      severity: 'blockiert',
      problem: 'Import fehlt: export xyz in src/a.ts:12',
      required_correction: 'Export ergaenzen',
      reviewedJobId: 'rel-maker-job',
    }],
  },
})
const canonical = canonicalEvidence.recorded[0]
check('relation.canonical_finding', canonical?.errorClass === 'import' && canonical.severity === 4 &&
  canonical.confirmed === true && canonical.makerId === maker.id
  ? [] : [JSON.stringify(canonical)])
const canonicalRow = get('SELECT maker_id, confirmed, rejected FROM relation_evidence WHERE job_id = ?', 'rel-canonical-job')
check('relation.canonical_persisted', canonicalRow?.maker_id === maker.id &&
  Number(canonicalRow?.confirmed) === 1 && Number(canonicalRow?.rejected) === 0
  ? [] : [JSON.stringify(canonicalRow)])

// Kein Maker genannt, kein Elternjob: der Befund bleibt gespeichert, belastet
// aber niemanden. Der fruehere Session-Fallback war Raten.
const beforeUnattributed = get('SELECT maker_ticks, markers FROM agent_context_state WHERE actor_id = ?', maker.id)
recordRelationEvidence({
  job: {
    id: 'rel-unattributed-job',
    role: 'crosscheck',
    agent_id: fresh.id,
    guildIdentityId: fresh.id,
  },
  agent: { id: fresh.id, role: 'crosscheck' },
  contract: { findings: [{ type: 'import', title: 'Export unklar', severity: 2 }] },
})
const unattributedRow = get('SELECT maker_id FROM relation_evidence WHERE job_id = ?', 'rel-unattributed-job')
const afterUnattributed = get('SELECT maker_ticks, markers FROM agent_context_state WHERE actor_id = ?', maker.id)
check('relation.unattributed_no_blame', unattributedRow?.maker_id === null &&
  Number(afterUnattributed?.maker_ticks) === Number(beforeUnattributed?.maker_ticks) &&
  Number(afterUnattributed?.markers) === Number(beforeUnattributed?.markers)
  ? [] : [JSON.stringify({ row: unattributedRow, before: beforeUnattributed, after: afterUnattributed })])

const freshCombo = relationComboForAgent({ actorId: fresh.id, role: 'static-analyst', jobId: 'fresh-job' })
check('relation.no_phantom', freshCombo === null ? [] : [JSON.stringify(freshCombo)])

// --- Fokus-Schwelle: Anker, Pool ohne den Gemessenen, Schrumpfung ----------
// Zwei Beobachter derselben Fehlerklasse. Der Pool des einen darf den anderen
// enthalten, sich selbst aber nicht: sonst ist der Reviewer seine eigene
// Vergleichsmasse und misst sich gegen einen Durchschnitt, den er mitbestimmt.
const focusAt = new Date().toISOString()
const focusStat = (observerId, reported, confirmed, severitySum) => run(
  `INSERT INTO agent_relation_stats
   (observer_id, target_id, error_class, role, reported, confirmed, false_alarms, severity_sum, updated_at)
   VALUES (?, 'focus-target', 'docs', 'crosscheck', ?, ?, 0, ?, ?)`,
  observerId, reported, confirmed, severitySum, focusAt,
)
focusStat('focus-pool', 40, 4, 160) // Quote 0,10
focusStat('focus-single', 1, 1, 5) // ein Treffer, Schwere 5
const poolForSingle = poolBaseline('docs', 'focus-single')
const poolWithSelf = poolBaseline('docs', '')
check('focus.pool_excludes_observer', poolForSingle === 0.1 &&
  poolWithSelf === 5 / 41 && poolForSingle !== poolWithSelf
  ? [] : [JSON.stringify({ poolForSingle, poolWithSelf })])

const single = refreshObserverFocus('focus-single', 'crosscheck')
check('focus.single_observation', single.escalation === 0 && single.focus > 0 && single.focus < 1
  ? [] : [JSON.stringify(single)])
const singleAgain = refreshObserverFocus('focus-single', 'crosscheck')
check('focus.stable_repeat', singleAgain.focus === single.focus &&
  singleAgain.threshold === single.threshold &&
  singleAgain.escalation === single.escalation
  ? [] : [JSON.stringify({ single, singleAgain })])

// Der Anker ist der einzige gespeicherte Grundwert. Zehn Aufrufe ohne neues
// Datum duerfen ihn nicht verschieben; `threshold` ist die Ableitung und steht
// deshalb nicht auf dem Anker.
const anchorBefore = Number(get('SELECT threshold_base FROM agent_context_state WHERE actor_id = ?', 'focus-single')?.threshold_base)
for (let index = 0; index < 10; index += 1) refreshObserverFocus('focus-single', 'crosscheck')
const anchored = get('SELECT threshold, threshold_base FROM agent_context_state WHERE actor_id = ?', 'focus-single')
check('focus.anchor_stable', anchorBefore === 0.15 &&
  Number(anchored?.threshold_base) === 0.15 &&
  Number(anchored?.threshold) !== Number(anchored?.threshold_base) &&
  Number(anchored?.threshold) === single.threshold
  ? [] : [JSON.stringify({ anchorBefore, anchored, learned: single.threshold })])

// Ein Lauf, der nur Duplikate liefert, hat nichts gemessen. Der Fokus darf sich
// nicht bewegen — auch nicht, wenn derselbe Befund zehnmal ankommt.
const beforeDedupe = get('SELECT focus, threshold FROM agent_context_state WHERE actor_id = ?', reviewer.id)
const dedupe = recordRelationEvidence({
  job: reviewerJob,
  agent: { id: reviewer.id, role: 'crosscheck' },
  contract: { findings },
})
const afterDedupe = get('SELECT focus, threshold FROM agent_context_state WHERE actor_id = ?', reviewer.id)
check('focus.duplicate_no_drift', dedupe.recorded.length === 0 &&
  Number(afterDedupe?.focus) === Number(beforeDedupe?.focus) &&
  Number(afterDedupe?.threshold) === Number(beforeDedupe?.threshold) &&
  dedupe.focus === Number(beforeDedupe?.focus)
  ? [] : [JSON.stringify({ beforeDedupe, afterDedupe, dedupe })])


// --- Persistenter Kontext -------------------------------------------------
updateAgentContextState(reviewer.id, {
  role: 'crosscheck',
  summary: 'Exporte von Rune geprueft, fünf belegte Importfehler.',
  lesson: 'Import/Export: bei Rune zuerst die Exportliste lesen.',
  bumpTurns: true,
})
const memory = contextDirective(reviewer.id)
check('context.persistent', has(memory, 'Agenten-Gedächtnis') && has(memory, 'Exportliste') && has(memory, 'Fokus')
  ? [] : [memory])
// Ein reines Statustoken ist keine Erinnerung und darf den naechsten Auftrag
// nicht ueberschreiben; echte Saetze bleiben.
updateAgentContextState(reviewer.id, { summary: 'LOOP-RESTART-OK' })
check('context.status_token_filtered', contextDirective(reviewer.id).includes('LOOP-RESTART-OK')
  ? ['Statustoken leakt in den Prompt'] : [])

// --- Editor-Rivalitaet aus echten Messlaeufen ------------------------------
function insertMeasured(identity, index, composite, role = 'editor') {
  const jobId = `rival-${identity.id}-${index}`
  run(
    `INSERT INTO jobs(id, role, task, provider, model, guild_identity_id, state, status, exit, created_at, finished_at, job_kind)
     VALUES (?, ?, 'Rivalenlauf', ?, ?, ?, 'complete', 'complete', 0, ?, ?, 'work')`,
    jobId, role, identity.provider, identity.model, identity.id, at, at,
  )
  run(
    `INSERT INTO agent_work_telemetry
     (job_id, agent_id, role, specialization, task_domain, skillset_key, skill_ids,
      quality_score, efficiency_score, composite_score, xp_delta, tokens, duration_ms, created_at)
     VALUES (?, ?, ?, 'code-editor', 'coding', 'none', '[]', ?, ?, ?, 10, 800, 1200, ?)`,
    jobId, identity.id, role, composite, composite, composite, at,
  )
}
for (let index = 0; index < 5; index += 1) insertMeasured(editors[0], index, 0.82)
for (let index = 0; index < 5; index += 1) insertMeasured(editors[1], index, 0.55)
const rivalry = refreshEditorRivalry()
check('rivalry.pair', rivalry && rivalry.rounds === 5 &&
  new Set([rivalry.a.id, rivalry.b.id, editors[0].id, editors[1].id]).size === 2
  ? [] : [JSON.stringify(rivalry)])
const rivalInfo = rivalryFor(editors[0].id) || rivalryFor(editors[1].id)
check('rivalry.marked', rivalInfo && rivalInfo.rounds === 5 &&
  has(rivalryDirective(rivalry.a.id), 'Rivale') && has(rivalryDirective(rivalry.b.id), 'Rivale')
  ? [] : [JSON.stringify(rivalInfo)])

// --- Rivalitaet gilt fuer alle Rollen --------------------------------------
const crossA = reviewers[0]
const crossB = reviewers[1]
for (let index = 0; index < 4; index += 1) insertMeasured(crossA, index, 0.78, 'crosscheck')
for (let index = 0; index < 4; index += 1) insertMeasured(crossB, index, 0.61, 'crosscheck')
const crossRivalry = refreshRivalry('crosscheck')
check('rivalry.generalized', crossRivalry?.role === 'crosscheck' && crossRivalry.rounds === 4 &&
  rivalryFor(crossA.id)?.role === 'crosscheck' &&
  has(rivalryDirective(crossA.id), 'Rivale')
  ? [] : [JSON.stringify({ crossRivalry, forA: rivalryFor(crossA.id) })])

const measured = guildSnapshot()
const best = measured.identities.find((entry) => entry.id === editors[0].id)
const second = measured.identities.find((entry) => entry.id === editors[1].id)
check('ranking.measured_competence', best?.competence?.samples === 5 && second?.competence?.samples === 5 &&
  best.score > second.score
  ? [] : [JSON.stringify({ best: best?.score, second: second?.score, a: best?.competence, b: second?.competence })])
check('ranking.rivalry_exposed', measured.rivalry && measured.rivalry.rounds === 5
  ? [] : [JSON.stringify(measured.rivalry)])
check('ranking.weights_adapt', guildWeights(measured.identities).competence > guildWeights([]).competence
  ? [] : [JSON.stringify({ measured: guildWeights(measured.identities).competence, empty: guildWeights([]).competence })])
const crossEntry = measured.identities.find((entry) => entry.id === crossA.id)
check('rivalry.guild_exposed', crossEntry?.rivalry?.role === 'crosscheck' &&
  Array.isArray(measured.rivalries) && measured.rivalries.some((entry) => entry.role === 'crosscheck')
  ? [] : [JSON.stringify({ cross: crossEntry?.rivalry, roles: measured.rivalries?.map((entry) => entry.role) })])

const biasAt = new Date().toISOString()
setRivalryBias({ role: 'crosscheck', questionKey: 'q-export', actorId: crossA.id, rivalId: crossB.id, bias: 0.8, decay: 0.5, now: biasAt })
const biasNow = rivalryBiasFor({ role: 'crosscheck', questionKey: 'q-export', actorId: crossA.id, rivalId: crossB.id, now: biasAt })
check('rivalry.bias_per_question', biasNow?.bias === 0.8 && biasNow.effective === 0.8 && biasNow.open === false
  ? [] : [JSON.stringify(biasNow)])
const biasOld = rivalryBiasFor({
  role: 'crosscheck', questionKey: 'q-export', actorId: crossA.id, rivalId: crossB.id,
  now: new Date(Date.parse(biasAt) + 30 * 86400000).toISOString(),
})
check('rivalry.bias_decay', biasOld?.decay === 0.5 && biasOld.effective === 0.4
  ? [] : [JSON.stringify(biasOld)])
let selfVoteRejected = false
try {
  setRivalryBias({ role: 'crosscheck', questionKey: 'q-self', actorId: crossA.id, rivalId: crossA.id, bias: 0.9 })
} catch (error) {
  selfVoteRejected = error.code === 'bad_request' && /Selbst-Vote/.test(error.message)
}
const selfRead = rivalryBiasFor({ role: 'crosscheck', questionKey: 'q-export', actorId: crossA.id, rivalId: crossA.id, now: biasAt })
check('rivalry.self_vote_blocked', selfVoteRejected && selfVoteBlocked(crossA.id, crossA.id) &&
  !selfVoteBlocked(crossA.id, crossB.id) && selfRead?.blocked === true && selfRead.effective === 0
  ? [] : [JSON.stringify({ selfVoteRejected, selfRead })])

run(
  `INSERT INTO agent_rivalry(role, a_id, b_id, rounds, a_wins, b_wins, a_score, b_score, last_job_id, updated_at)
   VALUES ('thinker', 'think-a', 'think-b', 1, 1, 0, 0.5, 0.4, NULL, ?)
   ON CONFLICT(role) DO UPDATE SET a_id = 'think-a', b_id = 'think-b'`,
  at,
)
const openPair = refreshRivalry('thinker')
const kept = get("SELECT * FROM agent_rivalry WHERE role = 'thinker'")
const openRow = get("SELECT * FROM agent_rivalry_bias WHERE role = 'thinker' AND question_key = '*'")
const openBias = rivalryBiasFor({ role: 'thinker', questionKey: 'q-open' })
check('rivalry.missing_pair_open', openPair === null && kept?.a_id === 'think-a' &&
  Number(openRow?.open) === 1 && openBias?.open === true && openBias.bias === 0
  ? [] : [JSON.stringify({ openPair, kept, openRow, openBias })])

const riskNow = '2026-12-09T00:00:00.000Z'
const riskOld = '2026-06-01T00:00:00.000Z'
const recentRisk = decayedRelationRisk(4, riskNow, riskNow)
const fadedRisk = decayedRelationRisk(4, riskOld, riskNow)
const riskBase = {
  id: 'risk', key: 'risk', role: 'editor', xp: 0,
  router: { attempts: 0, valid: 0, reliability: 0, score: 0 },
  stats: { completed: 0, jobs: 0, lastAt: null },
  competence: { samples: 0 },
  cost: { perJob: 0 },
  relation: { reported: 1, confirmed: 4, lastAt: null },
}
const riskRanked = rankGuild([
  { ...riskBase, id: 'risk-old', key: 'risk-old', relation: { ...riskBase.relation, lastAt: riskOld } },
  { ...riskBase, id: 'risk-new', key: 'risk-new', relation: { ...riskBase.relation, lastAt: riskNow } },
], { weights: guildWeights([]) })
const riskOldEntry = riskRanked.find((entry) => entry.id === 'risk-old')
const riskNewEntry = riskRanked.find((entry) => entry.id === 'risk-new')
check('risk.decay', fadedRisk < recentRisk && recentRisk === 1 &&
  riskOldEntry.scoreParts.relationRisk < riskNewEntry.scoreParts.relationRisk &&
  riskOldEntry.score > riskNewEntry.score
  ? [] : [JSON.stringify({ recentRisk, fadedRisk, old: riskOldEntry?.scoreParts, new: riskNewEntry?.scoreParts })])

// --- Persona-Bindung am Job ------------------------------------------------
run(
  `INSERT INTO jobs(id, role, task, state, created_at)
   VALUES ('bind-job', 'editor', 'Bindung', 'queued', ?)`,
  at,
)
bindJobIdentity('bind-job', maker.id)
check('job.identity_bound', get('SELECT guild_identity_id FROM jobs WHERE id = ?', 'bind-job')?.guild_identity_id === maker.id
  ? [] : ['Bindung fehlt'])

const failed = results.filter((entry) => !entry.ok)
for (const entry of results) {
  console.log(`${entry.ok ? 'PASS' : 'FAIL'}  ${entry.name}${entry.detail ? ` — ${entry.detail}` : ''}`)
  if (!entry.ok) for (const fault of entry.faults) console.log(`      ${fault}`)
}
console.log(`\nGilde/Relation: ${results.length - failed.length}/${results.length} PASS`)

closeDb()
rmSync(dir, { recursive: true, force: true })
process.exit(failed.length ? 1 : 0)
