// Chat-Delegation liest `prior` aus den echten Store-Nachrichten des Threads,
// nicht aus einem nicht existierenden Feld am Thread-Objekt. Ein bereits im
// Thread erledigter Pfad wird darum kein zweites Mal delegiert.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq } from '../helpers/harness.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { createRuntime } from '../../factory/runtime/service.mjs'
import { TEST_PROVIDER, contract, scriptedLlm, testKeys } from './fake.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const rolesDir = path.join(ROOT, 'factory/roles')
const libraryDir = path.join(ROOT, 'factory/skill')

export const required = ['runtime.chat.prior_from_thread_messages']

function makeChat({ replies = [] } = {}) {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-chat-prior-'))
  const dir = path.join(baseDir, 'workspace')
  const targetDir = path.join(baseDir, 'target')
  fs.mkdirSync(dir, { recursive: true })
  fs.mkdirSync(targetDir, { recursive: true })
  const store = createStore({ file: ':memory:' })
  // Bestehendes Projekt mit Historie: kein neues Projekt, also keine Vor-Kette.
  store.createJob({ id: 'job-frueher', role: 'editor', goal: 'Fruehere Arbeit am Projekt.', now: 1 })
  store.finishJob('job-frueher', { state: 'complete', exit: 0, now: 2 })
  const eventLog = createEventLog({ now: () => 2000 })
  const workspace = createWorkspace({ root: dir })
  const llm = scriptedLlm(replies)
  let clock = 10000
  const runtime = createRuntime({
    store, eventLog, workspace, applyDir: targetDir,
    config: { maxSteps: 5, budgets: { requestTimeoutMs: 1000 } },
    skillEngine: createSkillEngine({ libraryDir, rolesDir }), llm,
    providers: [TEST_PROVIDER], env: {}, getValues: testKeys(), provider: 'testprov',
    rolesDir, root: baseDir, now: () => (clock += 1),
  })
  return {
    store, llm, runtime,
    cleanup: () => { store.close(); fs.rmSync(baseDir, { recursive: true, force: true }) },
  }
}

test('runtime.chat.prior_from_thread_messages', async () => {
  const orchestration = (over = {}) => ({
    content: JSON.stringify(contract({
      role: 'orchestrator',
      summary: 'Plan und Delegation stehen.',
      evidence: ['Lage gelesen'],
      scope: 'Umbau', acceptance: 'Gebaut und geprueft',
      tests: [], changeReasons: {},
      plan: { steps: [{ id: 'delegate', title: 'Delegieren', purpose: 'Kinder starten', depends_on: [], expected_result: 'Ergebnisse', acceptance: 'Tests gruen' }], tests: ['Delegation startet Kinder'], chain: [{ role: 'thinker', perspective: 'Struktur', contribution: 'Kinder geordnet' }, { role: 'art-director', perspective: 'Wirkung', contribution: 'Wirkung beschrieben' }] },
      ...over,
    })),
  })
  const h = makeChat({
    replies: [
      orchestration({ delegation: [{ role: 'editor', goal: 'Aendere app.txt.' }] }),
      { content: JSON.stringify(contract({ role: 'editor', summary: 'app.txt geaendert.', tests: [], changeReasons: { 'app.txt': 'Umbau.' } })) },
      orchestration({ delegation: [{ role: 'editor', goal: 'Aendere app.txt nochmal.' }] }),
    ],
  })
  try {
    const thread = h.runtime.createThread({ role: 'orchestrator', title: 'Umbau' })
    const first = await h.runtime.postMessage({ threadId: thread.id, text: 'Erster Umbau.' })
    eq(first.delegatedJobs.length, 1)
    eq(first.delegatedJobs[0].role, 'editor')
    // Der vorherige Editor-Job im Thread hat app.txt erledigt; der Scope-Guard
    // liest seinen Digest aus den echten Thread-Nachrichten und delegiert den
    // bereits gedeckten Pfad kein zweites Mal.
    const second = await h.runtime.postMessage({ threadId: thread.id, text: 'Zweiter Umbau.' })
    eq(second.job.state, 'complete')
    eq(second.delegatedJobs.length, 0)
    eq(h.llm.calls.length, 3)
  } finally {
    h.cleanup()
  }
})
