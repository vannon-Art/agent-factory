// S2: Keylose Provider (auth: 'none') sind gleichberechtigte Kandidaten - im
// Scan, in der Rangfolge und im Ausfuehrungspfad. Der lokale Endpunkt ist der
// Stub; ein Provider ohne Key und ohne `auth: none` bleibt draussen.
import http from 'node:http'
import path from 'node:path'
import { rm, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { rmWithRetry } from './cleanup.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.routing-keyless')
await rm(TMP, { recursive: true, force: true })
await mkdir(TMP, { recursive: true })
process.env.FACTORY_DATA_DIR = path.relative(ROOT, TMP)
process.env.FACTORY_DB = path.relative(ROOT, path.join(TMP, 'factory.db'))
process.env.FACTORY_PROVIDER = 'agnes'
process.env.FACTORY_RPM_LIMIT = '100'
process.env.AGNES_API_KEY = 'agnes-keyless-fixture'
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

const hits = []
const server = http.createServer((req, res) => {
  const url = String(req.url || '')
  hits.push({ url, auth: req.headers.authorization ?? null })
  if (url.startsWith('/agnes/')) {
    res.writeHead(500, { 'Content-Type': 'text/plain' })
    res.end('provider kaputt')
    return
  }
  res.writeHead(200, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({
    choices: [{ message: { role: 'assistant', content: 'antwort vom lokalen modell' } }],
    usage: { prompt_tokens: 5, completion_tokens: 5 },
  }))
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const port = server.address().port
process.env.AGNES_BASE_URL = `http://127.0.0.1:${port}/agnes/v1`
process.env.OLLAMA_BASE_URL = `http://127.0.0.1:${port}/ollama/v1`

try {
  const { upsertCatalogModel } = await import('../lib/model-catalog.mjs')
  const { getProvider, reloadProviders, routableProvider } = await import('../lib/providers.mjs')
  const { reloadKeys } = await import('../lib/router.mjs')
  const { chooseRoute } = await import('../lib/model-router.mjs')
  const { chat } = await import('../lib/llm.mjs')

  // `gpt-oss:20b` steht im Template mit 4096 Kontext. Die 16-kB-Reserve ist
  // Produktregel, also ist dieses Modell im Spread-Scan zu Recht kein
  // Kandidat — ein Test darauf waere ein Test der Reserve, nicht der
  // Keylosigkeit. Ein lokales Modell mit belegtem 32k-Fenster ist der
  // realistische keylose Kandidat.
  const local = 'qwen3:32b'
  const hosted = 'agnes-2.5-flash'
  upsertCatalogModel('ollama', { model: local, pool: true, weight: 1, contextWindow: 32768, maxOutputTokens: 4096 })
  // Agnes traegt seine Template-Modelle von Haus aus im Pool. Der Fall misst
  // den keylosen Pfad; bliebe der gehostete Pool drin, gewaenne er die
  // Rangfolge und der Stub zeigte nur, dass ein 500er nicht faellt.
  for (const model of getProvider('agnes').models) {
    upsertCatalogModel('agnes', { model: model.id, pool: false })
  }
  reloadProviders()
  reloadKeys('agnes')
  reloadKeys('ollama')

  // Eine Regel fuer Discovery und Ausfuehrung: keylos ist routbar, keylos ohne
  // Key-Pflicht ist kein Kandidat.
  ok('keyless.routable_gate', routableProvider(getProvider('ollama')) === true && routableProvider(getProvider('mistral')) === false, JSON.stringify({ ollama: routableProvider(getProvider('ollama')), mistral: routableProvider(getProvider('mistral')) }))

  const selection = chooseRoute({ role: 'editor', task: 'implement', contextBytes: 0, config: {} })
  const queue = selection?.routes || []
  ok('keyless.in_scan', queue.some((route) => route.providerId === 'ollama' && route.model.id === local), JSON.stringify(queue.map((route) => `${route.providerId}/${route.model.id}`)))

  const response = await chat({
    config: { requestTimeoutMs: 5000 },
    messages: [{ role: 'user', content: 'ping' }],
    providerId: selection?.providerId || 'agnes',
    model: selection?.model?.id || hosted,
    routes: queue,
    maxSteps: 1,
    limitRpm: 100,
    role: 'editor',
    jobId: 'job-keyless-spread',
  })
  ok('keyless.executes', response.provider === 'ollama' && response.model === local, JSON.stringify({ provider: response.provider, model: response.model }))
  const localHit = hits.find((hit) => hit.url.startsWith('/ollama/'))
  ok('keyless.no_auth_header', Boolean(localHit) && localHit.auth === null, JSON.stringify(localHit || null))

  // Ein keyloser Pin laeuft ohne Router-Liste ueber dieselbe Regel.
  const pinned = await chat({
    config: { requestTimeoutMs: 5000 },
    messages: [{ role: 'user', content: 'ping' }],
    providerId: 'ollama',
    model: local,
    maxSteps: 1,
    limitRpm: 100,
    role: 'editor',
    jobId: 'job-keyless-pinned',
  })
  ok('keyless.pinned_route', pinned.provider === 'ollama' && pinned.model === local, JSON.stringify({ provider: pinned.provider, model: pinned.model }))

  // Die Gegenprobe zum Gate: ein Pin auf einen Provider ohne Key ist ein
  // lauter Fehler (Code no_key, im Daemon Exit 3), kein stiller Fremdaufruf.
  let loud = null
  try {
    await chat({
      config: { requestTimeoutMs: 5000 },
      messages: [{ role: 'user', content: 'ping' }],
      providerId: 'mistral',
      model: 'mistral-large-latest',
      maxSteps: 1,
      limitRpm: 100,
      role: 'editor',
      jobId: 'job-keyless-nokey',
    })
  } catch (error) {
    loud = error
  }
  ok('keyless.no_key_is_loud', loud?.code === 'no_key', JSON.stringify({ code: loud?.code || null, message: String(loud?.message || '').slice(0, 60) }))

  // Gleiche Rechte heisst nicht automatisch im Pool: Gewicht 0 pausiert auch
  // den keylosen Kandidaten.
  upsertCatalogModel('ollama', { model: local, weight: 0 })
  reloadProviders()
  const paused = chooseRoute({ role: 'editor', task: 'implement', contextBytes: 0, config: {} })
  ok('keyless.pool_still_decides', !(paused?.routes || []).some((route) => route.providerId === 'ollama'), JSON.stringify((paused?.routes || []).map((route) => `${route.providerId}/${route.model.id}`)))
} finally {
  const { closeDb } = await import('../lib/db.mjs')
  closeDb()
  await new Promise((resolve) => server.close(resolve))
  await rmWithRetry(TMP)
}

if (failed) process.exit(1)
console.log('Keyless-Pruefungen gruen (S2: keylos ist gleichberechtigt)')
