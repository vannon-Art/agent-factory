// S1: Eine Rangfolge. `chooseRoute()` liefert die vollstaendige Kette, `chat()`
// arbeitet sie der Reihe nach ab. Der Fallback ist damit der zweitgerankte
// Kandidat - nicht das Modell mit dem hoechsten Rohgewicht, nicht der naechste
// Eintrag einer statischen Providerliste. Kein Netz, keine echten Keys: der
// Provider ist ein lokaler Stub, der auf der ersten Route absichtlich 500 sagt.
import http from 'node:http'
import path from 'node:path'
import { rm, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { rmWithRetry } from './cleanup.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.routing-fallback')
await rm(TMP, { recursive: true, force: true })
await mkdir(TMP, { recursive: true })
process.env.FACTORY_DATA_DIR = path.relative(ROOT, TMP)
process.env.FACTORY_DB = path.relative(ROOT, path.join(TMP, 'factory.db'))
process.env.FACTORY_PROVIDER = 'agnes'
process.env.AGNES_API_KEY = 'agnes-fallback-fixture'
process.env.OPENROUTER_API_KEY = 'openrouter-fallback-fixture'
delete process.env.FACTORY_MODEL
delete process.env.FACTORY_BASE_URL
delete process.env.FACTORY_ROUTE_STRATEGY

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

const calls = []
const server = http.createServer((req, res) => {
  calls.push({ url: String(req.url || ''), auth: String(req.headers.authorization || '') })
  // Route 1 (Agnes) ist absichtlich kaputt: ein 5xx ist ein Providerfehler,
  // kein Modellurteil, und muss sofort auf die naechste Route eskalieren.
  if (String(req.url || '').startsWith('/agnes/')) {
    res.writeHead(500, { 'Content-Type': 'text/plain' })
    res.end('provider kaputt')
    return
  }
  res.writeHead(200, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({
    choices: [{ message: { role: 'assistant', content: 'antwort von route zwei' } }],
    usage: { prompt_tokens: 10, completion_tokens: 5 },
  }))
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const port = server.address().port
process.env.AGNES_BASE_URL = `http://127.0.0.1:${port}/agnes/v1`
process.env.OPENROUTER_BASE_URL = `http://127.0.0.1:${port}/openrouter/v1`

try {
  const { upsertCatalogModel } = await import('../lib/model-catalog.mjs')
  const { getProvider, reloadProviders } = await import('../lib/providers.mjs')
  const { reloadKeys } = await import('../lib/router.mjs')
  const { chooseRoute, refreshModelScore } = await import('../lib/model-router.mjs')
  const { classifyTask } = await import('../lib/routing-policy.mjs')
  const { run: seedRun } = await import('../lib/db.mjs')
  const llm = await import('../lib/llm.mjs')

  const good = 'agnes-2.5-flash'
  const heavy = getProvider('openrouter').models[0].id
  // Gewicht 1 gegen Gewicht 10: die Praeferenz ist absichtlich gegen die
  // gelernte Leistung gestellt, damit die Rangfolge etwas zu beweisen hat.
  upsertCatalogModel('agnes', { model: good, pool: true, weight: 1 })
  for (const model of getProvider('agnes').models) {
    if (model.id !== good) upsertCatalogModel('agnes', { model: model.id, weight: 0 })
  }
  upsertCatalogModel('openrouter', { model: heavy, pool: true, weight: 10 })
  reloadProviders()
  reloadKeys('agnes')
  reloadKeys('openrouter')

  // Echte Job-Zeilen + Ledger-Pfad statt EMA-Seeding (Audit).
  const seedOutcome = (id, provider, modelId, valid, ms, tokens) => {
    const t0 = '2026-12-13T10:00:00.000Z'
    const t1 = new Date(Date.parse(t0) + ms).toISOString()
    seedRun(
      `INSERT INTO jobs(id, role, task, state, status, exit, provider, model, started_at, finished_at, usage, created_at)
       VALUES (?, 'editor', 'implement', 'complete', ?, ?, ?, ?, ?, ?, ?, ?)`,
      id, valid ? 'complete' : 'invalid_contract', valid ? 0 : 95, provider, modelId, t0, t1,
      JSON.stringify({ prompt_tokens: tokens, completion_tokens: 0 }), t0,
    )
  }
  seedOutcome('job-fb-agnes-1', 'agnes', good, true, 200, 400)
  seedOutcome('job-fb-agnes-2', 'agnes', good, true, 200, 400)
  seedOutcome('job-fb-openrouter', 'openrouter', heavy, false, 60000, 24000)
  const fbScope = classifyTask('editor', 'implement')
  refreshModelScore({ scope: fbScope, provider: 'agnes', model: good })
  refreshModelScore({ scope: fbScope, provider: 'openrouter', model: heavy })

  const selection = chooseRoute({ role: 'editor', task: 'implement', contextBytes: 0, config: {} })
  const queue = selection?.routes || []
  ok('fallback.router_queue', queue.length === 2, JSON.stringify(queue.map((route) => `${route.providerId}/${route.model.id}`)))
  ok('fallback.ranked_first', queue[0]?.providerId === 'agnes' && queue[0]?.model.id === good && queue[0]?.model.weight === 1, JSON.stringify(queue[0] && { provider: queue[0].providerId, model: queue[0].model.id, weight: queue[0].model.weight }))
  ok('fallback.raw_weight_loses', queue[1]?.providerId === 'openrouter' && queue[1]?.model.id === heavy && queue[1]?.model.weight === 10, JSON.stringify(queue[1] && { provider: queue[1].providerId, model: queue[1].model.id, weight: queue[1].model.weight }))

  const response = await llm.chat({
    config: { requestTimeoutMs: 5000 },
    messages: [{ role: 'user', content: 'ping' }],
    providerId: 'agnes',
    model: good,
    routes: queue,
    maxSteps: 1,
    limitRpm: 100,
    role: 'editor',
    jobId: 'job-s1-fallback',
  })
  ok('fallback.executes_second_ranked', response.provider === 'openrouter' && response.model === heavy, JSON.stringify({ provider: response.provider, model: response.model, fallbacks: response.fallbacks }))
  ok('fallback.single_selector', typeof llm.routeOptions === 'undefined', 'llm.mjs exportiert keine zweite Auswahl')
  ok('fallback.order_observed', calls.length === 2 && calls[0].url.startsWith('/agnes/') && calls[1].url.startsWith('/openrouter/'), JSON.stringify(calls.map((call) => call.url)))
} finally {
  const { closeDb } = await import('../lib/db.mjs')
  closeDb()
  await new Promise((resolve) => server.close(resolve))
  // Windows haelt die SQLite-Datei nach `close()` kurz fest: ein einzelnes
  // `rm` machte aus dem gruenen Lauf einen EBUSY-Absturz im `finally`.
  await rmWithRetry(TMP)
}

if (failed) process.exit(1)
console.log('Routing-Fallback-Pruefungen gruen (S1: eine Rangfolge)')
