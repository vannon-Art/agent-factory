// O9: Eine Welle ueber der RPM-Grenze ist kein Randfall, sondern der Normalfall
// eines Key-Pools. Vorher hatte jeder `chat()` genau einen Warteversuch; wer am
// Fensterrand den Slot verlor, starb mit `keys_busy`/Exit 3. Geprueft wird:
// sechs gleichzeitige Aufrufe bei zwei Slots und 1200-ms-Fenster werden alle
// fertig, einer davon wartet nachweislich mehr als einmal, und das Gesamtbudget
// beendet einen Lauf ohne freien Slot weiterhin mit `keys_busy`.
//
// Die Uhr wird nicht abgewartet: das Fenster ist absichtlich kurz (Testmodus).
process.env.FACTORY_TEST_MODE = '1'
process.env.FACTORY_RPM_WINDOW_MS = '1200'
import http from 'node:http'
import path from 'node:path'
import { rm, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.rpm-wave')
await rm(TMP, { recursive: true, force: true })
await mkdir(TMP, { recursive: true })
process.env.FACTORY_DATA_DIR = path.relative(ROOT, TMP)
process.env.FACTORY_DB = path.relative(ROOT, path.join(TMP, 'factory.db'))
process.env.FACTORY_PROVIDER = 'agnes'
// Der Deckel bleibt bei einem Slot: `observe()` hebt `learnedLimit` nach jedem
// Erfolg an, sonst waere die Welle nach zwei Jobs keine Welle mehr.
process.env.FACTORY_RPM_LIMIT = '1'
process.env.AGNES_API_KEY = 'agnes-rpm-wave-fixture'
process.env.AGNES_API_KEY_2 = ''
process.env.AGENT_KEYS = ''
process.env.AGENT_KEYS_FILE = ''
delete process.env.FACTORY_KEY_WAIT_MS
delete process.env.FACTORY_MODEL

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

const hits = []
const server = http.createServer((req, res) => {
  hits.push(String(req.url || ''))
  // Der Slot bleibt waehrend des Calls belegt. Ohne diese Verzoegerung koennte
  // ein Aufrufer den Slot im selben Tick wieder freigeben, und die Welle
  // braeuchte gar keinen zweiten Versuch.
  setTimeout(() => {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({
      choices: [{ message: { role: 'assistant', content: 'ok' } }],
      usage: { prompt_tokens: 5, completion_tokens: 5 },
    }))
  }, 300)
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
process.env.AGNES_BASE_URL = `http://127.0.0.1:${server.address().port}/v1`

try {
  const { upsertCatalogModel } = await import('../lib/model-catalog.mjs')
  const { getProvider, providerModel, reloadProviders } = await import('../lib/providers.mjs')
  const { keyId, reloadKeys } = await import('../lib/router.mjs')
  const { memory } = await import('../lib/routing/keystore.mjs')
  const { chat } = await import('../lib/llm.mjs')
  const { tail } = await import('../lib/trace.mjs')

  const hosted = 'agnes-2.5-flash'
  upsertCatalogModel('agnes', { model: hosted, pool: true, weight: 1 })
  reloadProviders()
  reloadKeys('agnes')
  const route = { providerId: 'agnes', model: providerModel(getProvider('agnes'), hosted, undefined, false) }
  const call = (jobId, limitRpm, keyWaitMs = 60000) => chat({
    config: { requestTimeoutMs: 5000, keyWaitMs },
    messages: [{ role: 'user', content: 'ping' }],
    providerId: 'agnes',
    model: hosted,
    routes: [route],
    maxSteps: 1,
    limitRpm,
    role: 'editor',
    jobId,
  })

  // Ein belegter Slot, wie ihn ein laufender Call hinterlaesst. Direkt in den
  // Key-Zustand geschrieben: ein echter Vorlauf-Call wuerde `learnedLimit`
  // anheben und die Grenze wegdefinieren.
  const fillSlot = () => {
    const state = memory(1, 'agnes').keys[keyId('agnes', 0)]
    state.rpm = [Date.now()]
    state.learnedLimit = 1
    state.cooldownUntil = 0
    state.authRejected = null
    state.inflight = 0
  }

  // 1. Das Budget bindet weiterhin: ein belegter Slot und 150 ms Budget enden
  //    mit `keys_busy`, nicht mit einem zweiten Fenster und nicht als Haenger.
  reloadKeys('agnes')
  fillSlot()
  const boundedStart = Date.now()
  let bounded = null
  try { await call('job-wave-bounded', 1, 150) } catch (error) { bounded = error }
  const boundedMs = Date.now() - boundedStart
  ok('wave.budget_binds',
    bounded?.code === 'keys_busy' && boundedMs < 5000,
    `${bounded?.code || 'kein Fehler'} · ${boundedMs} ms`)

  // 2. Die Welle: drei gleichzeitige Aufrufe, ein Slot je 1200 ms. Nach dem
  //    Aufwachen gewinnt genau einer; die anderen beiden brauchen einen
  //    zweiten und dritten Versuch. Das ist der Fall, den ein einzelner
  //    Warteversuch mit `keys_busy` beendet hat.
  reloadKeys('agnes')
  fillSlot()
  const before = hits.length
  const results = await Promise.allSettled(
    Array.from({ length: 3 }, (_, index) => call(`job-wave-${index + 1}`, 1)),
  )
  const rejected = results.filter((entry) => entry.status === 'rejected')
  ok('wave.all_complete',
    rejected.length === 0,
    rejected.length
      ? rejected.map((entry) => `${entry.reason?.code}:${String(entry.reason?.message || '').slice(0, 60)}`).join(' | ')
      : '3/3 complete')
  ok('wave.one_request_each',
    hits.length - before === 3,
    `${hits.length - before} Requests fuer 3 Jobs`)

  const waitsPerJob = new Map()
  for (const event of await tail(500)) {
    if (event.type !== 'routing.key_wait') continue
    if (!String(event.jobId || '').startsWith('job-wave-')) continue
    waitsPerJob.set(event.jobId, (waitsPerJob.get(event.jobId) || 0) + 1)
  }
  const counts = [...waitsPerJob.values()]
  ok('wave.multi_wait_used',
    counts.some((count) => count >= 2),
    counts.length ? `Warteversuche je Job: ${counts.join(',')}` : 'kein key_wait')
  ok('wave.waits_bounded',
    counts.every((count) => count <= 8),
    `max ${Math.max(0, ...counts)} von 8`)
  // 429 auf der letzten Route: Aufgeben ist keine Option, es gibt keinen
  // Nachfolger. Auf einer Route mit Alternative bleibt es bei einem Versuch.
  const { keyWaitAttempts } = await import('../lib/llm/key-wait.mjs')
  ok('wave.last_route_keeps_waiting',
    keyWaitAttempts({ limitSeen: true, lastRoute: true }) === 8
      && keyWaitAttempts({ limitSeen: true, lastRoute: false }) === 1
      && keyWaitAttempts({ limitSeen: false, lastRoute: false }) === 8,
    `letzte=${keyWaitAttempts({ limitSeen: true, lastRoute: true })} alternative=${keyWaitAttempts({ limitSeen: true })}`)
} finally {
  const { closeDb } = await import('../lib/db.mjs')
  closeDb()
  await new Promise((resolve) => server.close(resolve))
  await rm(TMP, { recursive: true, force: true })
}

if (failed) process.exit(1)
console.log('RPM-Welle gruen (mehrere Warteversuche im Budget, Welle wird fertig)')

