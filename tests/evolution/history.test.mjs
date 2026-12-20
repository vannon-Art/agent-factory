// Pflichtfaelle fuer die History-Pipeline: archivierte Chats bleiben 30 Tage,
// werden dann als Material gelesen, ihre Learnings landen als Prompt-Bausteine
// mit source "history", erst danach wird der Chat geloescht. Ein misslungener
// Lauf laesst den Chat stehen. Der Prompt-Assembler und das Routine-Dossier
// nehmen die Learnings nachweislich mit.
import { test, eq, ok, notOk } from '../helpers/harness.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { assemblePrompt } from '../../factory/evolution/prompts.mjs'
import { collectDossier } from '../../factory/evolution/evidence.mjs'
import {
  HISTORY_RETENTION_DAYS,
  HISTORY_RETENTION_MS,
  historyDue,
  dueThreads,
  historyMaterial,
  parseHistoryLearnings,
  runHistoryPipeline,
} from '../../factory/evolution/history.mjs'

export const required = [
  'evolution.history.retention_window_and_due',
  'evolution.history.pipeline_learns_and_purges',
  'evolution.history.failed_read_keeps_chat',
  'evolution.history.runtime_uses_training',
]

const DAY = 24 * 60 * 60 * 1000
const ROUTE = { provider: { baseUrl: 'https://llm.test/v1' }, model: 'test-model' }

function scriptedLlm(steps) {
  const queue = Array.isArray(steps) ? steps.slice() : [steps]
  const calls = []
  return {
    calls,
    async chat(args) {
      calls.push(args)
      if (queue.length === 0) throw new Error('Fake-LLM: keine Antwort mehr geskriptet')
      const next = queue.shift()
      if (next instanceof Error) throw next
      return { content: next.content ?? '' }
    },
  }
}

function setupArchivedThread({ archivedAt }) {
  const store = createStore({ file: ':memory:', now: () => 9000 })
  const thread = store.createThread({ id: 't-alt', title: 'Alter Chat', role: 'editor', now: 1000 })
  store.createMessage({ threadId: thread.id, author: 'user', role: 'user', text: 'Bitte den Test schaerfen.', now: 1100 })
  store.createMessage({ threadId: thread.id, author: 'assistant', role: 'editor', text: 'Erledigt, Test ist scharf.', now: 1200 })
  const archived = store.archiveThread(thread.id, { now: archivedAt })
  eq(archived.archivedAt, archivedAt)
  return store
}

test('evolution.history.retention_window_and_due', () => {
  eq(HISTORY_RETENTION_DAYS, 30)
  eq(HISTORY_RETENTION_MS, 30 * DAY)
  const now = 100 * DAY
  ok(historyDue({ archivedAt: now - 30 * DAY }, now), 'genau nach 30 Tagen ist der Chat faellig')
  notOk(historyDue({ archivedAt: now - 29 * DAY }, now))
  notOk(historyDue({ archivedAt: null }, now))
  notOk(historyDue({}, now))
  const store = createStore({ file: ':memory:' })
  try {
    const old = store.createThread({ id: 't-alt', title: 'Alt', role: 'editor', now: 1 })
    const fresh = store.createThread({ id: 't-neu', title: 'Neu', role: 'editor', now: 1 })
    store.archiveThread('t-alt', { now: now - 31 * DAY })
    store.archiveThread('t-neu', { now: now - 2 * DAY })
    const due = dueThreads(store, now)
    eq(due.map((thread) => thread.id), [old.id])
    ok(fresh.id !== old.id)
    const material = historyMaterial(store.getThread('t-alt'), store.listMessages('t-alt'))
    ok(material.includes('Chat: Alt'))
    ok(material.includes('Rolle editor'))
    store.createMessage({ threadId: 't-alt', author: 'user', role: 'user', text: 'Hallo', now: 2 })
    store.createMessage({ threadId: 't-alt', author: 'assistant', role: 'editor', text: 'Antwort', now: 3 })
    const full = historyMaterial(store.getThread('t-alt'), store.listMessages('t-alt'))
    ok(full.includes('Nutzer: Hallo'))
    ok(full.includes('Agent editor: Antwort'))
    eq(parseHistoryLearnings('kein json'), null)
    eq(parseHistoryLearnings('{"learnings":[]}'), [])
    const parsed = parseHistoryLearnings('{"learnings":[{"title":"Test schaerfen","lesson":"Erst den Test schaerfen, dann gruen melden.","role":"editor","weight":2},{"title":"","lesson":"kaputt"}]}')
    eq(parsed.length, 1)
    eq(parsed[0], { title: 'Test schaerfen', lesson: 'Erst den Test schaerfen, dann gruen melden.', role: 'editor', weight: 2 })
  } finally {
    store.close()
  }
})

test('evolution.history.pipeline_learns_and_purges', async () => {
  const now = 200 * DAY
  const store = setupArchivedThread({ archivedAt: now - 31 * DAY })
  const eventLog = createEventLog({ now: () => now })
  const llm = scriptedLlm([{
    content: JSON.stringify({ learnings: [{ title: 'Test zuerst', lesson: 'Immer zuerst den Test schaerfen und dann gruen melden.', role: 'editor', weight: 2 }] }),
  }])
  try {
    const summary = await runHistoryPipeline({ store, eventLog, llm, route: ROUTE, apiKey: 'test', now: () => now, runId: 'run-1' })
    eq(summary.due, 1)
    eq(summary.processed, 1)
    eq(summary.purged, 1)
    eq(summary.learnings, 1)
    eq(summary.failed, 0)
    eq(summary.threadIds, ['t-alt'])
    eq(llm.calls.length, 1)
    eq(store.getThread('t-alt'), null, 'Chat ist nach dem Lauf geloescht')
    const blocks = store.listPromptBlocks({ status: 'active' })
    eq(blocks.length, 1)
    eq(blocks[0].title, 'Training: Test zuerst')
    eq(blocks[0].source, 'history')
    eq(blocks[0].role, 'editor')
    eq(blocks[0].weight, 2)
    ok(blocks[0].body.includes('Test schaerfen'))
    ok(blocks[0].evidence.includes('Alter Chat'))
    const notes = store.listRoutineNotes({ runId: 'run-1' })
    ok(notes.some((note) => note.kind === 'history'), 'History-Notiz haelt den Lauf fest')
    const events = eventLog.list().filter((event) => event.type === 'evolution.block.generated')
    eq(events.length, 1)
    eq(events[0].payload.kind, 'prompt')
    const second = await runHistoryPipeline({ store, eventLog, llm, route: ROUTE, apiKey: 'test', now: () => now })
    eq(second.due, 0)
    eq(llm.calls.length, 1, 'ohne faellige Chats kein Modellaufruf')
  } finally {
    store.close()
  }
})

test('evolution.history.failed_read_keeps_chat', async () => {
  const now = 300 * DAY
  const store = setupArchivedThread({ archivedAt: now - 40 * DAY })
  const eventLog = createEventLog({ now: () => now })
  const broken = scriptedLlm([new Error('Anbieter weg')])
  try {
    const failed = await runHistoryPipeline({ store, eventLog, llm: broken, route: ROUTE, apiKey: 'test', now: () => now, runId: 'run-2' })
    eq(failed.failed, 1)
    eq(failed.purged, 0)
    ok(store.getThread('t-alt'), 'Chat bleibt bei Modellfehler liegen')
    eq(store.listPromptBlocks({ status: 'active' }).length, 0)
    const invalid = scriptedLlm([{ content: 'Ich habe keine Lust auf JSON.' }])
    const second = await runHistoryPipeline({ store, eventLog, llm: invalid, route: ROUTE, apiKey: 'test', now: () => now, runId: 'run-3' })
    eq(second.failed, 1)
    eq(second.purged, 0)
    ok(store.getThread('t-alt'), 'Chat bleibt bei unlesbarer Antwort liegen')
    const noRoute = await runHistoryPipeline({ store, eventLog, llm: invalid, route: null, apiKey: null, now: () => now })
    eq(noRoute.failed, 1)
    ok(store.getThread('t-alt'))
  } finally {
    store.close()
  }
})

test('evolution.history.runtime_uses_training', async () => {
  const now = 400 * DAY
  const store = setupArchivedThread({ archivedAt: now - 33 * DAY })
  const eventLog = createEventLog({ now: () => now })
  const llm = scriptedLlm([{
    content: JSON.stringify({ learnings: [{ title: 'Erst Test', lesson: 'Erst den Test schaerfen, dann gruen melden.', role: 'editor', weight: 1 }] }),
  }])
  try {
    await runHistoryPipeline({ store, eventLog, llm, route: ROUTE, apiKey: 'test', now: () => now, runId: 'run-4' })
    const blocks = store.listPromptBlocks({ status: 'active' })
    const rolePrompt = 'Du bist der Editor.\n\nAusgabe: Antworte mit genau einem JSON-Vertrag.'
    const { text, plan } = assemblePrompt({
      rolePrompt, role: 'editor', stage: 'implement', selectedSkills: [], blocks, intents: [], budgetChars: null,
    })
    ok(text.includes('Training: Erst Test'), 'gelerntes Training steht im Systemprompt')
    ok(text.includes('Erst den Test schaerfen'), 'die Lehre selbst steht im Prompt')
    ok(plan.blockIds.includes(blocks[0].id), 'promptPlan nennt den Trainings-Baustein')
    const dossier = collectDossier({ store, eventLog, now: () => now })
    ok(dossier.promptBlocks.some((block) => block.title === 'Training: Erst Test'), 'Routine-Dossier traegt das Training mit')
  } finally {
    store.close()
  }
})
