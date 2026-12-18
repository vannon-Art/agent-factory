// Snapshot liefert dauerhaft die persistierten Retry-Events aus dem Event-Log;
// das vollstaendige Event-Log bleibt unveraendert abrufbar.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq } from '../helpers/harness.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { createAuthWall } from '../../factory/api/auth.mjs'
import { createApiServer } from '../../factory/api/server.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

export const required = ['api.routes.snapshot_retry_events']

async function withApi(fn) {
  const eventLog = createEventLog({ now: () => 5000 })
  const runtime = {
    store: {
      listJobs: () => [],
      listMissions: () => [],
      listSkillProgress: () => [],
      listThreads: () => [],
    },
    eventLog,
    skillEngine: createSkillEngine({
      libraryDir: path.join(ROOT, 'factory', 'skill'),
      rolesDir: path.join(ROOT, 'factory', 'roles'),
      builtins: [],
    }),
    applyStatus: () => ({ ready: true }),
  }
  const staticDir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-retry-static-'))
  fs.writeFileSync(path.join(staticDir, 'index.html'), '<!doctype html><title>Factory</title>')
  const api = createApiServer({ runtime, auth: createAuthWall({ host: '127.0.0.1', token: '' }), staticDir, autoTick: false })
  const started = await api.start({ port: 0, host: '127.0.0.1' })
  try {
    await fn({ url: started.url, runtime })
  } finally {
    await api.close()
    fs.rmSync(staticDir, { recursive: true, force: true })
  }
}

async function getJson(url, route) {
  const res = await fetch(`${url}${route}`)
  return { status: res.status, json: await res.json() }
}

test('api.routes.snapshot_retry_events', async () => {
  await withApi(async ({ url, runtime }) => {
    runtime.eventLog.append({ type: 'job.assigned', jobId: 'job-1', payload: { state: 'queued' } })
    runtime.eventLog.append({
      type: 'job.assigned', jobId: 'job-2',
      payload: { state: 'queued', retry: true, attempt: 2, maxAttempts: 3, replacesJobId: 'job-1', reason: 'contract_invalid' },
    })
    runtime.eventLog.append({ type: 'job.started', jobId: 'job-2', payload: { state: 'running' } })
    const snap = await getJson(url, '/api/snapshot')
    eq(snap.status, 200)
    eq(snap.json.retryEvents.map((event) => event.seq), [2])
    eq(snap.json.retryEvents[0].jobId, 'job-2')
    eq(snap.json.retryEvents[0].payload, {
      state: 'queued', retry: true, attempt: 2, maxAttempts: 3, replacesJobId: 'job-1', reason: 'contract_invalid',
    })
    const all = await getJson(url, '/api/events?after=0')
    eq(all.json.events.map((event) => event.seq), [1, 2, 3], 'vollstaendiges Event-Log bleibt unveraendert')
  })
})
