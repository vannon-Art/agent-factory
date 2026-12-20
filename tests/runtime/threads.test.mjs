// Pflichtfaelle fuer den Thread-Store: Anlegen, Reihenfolge, Validierung,
// Duplikate, Nachrichten-Reihenfolge und claimJob. Keine stillen Gruenfaelle.
import { test, eq, ok, notOk, throws } from '../helpers/harness.mjs'
import { createStore } from '../../factory/runtime/store.mjs'

export const required = [
  'runtime.threads.create_and_list_order',
  'runtime.threads.create_validation_and_duplicate',
  'runtime.threads.message_validation_and_missing_thread',
  'runtime.threads.message_order_and_touch',
  'runtime.threads.message_duplicate',
  'runtime.threads.claim_job',
  'runtime.threads.archive_and_restore',
]

function memoryStore() {
  let tick = 1000
  const store = createStore({ file: ':memory:', now: () => { tick += 1; return tick } })
  return { store, setNow: (value) => { tick = value } }
}

test('runtime.threads.create_and_list_order', () => {
  const { store } = memoryStore()
  try {
    const first = store.createThread({ id: 't-1', title: '  Erster Thread  ', role: ' editor ', now: 2000 })
    eq(first, { id: 't-1', title: 'Erster Thread', role: 'editor', archivedAt: null, createdAt: 2000, updatedAt: 2000 })
    const second = store.createThread({ id: 't-2', title: 'Zweiter Thread', role: 'orchestrator', now: 1000 })
    const third = store.createThread({ id: 't-3', title: 'Dritter Thread', role: 'editor', now: 1000 })
    eq(store.getThread('t-1'), first)
    eq(store.getThread('fehlt'), null)
    eq(store.getThread('   '), null)
    eq(store.listThreads().map((thread) => thread.id), ['t-2', 't-3', 't-1'])
    eq(second.createdAt, 1000)
    eq(third.createdAt, 1000)
    const auto = store.createThread({ title: 'Ohne ID', role: 'editor' })
    ok(/^thread-[a-z0-9]+-[a-z0-9]{6}$/.test(auto.id), auto.id)
    eq(store.listThreads().length, 4)
  } finally {
    store.close()
  }
})

test('runtime.threads.create_validation_and_duplicate', () => {
  const { store } = memoryStore()
  try {
    eq(throws(() => store.createThread({ title: ' ', role: 'editor' })).code, 'thread_invalid')
    eq(throws(() => store.createThread({ title: 'Titel', role: '  ' })).code, 'thread_invalid')
    eq(throws(() => store.createThread({ title: 42, role: 'editor' })).code, 'thread_invalid')
    store.createThread({ id: 't-1', title: 'Titel', role: 'editor' })
    eq(throws(() => store.createThread({ id: 't-1', title: 'Anders', role: 'editor' })).code, 'thread_exists')
    eq(store.listThreads().length, 1)
  } finally {
    store.close()
  }
})

test('runtime.threads.message_validation_and_missing_thread', () => {
  const { store } = memoryStore()
  try {
    store.createThread({ id: 't-1', title: 'Titel', role: 'editor' })
    eq(throws(() => store.createMessage({ threadId: 'fehlt', author: 'user', role: 'user', text: 'Hi' })).code, 'thread_missing')
    eq(throws(() => store.createMessage({ threadId: '   ', author: 'user', role: 'user', text: 'Hi' })).code, 'thread_missing')
    eq(throws(() => store.createMessage({ threadId: 't-1', author: 'system', role: 'user', text: 'Hi' })).code, 'bad_request')
    eq(throws(() => store.createMessage({ threadId: 't-1', author: 'user', role: ' ', text: 'Hi' })).code, 'message_invalid')
    eq(throws(() => store.createMessage({ threadId: 't-1', author: 'user', role: 'user', text: '  ' })).code, 'message_invalid')
    eq(throws(() => store.createMessage({ threadId: 't-1', author: 'user', role: 'user', text: 'Hi', status: 'erfunden' })).code, 'message_invalid')
    eq(throws(() => store.createMessage({ threadId: 't-1', author: 'user', role: 'user', text: 'Hi', jobId: 7 })).code, 'bad_request')
    eq(store.listMessages('t-1'), [])
    eq(throws(() => store.listMessages('fehlt')).code, 'thread_missing')
    eq(store.getMessage('fehlt'), null)
  } finally {
    store.close()
  }
})

test('runtime.threads.message_order_and_touch', () => {
  const { store } = memoryStore()
  try {
    store.createThread({ id: 't-1', title: 'Titel', role: 'editor', now: 1000 })
    const first = store.createMessage({
      id: 'm-1', threadId: 't-1', author: 'user', role: 'user', text: '  Hallo  ', now: 2000,
    })
    eq(first, {
      id: 'm-1', threadId: 't-1', author: 'user', role: 'user', text: 'Hallo',
      jobId: null, status: 'ok', createdAt: 2000,
    })
    const second = store.createMessage({
      id: 'm-2', threadId: 't-1', author: 'assistant', role: 'editor', text: 'Antwort',
      jobId: 'job-1', status: 'error', now: 2000,
    })
    eq(second.jobId, 'job-1')
    eq(second.status, 'error')
    eq(store.listMessages('t-1').map((message) => message.id), ['m-1', 'm-2'])
    eq(store.getThread('t-1').updatedAt, 2000)
    eq(store.getMessage('m-2'), second)
    const auto = store.createMessage({ threadId: 't-1', author: 'user', role: 'user', text: 'Auto' })
    ok(/^msg-[a-z0-9]+-[a-z0-9]{6}$/.test(auto.id), auto.id)
    eq(store.listMessages('t-1').length, 3)
  } finally {
    store.close()
  }
})

test('runtime.threads.message_duplicate', () => {
  const { store } = memoryStore()
  try {
    store.createThread({ id: 't-1', title: 'Titel', role: 'editor' })
    store.createMessage({ id: 'm-1', threadId: 't-1', author: 'user', role: 'user', text: 'Einmal' })
    eq(throws(() => store.createMessage({
      id: 'm-1', threadId: 't-1', author: 'user', role: 'user', text: 'Nochmal',
    })).code, 'message_exists')
    eq(store.listMessages('t-1').length, 1)
  } finally {
    store.close()
  }
})

test('runtime.threads.archive_and_restore', () => {
  const { store } = memoryStore()
  try {
    const thread = store.createThread({ id: 't-1', title: 'Titel', role: 'editor', now: 1000 })
    eq(thread.archivedAt, null)
    const archived = store.archiveThread('t-1', { now: 5000 })
    eq(archived.archivedAt, 5000)
    eq(archived.updatedAt, 5000)
    eq(store.listThreads().map((entry) => entry.id), ['t-1'], 'archivierter Thread bleibt gelistet')
    eq(store.getThread('t-1').archivedAt, 5000)
    eq(throws(() => store.archiveThread('fehlt')).code, 'thread_missing')
    const restored = store.archiveThread('t-1', { archived: false, now: 6000 })
    eq(restored.archivedAt, null)
    eq(restored.updatedAt, 6000)
  } finally {
    store.close()
  }
})

test('runtime.threads.claim_job', () => {
  const { store } = memoryStore()
  try {
    eq(throws(() => store.claimJob('fehlt')).code, 'job_missing')
    eq(throws(() => store.claimJob('  ')).code, 'bad_request')
    store.createJob({ id: 'j-1', role: 'editor', goal: 'Ziel', now: 1000 })
    const claimed = store.claimJob('j-1')
    eq(claimed.state, 'running')
    eq(store.claimJob('j-1'), null)
    store.createJob({ id: 'j-2', role: 'editor', goal: 'Ziel 2', now: 1000 })
    eq(store.claimNextJob().id, 'j-2')
    notOk(store.claimJob('j-2'))
  } finally {
    store.close()
  }
})
