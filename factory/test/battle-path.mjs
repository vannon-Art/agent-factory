// Vertikaler Battle-Pfad: Intake-Katalog -> Pflichtantworten -> Freigabe ->
// blockierte Mission -> team_meeting-Job -> persistiertes Battle -> Nutzer-
// Freigabe -> Plan-Job. Veto und Reopen laufen denselben Weg, aber ohne Job.
//
// Der Test nutzt fuenf gueltige Pins aus dem Router mit injizierten Routen und
// ein Fake-Battle. Er beweist Verdrahtung und Gates, nicht die Qualitaet echter
// Modellantworten und nicht die Verfuegbarkeit eines echten Modellpools.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const dir = mkdtempSync(path.join(tmpdir(), 'factory-battle-path-'))
process.env.FACTORY_DATA_DIR = dir
process.env.FACTORY_DB = path.join(dir, 'battle-path.db')
// Kein Worker soll den team_meeting-Job zwischen Enqueue und dem direkten
// runTeamMeetingJob-Aufruf claimen. Der Test prueft den Jobkoerper, nicht pump.
process.env.FACTORY_WORKERS = '0'
// Der feste End-to-End-Fall spricht ausschliesslich mit dem lokalen Stub.
// Die Werte sind Dummy-Keys; kein echter Provider-Call verlaesst den Prozess.
const STUB_PORT = 7810
const STUB_BASE = `http://127.0.0.1:${STUB_PORT}/v1`
process.env.AGNES_API_KEY = 'battle-path-stub-only-key'
process.env.AGNES_BASE_URL = STUB_BASE
process.env.LMSTUDIO_BASE_URL = STUB_BASE
process.env.NVIDIA_BASE_URL = STUB_BASE
process.env.FACTORY_BASE_URL = STUB_BASE
process.env.STUB_DELAY_MS = '10'

const q = await import('../lib/intake/question-catalog.mjs')
const catalogStore = await import('../lib/intake/catalog-store.mjs')
const battle = await import('../lib/mission/battle.mjs')
const battleStore = await import('../lib/mission/battle-store.mjs')
const mission = await import('../lib/mission.mjs')
const intake = await import('../lib/intake.mjs')
const sessions = await import('../lib/session-repo.mjs')
const orch = await import('../lib/orchestrator.mjs')
const { config } = await import('../lib/store.mjs')
const { all, get, run } = await import('../lib/db.mjs')
const { statusFor } = await import('../lib/http.mjs')

let failed = 0
let passed = 0
async function check(name, fn) {
  try {
    await fn()
    passed += 1
    console.log(`PASS  ${name}`)
  } catch (error) {
    failed += 1
    console.error(`FAIL  ${name}\n${error.stack || error}`)
  }
}

function capability(i) {
  return {
    contextWindow: 64000 + i * 1000,
    maxInputTokens: 50000,
    maxOutputTokens: 8000,
    outputReservation: 8000,
    supportsThinking: i % 2 === 0,
    reasoningEfforts: ['low', 'medium'],
    embeddingDimensions: 1536,
    supportsRerank: false,
    maxBatchSize: 32,
    rpmLimit: 60,
    tpmLimit: 100000,
    inflightLimit: 8,
    tokenizer: 'cl100k',
    bytesPerToken: 4,
    source: 'catalog:manual',
    trust: 'declared',
    unknownFields: [],
  }
}

const models = Array.from({ length: 10 }, (_, i) => ({ id: `model-${i}`, capability: capability(i) }))
const chooseRoute = () => ({
  scope: 'planning',
  routes: models.map((model) => ({ providerId: 'fake-provider', model, score: 1 })),
})
const learnedVectorFor = ({ scope } = {}) => ({
  scope: scope || 'planning',
  vector: { quality: 0.5, reliability: 0.6, speed: 0.7, efficiency: 0.8, availability: 0.9, contractValidity: 0.4 },
  attempts: 3,
  valid: 2,
  failures: 1,
  score: 0.65,
})

let catalog = q.buildQuestionCatalog({
  task: 'Refactor die Intake-Pipeline und starte ein Team-Meeting.',
  mode: 'mission',
})
assert.equal(catalog.lane, 'mission')
for (const question of catalog.questions.filter((entry) => entry.required)) {
  catalog = q.answerQuestion(catalog, question.id, [question.options[0].id])
}
catalog = q.approveCatalog(catalog)
assert.equal(catalog.status, 'approved')

const { pins } = await battle.planBattlePins({ catalog, deps: { chooseRoute, learnedVectorFor } })
assert.equal(pins.length, battle.BATTLE_OF)
assert.equal(new Set(pins.map((pin) => pin.model)).size, battle.BATTLE_OF)

const questions = battle.battleQuestions(catalog)

// --- Rivalitaets-Bias erreicht die Battle-Teilnehmer -----------------------
await check('Battle-Input traegt den decayten Rivalitaets-Bias je Rolle und Frage', async () => {
  const crossPin = pins.find((pin) => pin.role === 'crosscheck')
  const thinkPin = pins.find((pin) => pin.role === 'thinker')
  assert.ok(crossPin && thinkPin)
  const at = new Date().toISOString()
  const oldAt = new Date(Date.now() - 30 * 86400000).toISOString()
  const actorId = 'gld_cross_actor'
  const rivalId = 'gld_cross_rival'
  const insertIdentity = (id, key, provider, model, role) => run(
    `INSERT INTO guild_identities(id, identity_key, provider, model, name, icon, role, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'flask', ?, ?, ?)`,
    id, key, provider, model, `Test ${role}`, role, at, at,
  )
  insertIdentity(actorId, `test::${crossPin.model}#1`, crossPin.provider, crossPin.model, 'crosscheck')
  insertIdentity(rivalId, `test::${thinkPin.model}#1`, thinkPin.provider, thinkPin.model, 'crosscheck')
  run(
    `INSERT INTO agent_rivalry(role, a_id, b_id, rounds, a_wins, b_wins, a_score, b_score, last_job_id, updated_at)
     VALUES ('crosscheck', ?, ?, 4, 2, 2, 0.7, 0.6, NULL, ?)
     ON CONFLICT(role) DO UPDATE SET a_id = excluded.a_id, b_id = excluded.b_id`,
    actorId, rivalId, at,
  )
  const [q1, q2] = questions
  assert.ok(q1 && q2)
  const relation = await import('../lib/relation.mjs')
  relation.setRivalryBias({
    role: 'crosscheck', questionKey: q1.key, actorId, rivalId,
    bias: 0.8, decay: 0.5, now: oldAt,
  })
  // Der Rivale schreibt ein Gewicht gegen den Actor. Der Actor darf es in
  // seiner eigenen Pruefung nicht sehen.
  relation.setRivalryBias({
    role: 'crosscheck', questionKey: q2.key, actorId: rivalId, rivalId: actorId,
    bias: 0.9, decay: 0.5, now: oldAt,
  })
  let selfVoteRejected = false
  try {
    relation.setRivalryBias({
      role: 'crosscheck', questionKey: q2.key, actorId, rivalId: actorId,
      bias: 0.9,
    })
  } catch (error) {
    selfVoteRejected = error.code === 'bad_request' && /Selbst-Vote/.test(error.message)
  }
  assert.equal(selfVoteRejected, true)
  const calls = []
  const chat = async ({ role, messages }) => {
    const phase = messages[0].content.includes('Du stimmst') ? 'vote' : 'answer'
    calls.push({ role, phase, messages })
    if (phase === 'vote') return { content: JSON.stringify({ vote: 'approve', reason: 'ok' }) }
    return {
      content: JSON.stringify({
        selections: questions.map((question) => ({ questionKey: question.key, optionId: question.options[0].id })),
        note: '',
        evidence: '',
        confidence: 1,
      }),
    }
  }
  const result = await battle.runBattle({
    catalog,
    pins,
    deps: { chat, config: { rpmLimit: 40 }, trace: async () => {} },
  })
  assert.equal(result.answerCalls, battle.BATTLE_OF)
  assert.equal(result.voteCalls, battle.BATTLE_OF)
  const answer = calls.find((call) => call.role === 'crosscheck' && call.phase === 'answer')
  const answerPayload = JSON.parse(answer.messages[1].content)
  const biased = answerPayload.questions.find((question) => question.key === q1.key)
  const selfReview = answerPayload.questions.find((question) => question.key === q2.key)
  assert.equal(biased?.rivalry?.bias, 0.4)
  assert.equal(biased?.rivalry?.decay, 0.5)
  assert.match(biased?.rivalry?.note || '', /0\.4/)
  assert.equal(selfReview?.rivalry, undefined)
  const fresh = calls.find((call) => call.role === 'thinker' && call.phase === 'answer')
  const freshPayload = JSON.parse(fresh.messages[1].content)
  assert.ok(freshPayload.questions.every((question) => question.rivalry === undefined))
  const vote = calls.find((call) => call.role === 'crosscheck' && call.phase === 'vote')
  const votePayload = JSON.parse(vote.messages[1].content)
  assert.ok(votePayload.rivalry.questions.some((entry) => entry.questionKey === q1.key && entry.bias === 0.4))
  assert.ok(!votePayload.rivalry.questions.some((entry) => entry.questionKey === q2.key))
  assert.ok(relation.selfVoteBlocked(actorId, actorId))

  // Ein Pin traegt nur Identitaet und Capability. Die Route muss trotzdem die
  // Provider-baseUrl, auth und headers erhalten; sonst stirbt der echte Call
  // an undefined/chat/completions. Der Fake-Chat prueft die Route, nicht das Netz.
  // Sieben Sitze, sieben eigene Modelle: die beiden Team-Lead-Sitze bekommen
  // lokale, synthetische IDs. `lmstudio` erlaubt sie; Agnes bleibt Flash-only.
  const realRoutes = [
    { provider: 'agnes', model: 'agnes-2.5-flash' },
    { provider: 'agnes', model: 'agnes-2.0-flash' },
    { provider: 'nvidia', model: 'nvidia/nemotron-3.5-super-vl-120b-a12b' },
    { provider: 'nvidia', model: 'nvidia/nemotron-3.5-lightning-30b-a3b' },
    { provider: 'openrouter', model: 'nvidia/nemotron-3.5-lightning:free' },
    { provider: 'lmstudio', model: 'battle-local-team-lead' },
    { provider: 'lmstudio', model: 'battle-local-department-manager' },
  ]
  const realPins = pins.map((pin, index) => {
    const next = { ...pin, provider: realRoutes[index].provider, model: realRoutes[index].model, fingerprint: '' }
    next.fingerprint = battle.fingerprintFor(next)
    return next
  })
  assert.equal(battle.validatePins(realPins).ok, true)
  const routeCalls = []
  const routeChat = async (args) => {
    routeCalls.push({ role: args.role, route: args.routes[0] })
    return chat(args)
  }
  const routed = await battle.runBattle({
    catalog,
    pins: realPins,
    deps: { chat: routeChat, config: { rpmLimit: 40 }, trace: async () => {} },
  })
  assert.equal(routed.answerCalls, battle.BATTLE_OF)
  assert.equal(routeCalls.length, battle.BATTLE_OF * 2)
  assert.ok(routeCalls.every(({ route }) => typeof route.model.baseUrl === 'string' && route.model.baseUrl.length > 0))
  assert.ok(routeCalls.every(({ route }) => ['bearer', 'x-api-key', 'none'].includes(route.model.auth)))
})

// Kapazitaet sichtbar (Audit): zwei parallele Battles am selben Modell
// halten dessen deklarierte In-flight-Grenze ein und warten sichtbar.
await check('Battle-Kapazitaet: Modellgrenze wird eingehalten und sichtbar', async () => {
  const limitedPins = pins.map((pin) => {
    const next = { ...pin, capabilities: { ...pin.capabilities, inflightLimit: 1 }, fingerprint: '' }
    next.fingerprint = battle.fingerprintFor(next)
    return next
  })
  assert.equal(battle.validatePins(limitedPins).ok, true)
  const stubChat = async ({ messages }) => {
    if (messages[0].content.includes('Du stimmst')) return { content: JSON.stringify({ vote: 'approve', reason: 'ok' }) }
    return {
      content: JSON.stringify({
        selections: questions.map((question) => ({ questionKey: question.key, optionId: question.options[0].id })),
        note: '',
        evidence: '',
        confidence: 1,
      }),
    }
  }
  const active = new Map()
  let maxConcurrent = 0
  let maxTotalInflight = 0
  const waits = []
  const slowChat = async (args) => {
    const model = args.routes[0].model.id
    const now = (active.get(model) || 0) + 1
    active.set(model, now)
    maxConcurrent = Math.max(maxConcurrent, now)
    maxTotalInflight = Math.max(maxTotalInflight, battle.battleInflightTotal())
    await new Promise((resolve) => setTimeout(resolve, 25))
    active.set(model, now - 1)
    return stubChat(args)
  }
  const deps = {
    chat: slowChat,
    config: { rpmLimit: 40 },
    trace: async (type) => { if (type === 'battle.capacity_wait') waits.push(type) },
  }
  const [firstRun, secondRun] = await Promise.all([
    battle.runBattle({ catalog, pins: limitedPins, deps }),
    battle.runBattle({ catalog, pins: limitedPins, deps }),
  ])
  assert.equal(firstRun.answerCalls, battle.BATTLE_OF)
  assert.equal(secondRun.answerCalls, battle.BATTLE_OF)
  assert.ok(maxConcurrent <= 1, `maxConcurrent=${maxConcurrent}`)
  assert.ok(waits.length >= 1, 'kein capacity_wait im Trace')
  assert.ok(maxTotalInflight >= 5, `battleInflightTotal=${maxTotalInflight}`)
})

function makeBattle(missionId) {
  const answers = battle.BATTLE_PANEL.map((panel, i) => ({
    role: panel.role,
    lens: panel.lens,
    selections: questions.map((question) => ({ questionKey: question.key, optionId: question.options[0].id })),
    note: '',
    evidence: [],
    confidence: 1,
    model: pins[i].model,
    provider: pins[i].provider,
    fingerprint: pins[i].fingerprint,
  }))
  const ballots = battle.BATTLE_PANEL.map((panel, i) => ({
    role: panel.role,
    lens: panel.lens,
    vote: 'approve',
    reason: 'ok',
    model: pins[i].model,
    provider: pins[i].provider,
    fingerprint: pins[i].fingerprint,
  }))
  return battle.buildBattle({ catalog, answers, ballots, pins, missionId })
}

const session = sessions.createSession({ name: 'Battle Path', project: 'factory' })
assert.ok(session.id)

let started
await check('startMission startet den Battle-Job und blockiert die Mission', async () => {
  started = await mission.startMission({
    goal: 'Refactor die Intake-Pipeline und starte ein Team-Meeting.',
    sessionId: session.id,
    catalog,
    battle: true,
    pins,
  })
  assert.equal(started.mission.state, 'blocked')
  assert.equal(started.mission.stage, 'team-meeting')
  assert.equal(started.job.jobKind, 'team_meeting')
  assert.equal(started.job.missionId, started.mission.id)
  assert.equal(started.mission.stages.find((entry) => entry.stage === 'team-meeting').state, 'running')
  assert.equal(started.mission.stages.find((entry) => entry.stage === 'plan').jobId, null)
  // F1/F7: der Job traegt einen JSON-String, die Rolle thinker und keinen Parent.
  assert.equal(started.job.role, 'thinker')
  assert.equal(started.job.parentId, null)
  assert.match(started.job.acceptance, /Abnahme:/)
  assert.match(started.mission.acceptance, /Abnahme:/)
  assert.equal(typeof started.job.context, 'string')
  assert.equal(JSON.parse(started.job.context).battle.catalog.id, catalog.id)
  // F2: fuenf gueltige Pins; ein doppeltes Modell wird abgewiesen.
  assert.equal(battle.validatePins(pins).ok, true)
  const duplicateModel = pins.map((pin, index) => (index === 1 ? { ...pin, model: pins[0].model } : pin))
  assert.equal(battle.validatePins(duplicateModel).ok, false)

  // Ein Job kann scheitern, bevor der Enqueue-Aufruf zurueckkommt. Der
  // failed-Marker aus markFailed darf danach nicht wieder auf running
  // ueberschrieben werden. Der Text ist der reale Stub-Repro-Fehler.
  const fastError = 'Battle ungueltig: answer:thinker — leere Antwort'
  const fast = await mission.startMission({
    goal: 'Schneller Battle-Fehler vor dem Enqueue-Rueckweg.',
    sessionId: session.id,
    catalog,
    battle: true,
    pins,
    deps: {
      enqueueTeamMeeting: async ({ missionId }) => {
        run(
          `INSERT INTO jobs(id, role, task, context, job_kind, state, status, exit, error, mission_id, revision, created_at, finished_at)
           VALUES ('job-fast-fail', 'thinker', 'team meeting', ?, 'team_meeting', 'failed', 'failed', 97, ?, ?, 1, ?, ?)`,
          JSON.stringify({ battle: { catalog, pins } }), fastError, missionId,
          new Date().toISOString(), new Date().toISOString(),
        )
        run(
          "UPDATE mission_stages SET state = 'failed', job_id = 'job-fast-fail', error = ?, updated_at = ? WHERE mission_id = ? AND stage = 'team-meeting'",
          fastError, new Date().toISOString(), missionId,
        )
        return { id: 'job-fast-fail', missionId, jobKind: 'team_meeting' }
      },
    },
  })
  assert.equal(fast.mission.stages.find((entry) => entry.stage === 'team-meeting').state, 'failed')
  assert.equal(fast.mission.stages.find((entry) => entry.stage === 'team-meeting').error, fastError)

  // Derselbe Fehler auf dem Retry-Pfad: der Wiederanlauf darf den failed-Marker
  // nicht durch ein unbedingtes running ersetzen.
  const retry = await mission.retryTeamMeeting(fast.mission.id, {
    deps: {
      enqueueTeamMeeting: async ({ missionId }) => {
        run(
          "UPDATE mission_stages SET state = 'failed', job_id = 'job-fast-fail', error = ?, updated_at = ? WHERE mission_id = ? AND stage = 'team-meeting'",
          fastError, new Date().toISOString(), missionId,
        )
        return { id: 'job-fast-fail', missionId, jobKind: 'team_meeting' }
      },
    },
  })
  assert.equal(retry.mission.stages.find((entry) => entry.stage === 'team-meeting').state, 'failed')
  assert.equal(retry.mission.stages.find((entry) => entry.stage === 'team-meeting').error, fastError)
})

await check('runTeamMeetingJob stimmt ab und startet den Plan-Job ohne Nutzer', async () => {
  const result = await orch.runTeamMeetingJob(started.job, {
    runBattle: async ({ missionId }) => ({ battle: makeBattle(missionId), answerCalls: 5, voteCalls: 5 }),
  })
  assert.equal(result.state, 'complete')
  const stored = battleStore.getBattle(JSON.parse(result.result).battleId)
  // Die Freigabe kommt aus der Abstimmung, nicht aus einem Klick.
  assert.equal(stored.status, 'approved')
  assert.equal(stored.approval.by, 'battle')
  assert.equal(stored.missionId, started.mission.id)
  assert.equal(stored.pins.length, battle.BATTLE_OF)
  const next = mission.getMission(started.mission.id)
  assert.equal(next.state, 'running')
  assert.equal(next.stage, 'plan')
  assert.equal(next.stages.find((entry) => entry.stage === 'team-meeting').state, 'complete')
  assert.ok(next.stages.find((entry) => entry.stage === 'plan').jobId)
})

await check('approveBattleForMission startet genau den Plan-Job', async () => {
  const stored = battleStore.battleForMission(started.mission.id)
  assert.ok(stored)
  const approved = await mission.approveBattleForMission(stored.id, { by: 'user', note: 'freigegeben' })
  assert.equal(approved.battle.status, 'approved')
  assert.ok(approved.job?.id)
  // Die Antwort traegt den Stand nach dem Stage-Update, nicht den Snapshot
  // von vor `enqueueStage` (`awaiting_approval`).
  assert.equal(approved.mission.stages.find((entry) => entry.stage === 'team-meeting').state, 'complete')
  const after = mission.getMission(started.mission.id)
  assert.equal(after.state, 'running')
  assert.equal(after.stage, 'plan')
  assert.equal(after.stages.find((entry) => entry.stage === 'team-meeting').state, 'complete')
  assert.equal(after.stages.find((entry) => entry.stage === 'plan').jobId, approved.job.id)
})

await check('runIntake liefert einen Katalogentwurf statt einer Mission', async () => {
  const run = await intake.runIntake({
    task: 'Refactor die Dokumentation und starte ein Team-Meeting.',
    mode: 'mission',
  })
  assert.equal(run.lane, 'mission')
  assert.equal(run.requiresApproval, true)
  assert.ok(run.catalogId)
  assert.equal(run.catalog.status, 'draft')
  const stored = catalogStore.loadCatalog(run.catalogId)
  assert.equal(stored.catalog.status, 'draft')
  assert.equal(stored.missionId, null)
})

await check('Katalog-Persistenz: Antworten, Freigabe, einmaliger Start', async () => {
  const run = await intake.runIntake({
    task: 'Refactor die Dokumentation und starte ein Team-Meeting.',
    mode: 'mission',
  })
  const stored = catalogStore.loadCatalog(run.catalogId)
  for (const question of stored.catalog.questions.filter((entry) => entry.required)) {
    catalogStore.answerCatalogQuestion(run.catalogId, question.id, [question.options[0].id])
  }
  const approved = catalogStore.approveCatalogById(run.catalogId, { by: 'user' })
  assert.equal(approved.catalog.status, 'approved')
  const fromCatalog = await mission.startMissionFromCatalog(run.catalogId, {
    deps: { planBattlePins: async () => ({ pins }) },
  })
  assert.equal(fromCatalog.mission.stage, 'team-meeting')
  assert.equal(catalogStore.loadCatalog(run.catalogId).missionId, fromCatalog.mission.id)
  const again = await mission.startMissionFromCatalog(run.catalogId)
  assert.equal(again.existing, true)
  assert.equal(again.mission.id, fromCatalog.mission.id)
})

await check('Nur ein erschoepftes Battle blockt den Plan-Job', async () => {
  const run = await intake.runIntake({
    task: 'Refactor die Tests und starte ein Team-Meeting.',
    mode: 'mission',
  })
  const stored = catalogStore.loadCatalog(run.catalogId)
  for (const question of stored.catalog.questions.filter((entry) => entry.required)) {
    catalogStore.answerCatalogQuestion(run.catalogId, question.id, [question.options[0].id])
  }
  catalogStore.approveCatalogById(run.catalogId)
  const vetoStart = await mission.startMissionFromCatalog(run.catalogId, {
    deps: { planBattlePins: async () => ({ pins }) },
  })
  const result = await orch.runTeamMeetingJob(vetoStart.job, {
    // Zwei gueltige Team-Lead-Vetos in jeder Runde, auch mit letzter Besetzung:
    // mehr geht nicht. Das ist der einzige verbliebene Block.
    runBattleFloor: async ({ missionId }) => {
      const battle = makeBattle(missionId)
      return {
        battle: {
          ...battle,
          status: 'awaiting_approval',
          approval: null,
          floor: { version: 1, rounds: 7, outcome: 'exhausted', vetoCount: 2, escalations: 5, directives: [] },
        },
        rounds: 7,
        outcome: 'exhausted',
        vetoCount: 2,
        escalations: 5,
        directives: [],
        summary: '7 Runde(n), Ausgang exhausted, 2 gueltige(s) Veto(s), 5 Eskalation(en)',
      }
    },
  })
  const battleId = JSON.parse(result.result).battleId
  const storedBattle = battleStore.getBattle(battleId)
  assert.equal(storedBattle.status, 'awaiting_approval')
  assert.equal(storedBattle.floor.outcome, 'exhausted')
  const blocked = mission.getMission(vetoStart.mission.id)
  assert.equal(blocked.state, 'blocked')
  assert.equal(blocked.stages.find((entry) => entry.stage === 'plan').jobId, null)
  assert.equal(blocked.stages.find((entry) => entry.stage === 'team-meeting').state, 'awaiting_approval')
  const reopened = await mission.reopenBattleForMission(battleId)
  assert.equal(reopened.battle.status, 'awaiting_approval')
})

await check('Veto nach freigegebenem Plan ist zu spaet', async () => {
  const stored = battleStore.battleForMission(started.mission.id)
  await assert.rejects(
    () => mission.vetoBattleForMission(stored.id, { note: 'zu spaet' }),
    /zu spaet/,
  )
})

await check('Kataloge aus zwei Sessions kollidieren nicht', async () => {
  const a = sessions.createSession({ name: 'Katalog A', project: 'factory' })
  const b = sessions.createSession({ name: 'Katalog B', project: 'factory' })
  const shared = q.buildQuestionCatalog({ task: 'Refactor die Katalog-Isolation.', mode: 'mission' })
  const storedA = catalogStore.saveCatalogDraft({ catalog: shared, sessionId: a.id, goal: 'A' })
  const storedB = catalogStore.saveCatalogDraft({ catalog: shared, sessionId: b.id, goal: 'B' })
  assert.notEqual(storedA.id, storedB.id)
  assert.equal(storedA.sessionId, a.id)
  assert.equal(storedB.sessionId, b.id)
  assert.equal(catalogStore.loadCatalog(storedA.id).sessionId, a.id)
  assert.equal(catalogStore.loadCatalog(storedB.id).sessionId, b.id)
})

await check('Ein Claim ohne Mission wird mit derselben ID fortgesetzt', async () => {
  const goal = 'Refactor den abgebrochenen Katalogstart und starte ein Team-Meeting.'
  const draft = q.buildQuestionCatalog({ task: goal, mode: 'mission' })
  const saved = catalogStore.saveCatalogDraft({ catalog: draft, sessionId: session.id, goal })
  const stored = catalogStore.loadCatalog(saved.id)
  for (const question of stored.catalog.questions.filter((entry) => entry.required)) {
    catalogStore.answerCatalogQuestion(saved.id, question.id, [question.options[0].id])
  }
  catalogStore.approveCatalogById(saved.id)
  run("UPDATE question_catalogs SET mission_id = 'mission-ghost' WHERE id = ?", saved.id)
  const resumed = await mission.startMissionFromCatalog(saved.id, {
    deps: { planBattlePins: async () => ({ pins }) },
  })
  assert.equal(resumed.mission.id, 'mission-ghost')
  assert.equal(catalogStore.loadCatalog(saved.id).missionId, 'mission-ghost')
})

await check('Zwei gleichzeitige Katalogstarts legen eine Mission an', async () => {
  const goal = 'Refactor den Katalogstart-Race und starte ein Team-Meeting.'
  let draft = q.buildQuestionCatalog({ task: goal, mode: 'mission' })
  const saved = catalogStore.saveCatalogDraft({ catalog: draft, sessionId: session.id, goal })
  const stored = catalogStore.loadCatalog(saved.id)
  for (const question of stored.catalog.questions.filter((entry) => entry.required)) {
    catalogStore.answerCatalogQuestion(saved.id, question.id, [question.options[0].id])
  }
  catalogStore.approveCatalogById(saved.id)
  const results = await Promise.allSettled([
    mission.startMissionFromCatalog(saved.id, { deps: { planBattlePins: async () => ({ pins }) } }),
    mission.startMissionFromCatalog(saved.id, { deps: { planBattlePins: async () => ({ pins }) } }),
  ])
  assert.ok(results.some((entry) => entry.status === 'fulfilled'))
  assert.equal(get('SELECT COUNT(*) AS n FROM missions WHERE goal = ?', goal).n, 1)
  assert.equal(get('SELECT COUNT(*) AS n FROM jobs WHERE mission_id = (SELECT id FROM missions WHERE goal = ?)', goal).n, 1)
})

await check('Ungueltiger Team-Meeting-Kontext markiert die Stufe als failed', async () => {
  const badStart = await mission.startMission({
    goal: 'Refactor den ungueltigen Team-Meeting-Kontext.',
    sessionId: session.id,
    catalog,
    battle: true,
    pins,
  })
  const result = await orch.runTeamMeetingJob({ ...badStart.job, context: '{}' }, {
    runBattle: async () => { throw new Error('darf nicht laufen') },
  })
  assert.equal(result.state, 'failed')
  const stage = mission.getMission(badStart.mission.id).stages.find((entry) => entry.stage === 'team-meeting')
  assert.equal(stage.state, 'failed')
  assert.equal(battleStore.battleForMission(badStart.mission.id), null)
  const retry = await mission.retryTeamMeeting(badStart.mission.id)
  assert.equal(retry.job.jobKind, 'team_meeting')
  const retryRun = await orch.runTeamMeetingJob(retry.job, {
    runBattle: async ({ missionId }) => ({ battle: makeBattle(missionId), answerCalls: 5, voteCalls: 5 }),
  })
  assert.equal(retryRun.state, 'complete')
  const retried = mission.getMission(badStart.mission.id)
  assert.equal(retried.stages.find((entry) => entry.stage === 'team-meeting').state, 'complete')
  assert.equal(retried.state, 'running')
  assert.ok(battleStore.battleForMission(badStart.mission.id))
})

await check('Erwartete Katalog- und Battle-Fehler sind 4xx, nicht 500', async () => {
  assert.equal(statusFor({ code: 'catalog_unanswered' }), 400)
  assert.equal(statusFor({ code: 'catalog_invalid' }), 400)
  assert.equal(statusFor({ code: 'catalog_not_approved' }), 409)
  assert.equal(statusFor({ code: 'battle_invalid' }), 400)
  assert.equal(statusFor({ code: 'battle_not_cleared' }), 409)
  assert.equal(statusFor({ code: 'battle_vetoed' }), 409)
  assert.equal(statusFor({ code: 'battle_rejected' }), 409)
})

await check('Zwei gleichzeitige Freigaben erzeugen einen Plan-Job', async () => {
  const raceStart = await mission.startMission({
    goal: 'Refactor die Freigabe-Race und starte ein Team-Meeting.',
    sessionId: session.id,
    catalog,
    battle: true,
    pins,
  })
  const runResult = await orch.runTeamMeetingJob(raceStart.job, {
    runBattle: async ({ missionId }) => ({ battle: makeBattle(missionId), answerCalls: 5, voteCalls: 5 }),
  })
  const battleId = JSON.parse(runResult.result).battleId
  const [a, b] = await Promise.all([
    mission.approveBattleForMission(battleId, { by: 'user' }),
    mission.approveBattleForMission(battleId, { by: 'user' }),
  ])
  assert.equal(a.job?.id, b.job?.id)
  assert.equal(get("SELECT COUNT(*) AS n FROM jobs WHERE mission_id = ? AND role = 'orchestrator'", raceStart.mission.id).n, 1)
})

await check('Echter 5-Rollen-Battle: Stub 7810, Job-Exit 0, Trace ohne Fehler', async () => {
  let stub = null
  let stubLog = ''
  let stubErr = ''
  try {
    stub = spawn(process.execPath, [path.join('factory', 'test', 'stub.mjs')], {
      cwd: process.cwd(),
      env: { ...process.env, STUB_PORT: String(STUB_PORT), STUB_DELAY_MS: '10' },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    stub.stderr.on('data', (chunk) => { stubErr += String(chunk) })
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Stub 7810 startet nicht: ${stubErr}`)), 10000)
      const onExit = (code, signal) => {
        clearTimeout(timer)
        reject(new Error(`Stub 7810 endet vor dem Test: ${code}/${signal} ${stubErr}`))
      }
      stub.once('exit', onExit)
      stub.stdout.on('data', (chunk) => {
        stubLog += String(chunk)
        if (stubLog.includes('stub:')) {
          clearTimeout(timer)
          stub.off('exit', onExit)
          resolve()
        }
      })
    })

    const stubModels = Array.from({ length: battle.BATTLE_OF }, (_, index) => ({
      id: `battle-stub-model-${index}`,
      capability: {
        declared: true,
        trust: 'local-policy',
        source: 'catalog:manual',
        contextWindow: 64000,
        maxInputTokens: 50000,
        maxOutputTokens: 8000,
        outputReservation: 8000,
      },
    }))
    // Der Stub-Pfad braucht synthetische IDs; `lmstudio` erlaubt sie (lokaler
    // Provider). Agnes bleibt Flash-only und ist hier kein Test-Fixture.
    const chooseStubRoute = () => ({
      scope: 'battle',
      routes: stubModels.map((model) => ({ providerId: 'lmstudio', model, score: 1 })),
    })
    const { pins: stubPins } = await battle.planBattlePins({
      catalog,
      deps: { chooseRoute: chooseStubRoute, learnedVectorFor },
    })
    assert.equal(new Set(stubPins.map((pin) => pin.model)).size, battle.BATTLE_OF)
    assert.equal(new Set(stubPins.map((pin) => pin.fingerprint)).size, battle.BATTLE_OF)
    assert.equal(battle.validatePins(stubPins).ok, true)

    const started = await mission.startMission({
      goal: 'Echter 5-Rollen-Battle gegen den lokalen Stub.',
      sessionId: session.id,
      catalog,
      battle: true,
      pins: stubPins,
    })
    // Die Route wird nicht nachgebaut: die echte chat()-Funktion bekommt die
    // Route und ruft den Stub. Der Wrapper merkt sie sich nur fuer die Probe.
    const realChat = (await import('../lib/llm.mjs')).chat
    const capturedRoutes = []
    const captureChat = async (args) => {
      capturedRoutes.push(...(args.routes || []))
      return realChat(args)
    }
    await orch.runTeamMeetingJob(started.job, { chat: captureChat })
    assert.equal(capturedRoutes.length, battle.BATTLE_OF * 2)
    assert.ok(capturedRoutes.every((route) => typeof route.model.baseUrl === 'string' && route.model.baseUrl.length > 0))
    assert.ok(capturedRoutes.every((route) => route.model.baseUrl === STUB_BASE))
    assert.ok(capturedRoutes.every((route) => ['bearer', 'x-api-key', 'none'].includes(route.model.auth)))

    const job = get('SELECT state, exit, error FROM jobs WHERE id = ?', started.job.id)
    assert.equal(job.state, 'complete')
    assert.equal(job.exit, 0)
    assert.equal(job.error, null)
    const stage = mission.getMission(started.mission.id).stages.find((entry) => entry.stage === 'team-meeting')
    assert.equal(stage.state, 'complete')
    const stored = battleStore.battleForMission(started.mission.id)
    assert.ok(stored)
    assert.equal(stored.answers.length, battle.BATTLE_OF)
    assert.equal(stored.vote.ballots.length, battle.BATTLE_OF)
    assert.equal(stored.protocol.of, battle.BATTLE_OF)
    assert.ok(stored.protocol.questions.length > 0 && stored.protocol.questions.every((question) => question.of === battle.BATTLE_OF))
    assert.equal(stored.vote.of, battle.BATTLE_OF)
    // Der echte 5-Rollen-Lauf stimmt selbst ab und gibt sich selbst frei.
    assert.equal(stored.status, 'approved')
    assert.equal(stored.approval.by, 'battle')
    assert.equal(battle.validateBattle(stored).ok, true)

    // Die Freigabe ist die einzige Tuer zum Plan-Job. Der echte Stub-Lauf
    // geht durch `approveBattleForMission` -> `releaseBattleJobs`.
    const released = await mission.approveBattleForMission(stored.id, { by: 'user', note: 'Stub-Freigabe' })
    assert.equal(released.battle.status, 'approved')
    assert.ok(released.job?.id)
    const afterRelease = mission.getMission(started.mission.id)
    assert.equal(afterRelease.state, 'running')
    assert.equal(afterRelease.stage, 'plan')
    assert.equal(afterRelease.stages.find((entry) => entry.stage === 'team-meeting').state, 'complete')
    assert.equal(afterRelease.stages.find((entry) => entry.stage === 'plan').jobId, released.job.id)

    // Die Trace-Reihenfolge des echten Jobs. Ein battle.job.error oder
    // llm.fehler in diesem Filter ist ein Fehlschlag, kein Detail.
    const trace = all("SELECT seq, type, data FROM events WHERE type IN ('battle.job.start','battle.complete','job.end','battle.job.error','llm.fehler','contract.resolve_error') ORDER BY seq")
      .filter((event) => String(event.data).includes(started.job.id) || String(event.data).includes(started.mission.id))
    assert.deepEqual(trace.map((event) => event.type), ['battle.job.start', 'battle.complete', 'job.end'])

    // Warten, bis die Stub-Zeilen aus dem Pipe vollstaendig da sind.
    await new Promise((resolve) => setTimeout(resolve, 100))
    const stubLines = stubLog.split(/\r?\n/).filter((line) => line.startsWith('stub-battle'))
    assert.equal(stubLines.filter((line) => line.startsWith('stub-battle answer')).length, battle.BATTLE_OF)
    assert.equal(stubLines.filter((line) => line.startsWith('stub-battle vote')).length, battle.BATTLE_OF)
    for (const role of battle.BATTLE_PANEL.map((panel) => panel.role)) {
      const answer = stubLines.find((line) => line.startsWith(`stub-battle answer role=${role} `))
      const vote = stubLines.find((line) => line.startsWith(`stub-battle vote role=${role} `))
      assert.ok(answer, `Antwort fehlt fuer ${role}: ${stubLog}`)
      assert.ok(vote, `Stimme fehlt fuer ${role}: ${stubLog}`)
      assert.match(answer, /mode=STUB-MODE=/)
      assert.match(answer, /status=200/)
      assert.match(answer, /body=\{"selections":\[/)
      assert.match(vote, /mode=STUB-MODE=/)
      assert.match(vote, /status=200/)
      assert.match(vote, /body=\{"vote":"approve"/)
    }
  } finally {
    if (stub && stub.exitCode === null) {
      stub.kill('SIGTERM')
      await new Promise((resolve) => stub.once('exit', resolve))
    }
  }
})

await check('runJob führt team_meeting über executeTeamMeetingJob aus (Pump)', async () => {
  run("UPDATE jobs SET state = 'cancelled' WHERE state IN ('queued', 'running')")
  let executed = 0
  let executedKind = null
  let executedBattleId = null
  battleStore.configureBattleExecutor(async (job) => {
    executed += 1
    executedKind = job.jobKind
    const result = await battleStore.executeTeamMeetingJob(job, {
      runBattle: async ({ missionId }) => ({ battle: makeBattle(missionId), answerCalls: 5, voteCalls: 5 }),
    })
    executedBattleId = result.battle.id
    return result
  })
  config.workers = 1
  await orch.init()
  const pumpStart = await mission.startMission({
    goal: 'Refactor die Pump-Verifikation und starte ein Team-Meeting.',
    sessionId: session.id,
    catalog,
    battle: true,
    pins,
  })
  assert.equal(pumpStart.job.jobKind, 'team_meeting')
  let row = null
  for (let i = 0; i < 200; i += 1) {
    row = get('SELECT state, result FROM jobs WHERE id = ?', pumpStart.job.id)
    if (row && ['complete', 'failed'].includes(row.state)) break
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  assert.equal(row?.state, 'complete')
  // Der echte Worker-Pfad: runJob -> runTeamMeetingJob -> executeTeamMeetingJob.
  assert.equal(executed, 1)
  assert.equal(executedKind, 'team_meeting')
  const stored = battleStore.battleForMission(pumpStart.mission.id)
  assert.ok(stored)
  assert.equal(executedBattleId, stored.id)
  assert.equal(stored.missionId, pumpStart.mission.id)
  assert.equal(mission.getMission(pumpStart.mission.id).stages.find((entry) => entry.stage === 'team-meeting').state, 'complete')
  // Der Pump bleibt fuer den Fehlerfall unten offen; dort wird dieselbe
  // Instanz benutzt und erst am Ende geschlossen.
})

await check('Pump: Fehler im Team-Meeting-Handler laesst die Stage nicht running', async () => {
  // Die 13:05-Variante: der Job scheitert, ohne dass der Battle-Executor
  // markFailed erreicht. Der Job-Handler muss die Stage trotzdem auf failed
  // setzen. Der Fehler wird ueber die vorhandene Testnaht ausgeloest; der
  // Worker, der Queue-Weg und der DB-Zustand sind echt.
  battleStore.configureBattleExecutor(async () => {
    throw new Error('Battle-Ausfuehrung abgebrochen')
  })
  try {
    run("UPDATE jobs SET state = 'cancelled' WHERE state IN ('queued', 'running')")
    config.workers = 1
    const failedStart = await mission.startMission({
      goal: 'Refactor den Zombie-Pfad und starte ein Team-Meeting.',
      sessionId: session.id,
      catalog,
      battle: true,
      pins,
    })
    let row = null
    for (let i = 0; i < 200; i += 1) {
      row = get('SELECT state, exit, error FROM jobs WHERE id = ?', failedStart.job.id)
      if (row && ['complete', 'failed'].includes(row.state)) break
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
    assert.equal(row?.state, 'failed')
    assert.equal(row?.exit, 97)
    const failedMission = mission.getMission(failedStart.mission.id)
    assert.equal(failedMission.state, 'blocked')
    assert.equal(failedMission.stage, 'team-meeting')
    const stage = failedMission.stages.find((entry) => entry.stage === 'team-meeting')
    assert.equal(stage.state, 'failed')
    assert.match(String(stage.error), /Battle-Ausfuehrung abgebrochen/)
    assert.equal(battleStore.battleForMission(failedStart.mission.id), null)
    const trace = all("SELECT seq, type, data FROM events WHERE type IN ('battle.job.start','battle.job.error','battle.stage_error','job.end') ORDER BY seq")
      .filter((event) => String(event.data).includes(failedStart.job.id))
    assert.deepEqual(trace.map((event) => event.type), ['battle.job.start', 'battle.job.error', 'job.end'])
  } finally {
    battleStore.configureBattleExecutor(null)
    await orch.shutdown()
  }
})

console.log(failed ? `Battle-Pfad: ${failed} Pruefung(en) fehlgeschlagen.` : `Battle-Pfad: ${passed}/${passed} Pruefungen bestanden.`)
// Testaufbau: Fehler absichtlich ignoriert
try { rmSync(dir, { recursive: true, force: true }) } catch {}
if (failed) process.exit(1)
