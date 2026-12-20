// Pflichtfaelle fuer die Evolution-Routine: zwei getrennte Phasen, getrennte
// Prompt-/Skill-Bausteine, gelernte Skills in der einen Engine, Modellwahl und
// ehrliche Fehlerpfade. Ohne evolution bleibt die Runtime unveraendert.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, includes, throws } from '../helpers/harness.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { createRuntime } from '../../factory/runtime/service.mjs'
import { collectDossier, detectAnomalies } from '../../factory/evolution/evidence.mjs'
import { TEST_PROVIDER, contract, scriptedLlm, testKeys } from './fake.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const rolesDir = path.join(ROOT, 'factory/roles')
const libraryDir = path.join(ROOT, 'factory/skill')
const EVO_PROVIDER = { ...TEST_PROVIDER, id: 'evoprov', name: 'Evo', free: true, models: [{ id: 'test-model' }, { id: 'test-model-2' }] }

export const required = [
  'runtime.evolution.after_turn_queues_run',
  'runtime.evolution.tick_runs_two_phases_separate_context',
  'runtime.evolution.blocks_stored_separately_and_events',
  'runtime.evolution.learned_skill_selected_next_turn',
  'runtime.evolution.phase2_allows_empty_lists',
  'runtime.evolution.phase1_invalid_marks_failed',
  'runtime.evolution.model_selection_persists_and_validates',
  'runtime.evolution.disabled_keeps_behavior',
  'runtime.evolution.dossier_and_anomalies_real',
  'runtime.evolution.fifo_order_and_chat_turn',
  'runtime.evolution.phase2_invalid_draft_writes_nothing',
  'runtime.evolution.dossier_includes_prompt_content',
]

const projectReply = () => ({ content: JSON.stringify(contract({ tests: [], changeReasons: {} })) })
const phase1Reply = () => ({
  content: JSON.stringify({
    summary: 'Ein Lauf ohne Fehler.',
    patterns: ['editor arbeitet'],
    anomalies: [],
    priorities: ['Skills erweitern'],
    task: 'Erweitere Skill-Bausteine fuer editor.',
  }),
})
const phase2Reply = () => ({
  content: JSON.stringify({
    promptBlocks: [{
      role: 'editor', part: 'guidance', title: 'Kurze Belege',
      body: 'Nenne jeden Beleg mit Pfad und Zeile.', weight: 2, rationale: 'Fehlende Belege',
    }],
    skillBlocks: [{
      skillId: 'learned-evidence-check', title: 'Belegpruefung',
      body: 'Pruefe jeden Beleg gegen die Datei.', roles: ['editor'], stages: ['implement'],
      weight: 2, rationale: 'Wiederkehrende Belegluecken',
    }],
    intents: [{
      id: 'intent-editor-evidence', title: 'Belege fuer Editor', role: 'editor',
      stage: 'implement', skillId: '', part: 'guidance', weight: 2, rationale: 'Editor braucht Belege',
    }],
  }),
})

function makeRuntime({ replies = [], evolution = true, providers = [EVO_PROVIDER], env = {}, getValues = testKeys(), provider = 'evoprov' } = {}) {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-evolution-'))
  const dir = path.join(baseDir, 'workspace')
  const targetDir = path.join(baseDir, 'target')
  fs.mkdirSync(dir, { recursive: true })
  fs.mkdirSync(targetDir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'app.txt'), 'alt\n')
  fs.writeFileSync(path.join(targetDir, 'app.txt'), 'alt\n')
  const store = createStore({ file: ':memory:' })
  const eventLog = createEventLog({ now: () => 9000 })
  const workspace = createWorkspace({ root: dir })
  const skillEngine = createSkillEngine({ libraryDir, rolesDir })
  const llm = scriptedLlm(replies)
  let clock = 10000
  const runtime = createRuntime({
    store, eventLog, workspace, applyDir: targetDir,
    config: { maxSteps: 5, budgets: { requestTimeoutMs: 1000 } },
    skillEngine, llm, providers, env, getValues, provider, rolesDir, root: baseDir,
    now: () => (clock += 1), evolution,
  })
  return {
    baseDir, dir, targetDir, store, eventLog, workspace, skillEngine, llm, runtime,
    cleanup: () => { store.close(); fs.rmSync(baseDir, { recursive: true, force: true }) },
  }
}

test('runtime.evolution.after_turn_queues_run', async () => {
  // P1-13 entschieden: runNext drainiert die Routine selbst. Der eingereihte
  // Lauf startet direkt nach dem Projektlauf und scheitert hier ehrlich an
  // den restlichen Skript-Antworten, statt in der Queue zu warten.
  const h = makeRuntime({ replies: [projectReply()] })
  try {
    const job = h.runtime.submitJob({ role: 'editor', goal: 'Erster Projektlauf.' })
    await h.runtime.runNext()
    eq(h.llm.calls.length, 2, 'runNext fhrt Projektjob und Routine-Lauf aus')
    const runs = h.store.listRoutineRuns()
    eq(runs.length, 1)
    ok(runs[0].status === 'failed' || runs[0].status === 'completed', `Routine startet sofort, Status: ${runs[0].status}`)
    eq(runs[0].triggerJobId, job.id)
    const queued = h.eventLog.list().filter((event) => event.type === 'evolution.routine.queued')
    eq(queued.length, 1)
    eq(queued[0].payload.runId, runs[0].id)
    eq(queued[0].payload.triggerJobId, job.id)
  } finally { h.cleanup() }
})

test('runtime.evolution.tick_runs_two_phases_separate_context', async () => {
  const h = makeRuntime({ replies: [projectReply(), phase1Reply(), phase2Reply()] })
  try {
    const job = h.runtime.submitJob({ role: 'editor', goal: 'Pruefe die stille Kammer.' })
    await h.runtime.tick()
    eq(h.llm.calls.length, 3)
    const phase1Text = JSON.stringify(h.llm.calls[1].messages)
    const phase2Text = JSON.stringify(h.llm.calls[2].messages)
    includes(phase1Text, 'Pruefe die stille Kammer.')
    notOk(phase2Text.includes('Pruefe die stille Kammer.'), 'Phase 2 darf das Phase-1-Dossier nicht sehen')
    const phase2User = JSON.parse(h.llm.calls[2].messages[1].content)
    eq(phase2User.mode, 'phase2')
    eq(phase2User.task, 'Erweitere Skill-Bausteine fuer editor.')
    eq(h.llm.calls[2].messages.length, 2)
    const run = h.store.listRoutineRuns()[0]
    eq(run.status, 'complete')
    eq(run.triggerJobId, job.id)
    eq(run.providerId, 'evoprov')
    eq(run.model, 'test-model')
    eq(run.phase1.summary, 'Ein Lauf ohne Fehler.')
    eq(run.task, 'Erweitere Skill-Bausteine fuer editor.')
    eq(run.phase2.promptBlocks.length, 1)
    eq(run.phase2.skillBlocks.length, 1)
  } finally { h.cleanup() }
})

test('runtime.evolution.blocks_stored_separately_and_events', async () => {
  const h = makeRuntime({ replies: [projectReply(), phase1Reply(), phase2Reply()] })
  try {
    h.runtime.submitJob({ role: 'editor', goal: 'Lauf fuer Bausteine.' })
    await h.runtime.tick()
    const promptBlocks = h.store.listPromptBlocks()
    eq(promptBlocks.length, 1)
    eq(promptBlocks[0].role, 'editor')
    eq(promptBlocks[0].part, 'guidance')
    eq(promptBlocks[0].source, 'routine')
    eq(promptBlocks[0].evidence, 'Fehlende Belege')
    const skillBlocks = h.store.listSkillBlocks()
    eq(skillBlocks.length, 1)
    eq(skillBlocks[0].skillId, 'learned-evidence-check')
    eq(skillBlocks[0].roles, ['editor'])
    eq(skillBlocks[0].stages, ['implement'])
    const intents = h.store.listIntents()
    eq(intents.length, 1)
    eq(intents[0].id, 'intent-editor-evidence')
    eq(intents[0].sourceRunId, h.store.listRoutineRuns()[0].id)
    const notes = h.store.listRoutineNotes()
    eq(notes.length, 1)
    eq(notes[0].kind, 'phase2')
    includes(notes[0].content, 'learned-evidence-check')
    const events = h.eventLog.list()
    const types = events.map((event) => event.type)
    for (const type of ['evolution.routine.queued', 'evolution.routine.completed', 'evolution.block.generated', 'evolution.intent.updated']) {
      ok(types.includes(type), `${type} fehlt`)
    }
    eq(events.filter((event) => event.type === 'evolution.block.generated').map((event) => event.payload.kind).sort(), ['prompt', 'skill'])
    notOk(JSON.stringify(events).includes('test-key'), 'keine Key-Werte in Events')
  } finally { h.cleanup() }
})

test('runtime.evolution.learned_skill_selected_next_turn', async () => {
  const h = makeRuntime({ replies: [projectReply(), phase1Reply(), phase2Reply(), projectReply()] })
  try {
    h.runtime.submitJob({ role: 'editor', goal: 'Erster Lauf.' })
    await h.runtime.tick()
    const second = h.runtime.submitJob({ role: 'editor', goal: 'Zweiter Lauf mit gelerntem Skill.' })
    await h.runtime.runNext()
    eq(h.llm.calls.length, 5, 'runNext drainiert die Routine nach dem Projektlauf')
    const system = h.llm.calls[3].messages[0].content
    includes(system, 'learned-evidence-check')
    includes(system, 'Nenne jeden Beleg mit Pfad und Zeile.')
    const stored = h.store.getJob(second.id)
    ok(stored.result.promptPlan, 'promptPlan fehlt im Ergebnis')
    eq(stored.result.promptPlan.blockIds.length, 1)
    eq(stored.result.promptPlan.intentIds, ['intent-editor-evidence'])
    includes(stored.result.promptPlan.baseParts, 'identity')
    const activated = h.eventLog.list().filter((event) => event.type === 'skill.activated').map((event) => event.payload.skillId)
    includes(activated, 'learned-evidence-check')
  } finally { h.cleanup() }
})

test('runtime.evolution.phase2_allows_empty_lists', async () => {
  // Entscheidung D15: leere Listen sind erlaubt, wenn es nichts zu lernen gibt;
  // der Lauf erfindet keine Fuellbausteine und endet sauber als complete.
  const emptyPhase2 = {
    content: JSON.stringify({
      promptBlocks: [{ role: 'editor', part: 'guidance', title: 'Titel', body: 'Text', weight: 1 }],
      skillBlocks: [],
      intents: [],
    }),
  }
  const h = makeRuntime({ replies: [projectReply(), phase1Reply(), emptyPhase2] })
  try {
    h.runtime.submitJob({ role: 'editor', goal: 'Lauf ohne Skill-Block.' })
    await h.runtime.tick()
    const runs = h.store.listRoutineRuns()
    eq(runs.length, 1, 'kein Routine-Lauf darf sich selbst erneut einreihen')
    eq(runs[0].status, 'complete')
    eq(runs[0].phase2.skillBlocks.length, 0)
    eq(h.store.listPromptBlocks().length, 1)
    eq(h.store.listSkillBlocks().length, 0)
    eq(h.store.listIntents().length, 0)
    const events = h.eventLog.list()
    ok(events.some((event) => event.type === 'evolution.routine.completed'), 'evolution.routine.completed fehlt')
    notOk(events.some((event) => event.type === 'evolution.routine.failed'))
  } finally { h.cleanup() }
})

test('runtime.evolution.phase1_invalid_marks_failed', async () => {
  const h = makeRuntime({ replies: [projectReply(), { content: 'das ist kein json' }] })
  try {
    h.runtime.submitJob({ role: 'editor', goal: 'Lauf mit kaputter Phase 1.' })
    await h.runtime.tick()
    const runs = h.store.listRoutineRuns()
    eq(runs.length, 1)
    eq(runs[0].status, 'failed')
    includes(runs[0].error, 'routine_invalid_phase1')
    eq(h.store.listPromptBlocks().length, 0)
    eq(h.store.listSkillBlocks().length, 0)
    const failed = h.eventLog.list().find((event) => event.type === 'evolution.routine.failed')
    eq(failed.payload.code, 'routine_invalid_phase1')
  } finally { h.cleanup() }
})

test('runtime.evolution.model_selection_persists_and_validates', async () => {
  const h = makeRuntime({ replies: [projectReply(), phase1Reply(), phase2Reply()] })
  try {
    const snapshot = h.runtime.evolutionSnapshot()
    eq(snapshot.config.providerId, 'evoprov')
    eq(snapshot.config.model, 'test-model')
    eq(snapshot.config.source, 'auto')
    const evo = snapshot.config.providers.find((entry) => entry.id === 'evoprov')
    ok(evo, 'Provider evoprov fehlt')
    eq(evo.available, true)
    eq(evo.free, true)
    includes(evo.models, 'test-model-2')
    notOk(JSON.stringify(snapshot).includes('test-key'), 'Provider-Metadaten duerfen keine Keys tragen')
    const updated = h.runtime.setEvolutionModel({ providerId: 'evoprov', model: 'test-model-2' })
    eq(updated.model, 'test-model-2')
    eq(updated.source, 'settings')
    eq(h.store.getSetting('evolution.provider'), 'evoprov')
    eq(h.store.getSetting('evolution.model'), 'test-model-2')
    const changed = h.eventLog.list().filter((event) => event.type === 'evolution.model.changed')
    eq(changed.length, 1)
    eq(changed[0].payload.model, 'test-model-2')
    throws(() => h.runtime.setEvolutionModel({ providerId: 'evoprov', model: 'gibt-es-nicht' }), /Modell/i)
    throws(() => h.runtime.setEvolutionModel({ providerId: 'unbekannt', model: 'test-model' }), /Anbieter/i)
    throws(() => h.runtime.setEvolutionModel({ providerId: '', model: '' }))
    h.runtime.submitJob({ role: 'editor', goal: 'Lauf mit gewaehltem Modell.' })
    await h.runtime.tick()
    eq(h.llm.calls[1].model, 'test-model-2')
    eq(h.llm.calls[2].model, 'test-model-2')
    eq(h.store.listRoutineRuns()[0].model, 'test-model-2')
  } finally { h.cleanup() }
})

test('runtime.evolution.disabled_keeps_behavior', async () => {
  const h = makeRuntime({ replies: [projectReply()], evolution: false })
  try {
    h.runtime.submitJob({ role: 'editor', goal: 'Ohne Routine.' })
    await h.runtime.tick()
    eq(h.llm.calls.length, 1)
    eq(h.store.listRoutineRuns().length, 0)
    eq(h.eventLog.list().some((event) => String(event.type).startsWith('evolution.')), false)
    eq(h.runtime.evolutionSnapshot(), null)
    const error = throws(() => h.runtime.setEvolutionModel({ providerId: 'evoprov', model: 'test-model' }))
    eq(error.code, 'evolution_disabled')
  } finally { h.cleanup() }
})

test('runtime.evolution.fifo_order_and_chat_turn', async () => {
  const first = { content: JSON.stringify({ summary: 'Erster Lauf.', task: 'Aufgabe eins.' }) }
  const second = { content: JSON.stringify({ summary: 'Zweiter Lauf.', task: 'Aufgabe zwei.' }) }
  // Mit Drain am runNext-Aufrufer wechseln Projektlauf und Routine-Runde
  // sich gegenseitig ab: Job, Phase1, Phase2, Job, Phase1, Phase2, ...
  const h = makeRuntime({ replies: [projectReply(), first, phase2Reply(), projectReply(), second, phase2Reply(), projectReply(), first, phase2Reply(), projectReply(), projectReply(), first, phase2Reply()] })
  try {
    const one = h.runtime.submitJob({ role: 'editor', goal: 'Job eins.' })
    const two = h.runtime.submitJob({ role: 'editor', goal: 'Job zwei.' })
    await h.runtime.tick()
    const runs = h.store.listRoutineRuns()
    eq(runs.length, 2)
    const runOne = runs.find((run) => run.triggerJobId === one.id)
    const runTwo = runs.find((run) => run.triggerJobId === two.id)
    eq(runOne.phase1.summary, 'Erster Lauf.', 'aeltester Lauf zuerst')
    eq(runTwo.phase1.summary, 'Zweiter Lauf.')
    eq(runOne.status, 'complete')
    eq(runTwo.status, 'complete')
    const thread = h.runtime.createThread({ role: 'editor', title: 'Chat mit Lernen' })
    const before = h.llm.calls.length
    await h.runtime.postMessage({ threadId: thread.id, text: 'Erste Chatfrage.' })
    eq(h.llm.calls.length, before + 1, 'Chat-Turn selbst startet keinen Routine-Lauf inline')
    eq(h.store.listRoutineRuns().filter((run) => run.status === 'queued').length, 1, 'der Lauf wartet auf den Tick')
    await h.runtime.tick()
    await h.runtime.postMessage({ threadId: thread.id, text: 'Zweite Chatfrage.' })
    const chatCall = h.llm.calls[h.llm.calls.length - 1]
    includes(chatCall.messages[0].content, 'learned-evidence-check')
    includes(chatCall.messages[0].content, 'Nenne jeden Beleg mit Pfad und Zeile.')
    const chatJob = h.store.listJobs().filter((job) => job.goal === 'Zweite Chatfrage.').pop()
    ok(chatJob.result.promptPlan, 'Chat-Turn braucht einen Prompt-Plan')
    eq(chatJob.result.promptPlan.skillIds.includes('learned-evidence-check'), true)
  } finally { h.cleanup() }
})

test('runtime.evolution.phase2_invalid_draft_writes_nothing', async () => {
  const badDraft = {
    content: JSON.stringify({
      promptBlocks: [{ role: 'editor', part: 'guidance', title: 'Gueltig', body: 'Text', weight: 1 }],
      skillBlocks: [{ skillId: 'Gross_Buchstaben!', title: 'Kaputt', body: 'Text', weight: 1 }],
      intents: [],
    }),
  }
  const h = makeRuntime({ replies: [projectReply(), phase1Reply(), badDraft] })
  try {
    h.runtime.submitJob({ role: 'editor', goal: 'Lauf mit kaputtem Entwurf.' })
    await h.runtime.tick()
    const run = h.store.listRoutineRuns()[0]
    eq(run.status, 'failed')
    includes(run.error, 'routine_invalid_phase2')
    eq(h.store.listPromptBlocks().length, 0, 'kein Teil-Schreiben vor der Validierung')
    eq(h.store.listSkillBlocks().length, 0)
    eq(h.store.listIntents().length, 0)
    eq(h.store.listRoutineNotes().length, 0)
  } finally { h.cleanup() }
})

test('runtime.evolution.dossier_includes_prompt_content', () => {
  const store = createStore({ file: ':memory:' })
  const eventLog = createEventLog({ now: () => 7000 })
  try {
    store.createPromptBlock({ id: 'pb-dossier', role: 'editor', part: 'guidance', title: 'Belegregel', body: 'Jeder Beleg nennt Pfad und Zeile.', now: 100 })
    store.createSkillBlock({ id: 'sb-dossier', skillId: 'learned-dossier', title: 'Dossier', body: 'Lies das Dossier zuerst.', roles: ['editor'], stages: ['implement'], now: 110 })
    store.createJob({ id: 'j-dossier', role: 'editor', goal: 'Dossier pruefen.', now: 120 })
    store.claimJob('j-dossier')
    store.finishJob('j-dossier', {
      state: 'complete', exit: 0, now: 130,
      result: {
        provider: { providerId: 'evoprov', model: 'test-model', keyName: 'TEST_KEY' },
        promptPlan: { skillIds: ['output-contract'], baseParts: ['identity'], blockIds: ['pb-dossier'], intentIds: [], chars: 120 },
        contract: { status: 'complete', summary: 'Fertig.', evidence: ['app.txt:1'], tests: [{ name: 't', status: 'passed' }], board: { handoff: 'weiter' } },
      },
    })
    const dossier = collectDossier({ store, eventLog, triggerJob: store.getJob('j-dossier'), now: () => 8000 })
    includes(dossier.promptBlocks[0].body, 'Jeder Beleg nennt Pfad und Zeile.')
    includes(dossier.skillBlocks[0].body, 'Lies das Dossier zuerst.')
    eq(dossier.trigger.skills, ['output-contract'])
    eq(dossier.trigger.provider.model, 'test-model')
    eq(dossier.jobs[0].skillIds, ['output-contract'])
    notOk(JSON.stringify(dossier).includes('TEST_KEY'), 'Dossier darf keine Key-Namen oder Werte tragen')
  } finally { store.close() }
})

test('runtime.evolution.dossier_and_anomalies_real', () => {
  const store = createStore({ file: ':memory:' })
  const eventLog = createEventLog({ now: () => 7000 })
  try {
    const failed = store.createJob({ id: 'j-fail', role: 'editor', goal: 'Fehlerhafter Lauf.', now: 1000 })
    store.claimJob('j-fail')
    store.finishJob('j-fail', { state: 'failed', exit: 95, result: { code: 'contract_invalid', error: 'kaputt' }, now: 1100 })
    store.createJob({ id: 'j-loop', role: 'editor', goal: 'Schleife.', now: 1200 })
    store.claimJob('j-loop')
    store.finishJob('j-loop', { state: 'failed', exit: 95, result: { code: 'contract_invalid', loopGuard: { stopped: true, reason: 'same' } }, now: 1300 })
    store.createJob({ id: 'j-weak', role: 'crosscheck', goal: 'Pruefung.', now: 1400 })
    store.claimJob('j-weak')
    store.finishJob('j-weak', {
      state: 'complete', exit: 0,
      result: { contract: { status: 'complete', summary: 'Fertig.', evidence: [], tests: [], board: { handoff: '' } } },
      now: 1500,
    })
    const dossier = collectDossier({ store, eventLog, triggerJob: store.getJob('j-fail'), now: () => 8000 })
    eq(dossier.trigger.jobId, 'j-fail')
    eq(dossier.jobs.length, 3)
    eq(dossier.generatedAt, 8000)
    eq(dossier.promptBlocks, [])
    eq(dossier.priorRuns, [])
    const anomalies = detectAnomalies(dossier)
    const codes = anomalies.map((entry) => entry.code)
    for (const code of ['job_failed', 'contract_invalid', 'loop_guard', 'missing_evidence', 'missing_handoff', 'repeated_role_failure']) {
      includes(codes, code)
    }
    eq(detectAnomalies(dossier), anomalies, 'Anomalien muessen deterministisch sein')
    notOk(JSON.stringify(dossier).includes('test-key'))
  } finally { store.close() }
})
