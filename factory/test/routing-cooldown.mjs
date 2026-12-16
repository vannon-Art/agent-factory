// A2: Ein gesperrter Key beendet den Versuch nicht. Erst die naechste Route,
// bei erschoepfter Kette genau ein begrenzter Warteversuch, danach der Fehler.
// Der Stub liefert Antworten; der Cooldown kommt aus dem echten Key-Gedaechtnis
// von `observe()`.
import http from 'node:http'
import path from 'node:path'
import { rm, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.routing-cooldown')
await rm(TMP, { recursive: true, force: true })
await mkdir(TMP, { recursive: true })
process.env.FACTORY_DATA_DIR = path.relative(ROOT, TMP)
process.env.FACTORY_DB = path.relative(ROOT, path.join(TMP, 'factory.db'))
process.env.FACTORY_PROVIDER = 'agnes'
process.env.FACTORY_RPM_LIMIT = '100'
process.env.AGNES_API_KEY = 'agnes-cooldown-fixture'
process.env.OPENROUTER_API_KEY = 'openrouter-cooldown-fixture'
// Ein zweiter Key aus einer Entwickler-.env wuerde die Cooldown-Annahme
// aushebeln: der Router nimmt dann den freien Zwilling statt Route zwei.
// Explizit leer gewinnt gegen die Projektdatei (Shell-Semantik in env.mjs).
process.env.AGNES_API_KEY_2 = ''
process.env.OPENROUTER_API_KEY_2 = ''
process.env.AGENT_KEYS = ''
process.env.AGENT_KEYS_FILE = ''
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
  hits.push(url)
  res.writeHead(200, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({
    choices: [{ message: { role: 'assistant', content: `antwort ${url.split('/')[1]}` } }],
    usage: { prompt_tokens: 5, completion_tokens: 5 },
  }))
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const port = server.address().port
process.env.AGNES_BASE_URL = `http://127.0.0.1:${port}/agnes/v1`
process.env.OPENROUTER_BASE_URL = `http://127.0.0.1:${port}/openrouter/v1`

try {
  const { upsertCatalogModel } = await import('../lib/model-catalog.mjs')
  const { getProvider, providerModel, reloadProviders } = await import('../lib/providers.mjs')
  const { observe, pickKey, reloadKeys, keyCount } = await import('../lib/router.mjs')
  const { chat } = await import('../lib/llm.mjs')
  const { tail } = await import('../lib/trace.mjs')

  const hosted = 'agnes-2.5-flash'
  const second = getProvider('openrouter').models[0].id
  upsertCatalogModel('agnes', { model: hosted, pool: true, weight: 1 })
  upsertCatalogModel('openrouter', { model: second, pool: true, weight: 1 })
  reloadProviders()
  reloadKeys('agnes')
  reloadKeys('openrouter')

  const agnesRoute = { providerId: 'agnes', model: providerModel(getProvider('agnes'), hosted, undefined, false) }
  const secondRoute = { providerId: 'openrouter', model: providerModel(getProvider('openrouter'), second, undefined, false) }
  // "Kein Schluessel frei" heisst: alle Schluessel der Route, nicht der erste.
  // Eine Projekt-`.env` kann einen zweiten Key beisteuern; ein Test, der nur
  // Index 0 parkt, prueft dann eine andere Lage als seine Behauptung.
  const cooldown = async (provider) => {
    for (let i = 0; i < keyCount(provider); i += 1) {
      await observe(provider, i, { status: 500, ms: 20, limit: 100 })
    }
  }

  // 1. Zwei Routen, die erste im Cooldown: der Versuch geht weiter, statt zu sterben.
  await cooldown('agnes')
  const before = hits.length
  const advanced = await chat({
    config: { requestTimeoutMs: 5000, keyWaitMs: 200 },
    messages: [{ role: 'user', content: 'ping' }],
    providerId: 'agnes',
    model: hosted,
    routes: [agnesRoute, secondRoute],
    maxSteps: 1,
    limitRpm: 100,
    role: 'editor',
    jobId: 'job-cooldown-advance',
  })
  const advancedHits = hits.slice(before)
  ok('cooldown.advances_to_route_two', advanced.provider === 'openrouter' && advanced.model === second && !advancedHits.some((url) => url.startsWith('/agnes/')), JSON.stringify({ provider: advanced.provider, hits: advancedHits }))

  // 2. Nur eine Route im Cooldown: einmal warten und erneut versuchen.
  await cooldown('agnes')
  const waited = await chat({
    config: { requestTimeoutMs: 5000, keyWaitMs: 3000 },
    messages: [{ role: 'user', content: 'ping' }],
    providerId: 'agnes',
    model: hosted,
    routes: [agnesRoute],
    maxSteps: 1,
    limitRpm: 100,
    role: 'editor',
    jobId: 'job-cooldown-wait',
  })
  ok('cooldown.waits_and_retries', waited.provider === 'agnes' && waited.model === hosted, JSON.stringify({ provider: waited.provider }))
  const waitEvent = (await tail(200)).find((event) => event.type === 'routing.key_wait' && event.jobId === 'job-cooldown-wait')
  ok('cooldown.trace', Boolean(waitEvent) && Number(waitEvent.waitMs) > 0, JSON.stringify(waitEvent || null))

  // 3. Der Warteversuch ist begrenzt: danach entscheidet der Fehler.
  await cooldown('agnes')
  let bounded = null
  try {
    await chat({
      config: { requestTimeoutMs: 5000, keyWaitMs: 100 },
      messages: [{ role: 'user', content: 'ping' }],
      providerId: 'agnes',
      model: hosted,
      routes: [agnesRoute],
      maxSteps: 1,
      limitRpm: 100,
      role: 'editor',
      jobId: 'job-cooldown-bounded',
    })
  } catch (error) {
    bounded = error
  }
  ok('cooldown.bounded', bounded?.code === 'keys_busy' && /gesperrt/.test(String(bounded?.message || '')), JSON.stringify({ code: bounded?.code || null, message: String(bounded?.message || '').slice(0, 80) }))

  // 4. Ein 401 ist eine Sperre, kein 1,5-s-Cooldown. Vorher kam derselbe tote
  //    Schluessel alle 1,5 s wieder (live am 09.12.2026: 364 Leerlauf-Calls auf
  //    zwei Keys mit 100 % 401, Body "Invalid JWT serialization").
  //    Gerechnet wird mit der echten Poolgroesse: eine Projekt-`.env` kann einen
  //    zweiten Key beisteuern, und die Sperre gilt pro Schluessel.
  const poolSize = keyCount('agnes')
  const rejectBody = '{"detail":"Invalid JWT serialization: Missing dot delimiter(s)"}'
  await observe('agnes', 0, { status: 401, ms: 20, limit: 100, body: rejectBody })
  const picks = []
  for (let i = 0; i < poolSize; i += 1) {
    try { picks.push(await pickKey(100, 'agnes')) } catch { break }
  }
  ok('auth.401_blocks_the_key', poolSize > 0 && !picks.includes(0), `picks=${picks.join(',')} von ${poolSize}`)

  // Alle Schluessel abgelehnt: die Ablehnung ist der Fehler (Exit 91), nicht ein
  // volles Fenster (Exit 3). Der Providertext bleibt erhalten.
  for (let i = 0; i < poolSize; i += 1) {
    await observe('agnes', i, { status: 401, ms: 20, limit: 100, body: rejectBody })
  }
  let blocked = null
  try { await pickKey(100, 'agnes') } catch (error) { blocked = error }
  ok('auth.all_rejected_is_key_rejected',
    blocked?.code === 'key_rejected' && blocked?.status === 401 && /Invalid JWT/.test(String(blocked?.message || '')),
    `${blocked?.code} · ${String(blocked?.message || '').slice(0, 60)}`)

  // 5. `reloadKeys` ist der dokumentierte Weg zurueck: ein reparierter Schluessel
  //    ist nach dem Reload wieder waehlbar.
  reloadKeys('agnes')
  let revived = null
  try { revived = await pickKey(100, 'agnes') } catch (error) { revived = error }
  ok('auth.reload_revives_the_key', typeof revived === 'number', `pick=${revived}`)

  // 6. 429 bleibt der Limitpfad: kurzer Cooldown, `keys_busy`, keine Sperre.
  for (let i = 0; i < poolSize; i += 1) {
    await observe('agnes', i, { status: 429, ms: 20, limit: 100 })
  }
  let limited = null
  try { await pickKey(100, 'agnes') } catch (error) { limited = error }
  ok('auth.429_stays_keys_busy', limited?.code === 'keys_busy', `${limited?.code} · ${String(limited?.message || '').slice(0, 50)}`)
} finally {
  const { closeDb } = await import('../lib/db.mjs')
  closeDb()
  await new Promise((resolve) => server.close(resolve))
  await rm(TMP, { recursive: true, force: true })
}

if (failed) process.exit(1)
console.log('Cooldown-Pruefungen gruen (A2: gesperrter Key beendet den Versuch nicht)')
