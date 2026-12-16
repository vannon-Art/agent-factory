// Schluessel und Pool als echte Laeufe: echter Daemon, echter Speicherpfad des
// Panels (`/api/config/key`), echter Job, Stub als Provider. Kein Mock der
// Router-Logik.
//
//   keys.stored_key_chosen     ein gespeicherter Schluessel wird gewaehlt, ohne Umgebungswert
//   keys.env_key_chosen        ein Umgebungsschluessel wird gewaehlt
//   keys.both_sources_two      Umgebung plus gespeichert ergeben zwei Kandidaten
//   keys.dead_key_dropped      ein toter Schluessel faellt raus, der Lauf lebt
//   keys.reserve_is_idle       "Atem 0/5" ist unbenutzt, nicht gesperrt: der Key wird gezogen
//   keys.pin_cross_provider    ein Pin auf ein Pool-Modell eines anderen Providers routet
//   keys.no_pool_reason        der Fehlschlag nennt den Grund (Gewicht 0), nicht "pruefen"
import http from 'node:http'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { mkdirSync, rmSync, mkdtempSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { stripProviderKeys } from './provider-env.mjs'
import { freePort } from './daemon-fixture.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

const contract = (role) => ({
  role,
  status: 'complete',
  summary: `${role} hat den Auftrag beendet.`,
  evidence: ['factory/config.json:1'],
  scope: 'Schluessel- und Pool-Pruefung.',
  acceptance: 'Der Job ist terminal.',
  board: { state: 'idle', summary: 'Fertig.', openTasks: [], knownIssues: [], checked: ['orchestrator'], handoff: 'Keine.' },
})
const block = (body) => `Bericht.\n\nCONTRACT:\n\`\`\`json\n${JSON.stringify(body, null, 2)}\n\`\`\``

// Der Stub kennt tote Schluessel am Ende des Werts: `...DEAD` bekommt 401.
const seen = []
const stub = http.createServer(async (req, res) => {
  let raw = ''
  for await (const chunk of req) raw += chunk
  if (req.method === 'GET' && String(req.url).includes('/models')) {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ data: [{ id: 'muse-ember-1.1:free', object: 'model' }] }))
    return
  }
  let parsed = {}
  try { parsed = JSON.parse(raw) } catch { /* Testaufbau: Fehler absichtlich ignoriert */ }
  const auth = String(req.headers.authorization || '')
  seen.push({ model: parsed.model, key: auth.slice(-4) })
  if (auth.endsWith('DEAD')) {
    res.writeHead(401, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: { message: 'Invalid API key' } }))
    return
  }
  const system = String((parsed.messages || []).find((m) => m.role === 'system')?.content || '')
  const roles = [...system.matchAll(/role="([a-z0-9-]+)"/g)]
  const role = roles.length ? roles[roles.length - 1][1] : 'thinker'
  res.writeHead(200, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({
    id: `keys-stub-${Date.now()}`,
    object: 'chat.completion',
    choices: [{ index: 0, message: { role: 'assistant', content: block(contract(role)) }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 12, completion_tokens: 12 },
  }))
})
await new Promise((resolve, reject) => {
  stub.once('error', reject)
  stub.listen(0, '127.0.0.1', resolve)
})
const stubBase = `http://127.0.0.1:${stub.address().port}/v1`

async function boot({ openrouterKey }) {
  const TMP = path.join(ROOT, 'factory', 'test', '.tmp')
  mkdirSync(TMP, { recursive: true })
  const DIR = mkdtempSync(path.join(TMP, 'pool-keys-'))
  const PORT = await freePort()
  const BASE = `http://127.0.0.1:${PORT}`
  // `stripProviderKeys` ersetzt gestrippte Credentials durch ''. Als
  // Prozessvariable uebergeben bleibt ein leerer Wert eine bewusste Sperre:
  // `keyLayers` liefert dann [] und kein gespeicherter Key erreicht den Pool
  // (keys:0, exit 3). Dieser Test will aber genau die Overlay-Schicht messen,
  // also darf nur eine explizit gesetzte Variable im Kind landen.
  const baseEnv = {}
  for (const [name, value] of Object.entries(stripProviderKeys(process.env))) {
    if (name.endsWith('_API_KEY') && value === '') continue
    baseEnv[name] = value
  }
  const env = {
    ...baseEnv,
    FACTORY_PORT: String(PORT),
    FACTORY_HOST: '127.0.0.1',
    FACTORY_DATA_DIR: DIR,
    FACTORY_DB: path.join(DIR, 'factory.db'),
    // Hermetik gegen die Projekt-.env: `effectiveEnv` mischt sie unter die
    // Prozessumgebung, und ein dort hinterlegter echter Key wuerde als
    // zweiter Kandidat zaehlen (keys:2 statt 1). Die Suite misst genau die
    // Overlay-Schicht, also zeigen Env-Pfad, Projekt-.env und Secrets auf
    // leere Ziele im Testverzeichnis. Ein leerer Prozesswert wuerde die
    // ganze Schicht sperren (`keyLayers` liefert []) und den Overlay-Fall
    // unmoeglich machen — darum der eigene Projekt-Env-Hebel.
    FACTORY_ENV_FILE: path.join(DIR, 'env'),
    FACTORY_PROJECT_ENV_FILE: path.join(DIR, 'project.env'),
    FACTORY_SECRETS_DIR: path.join(DIR, 'secrets'),
    FACTORY_PROVIDER: 'agnes',
    FACTORY_WORKERS: '1',
    FACTORY_RPM_LIMIT: '600',
    FACTORY_HEARTBEAT_MS: '2000',
    AGNES_API_KEY: 'agnes-env-key-AAAA',
    AGNES_BASE_URL: stubBase,
    MISTRAL_API_KEY: 'mistral-env-key-ENV1',
    MISTRAL_BASE_URL: stubBase,
    OPENROUTER_BASE_URL: stubBase,
    // OpenRouter ist aktiv: `/api/routing` zeigt damit genau den Pool, den die
    // Faelle messen. Die Template-Auswahl fuellt alle Provider mit pool=1;
    // `onlyPool()` pausiert, was ein Fall nicht braucht.
    FACTORY_PROVIDER: 'openrouter',
  }
  for (const key of Object.keys(env)) if (/_BASE_URL$/.test(key) && !['AGNES_BASE_URL', 'MISTRAL_BASE_URL', 'OPENROUTER_BASE_URL'].includes(key)) delete env[key]
  if (openrouterKey) env.OPENROUTER_API_KEY = openrouterKey
  delete env.FACTORY_MODEL
  delete env.FACTORY_ROUTE_STRATEGY

  let log = ''
  const child = spawn(process.execPath, [path.join(ROOT, 'factory', 'server.mjs')], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] })
  child.stdout.on('data', (chunk) => { log += chunk })
  child.stderr.on('data', (chunk) => { log += chunk })

  const json = async (route, options = {}) => {
    const response = await fetch(`${BASE}${route}`, { ...options, headers: { 'Content-Type': 'application/json', ...(options.headers || {}) } })
    const text = await response.text()
    let data = null
    try { data = text ? JSON.parse(text) : null } catch { data = text }
    return { status: response.status, data }
  }
  const post = (route, body) => json(route, { method: 'POST', body: JSON.stringify(body) })

  for (let i = 0; i < 200; i += 1) {
    try { if ((await fetch(`${BASE}/api/health`)).ok) break } catch { /* Testaufbau: Fehler absichtlich ignoriert */ }
    if (i === 199) throw new Error(`Daemon nicht bereit: ${log.slice(-600)}`)
    await sleep(150)
  }

  const runJob = async ({ role = 'thinker', task, model }) => {
    const created = await post('/api/jobs', { role, task, ...(model ? { model } : {}) })
    if (!created.data?.id) return { enqueue: created.status, job: created.data }
    let job = null
    for (let i = 0; i < 400; i += 1) {
      job = (await json(`/api/jobs/${created.data.id}`)).data
      if (!['running', 'queued', 'waiting'].includes(job?.state)) break
      await sleep(100)
    }
    const db = new DatabaseSync(path.join(DIR, 'factory.db'))
    let trace = []
    try {
      trace = db.prepare("SELECT type, data FROM events WHERE data LIKE ? ORDER BY seq").all(`%"jobId":"${created.data.id}"%`)
        .map((row) => { let data = {}; try { data = JSON.parse(row.data) } catch { /* Testaufbau */ } return { type: row.type, ...data } })
    } finally { db.close() }
    return { enqueue: created.status, job, trace }
  }

  const routing = async () => (await json('/api/routing')).data
  // Nur diese Modelle bleiben im Pool. Alles andere wird auf Gewicht 0
  // gepausiert: sonst gewinnt der aktive Provider ueber die Template-Auswahl,
  // und der Fall misst die falsche Route. Eintraege, die schon im Zielzustand
  // sind (pool=true und Zielgewicht), werden nicht erneut gepostet: der
  // Endzustand ist derselbe, nur ohne die ~55 No-op-Posts der Folgeaufrufe
  // (jeder POST kostet den Daemon ~300 ms; gemessen 14.12.2026).
  const onlyPool = async (keep) => {
    const pool = (await json('/api/pool')).data
    const keepSet = new Set(keep.map((entry) => `${entry.provider}::${entry.model}`))
    for (const entry of pool?.models || []) {
      const wanted = keepSet.has(`${entry.provider}::${entry.model}`)
      const wantedWeight = wanted ? 1 : 0
      const inPool = entry.pool === true || entry.pool === 1
      if (inPool && Number(entry.weight) === wantedWeight) continue
      await post('/api/config/models', { provider: entry.provider, model: entry.model, pool: true, weight: wantedWeight })
    }
    return keep.length
  }
  const stop = async () => {
    child.kill('SIGTERM')
    await sleep(800)
    try { child.kill('SIGKILL') } catch { /* Testaufbau: Fehler absichtlich ignoriert */ }
    rmSync(DIR, { recursive: true, force: true })
  }
  return { BASE, post, json, runJob, routing, onlyPool, stop }
}

try {
  // --- Daemon ohne OPENROUTER_API_KEY in der Umgebung ---------------------
  const a = await boot({ openrouterKey: '' })

  // 1: Gespeicherter Schluessel, kein Umgebungswert, nur OpenRouter im Pool.
  await a.onlyPool([{ provider: 'openrouter', model: 'muse-ember-1.1:free' }])
  const saved = await a.post('/api/config/key', { name: 'OPENROUTER_API_KEY', value: 'sk-or-saved-key-SAVE' })
  const modelSaved = await a.post('/api/config/models', { provider: 'openrouter', model: 'muse-ember-1.1:free', pool: true, weight: 1 })
  const providersBefore = (await a.json('/api/providers')).data
  const openrouterKeys = (providersBefore?.providers || []).find((p) => p.id === 'openrouter')?.keyCount
  const job1 = await a.runJob({ task: 'K-1: pruefe den gespeicherten Schluessel.' })
  ok('keys.stored_key_chosen',
    saved.data?.saved === true && modelSaved.data?.saved === true && openrouterKeys === 1 &&
      job1.job?.state === 'complete' && job1.job?.provider === 'openrouter' && seen.some((entry) => entry.key === 'SAVE'),
    JSON.stringify({ gespeichert: saved.data?.saved, keys: openrouterKeys, provider: job1.job?.provider, exit: job1.job?.exit, ruf: seen.slice(-1) }))

  // 2: Umgebungsschluessel wird gewaehlt (Mistral ist nur als Umgebung da).
  await a.onlyPool([{ provider: 'mistral', model: 'mistral-large-latest' }])
  const job2 = await a.runJob({ task: 'K-2: pruefe den Umgebungsschluessel.' })
  ok('keys.env_key_chosen',
    job2.job?.state === 'complete' && job2.job?.provider === 'mistral' && seen.some((entry) => entry.key === 'ENV1'),
    JSON.stringify({ provider: job2.job?.provider, exit: job2.job?.exit, ruf: seen.slice(-1) }))

  // 3: Toter Schluessel faellt raus, der Lauf lebt. Key 0 ist tot.
  await a.onlyPool([{ provider: 'openrouter', model: 'muse-ember-1.1:free' }])
  const twoKeys = await a.post('/api/config/key', { name: 'OPENROUTER_API_KEY', value: 'sk-or-dead-key-DEAD,sk-or-live-key-LIVE' })
  const job3 = await a.runJob({ task: 'K-3: pruefe den toten Schluessel.' })
  const rotation = job3.trace.find((event) => event.type === 'routing.rotation')
  const pickAfterRotation = job3.trace.filter((event) => event.type === 'routing.pick')
  ok('keys.dead_key_dropped',
    twoKeys.data?.saved === true && job3.job?.state === 'complete' && job3.job?.exit === 0 &&
      rotation?.status === 401 && pickAfterRotation.length >= 2 && seen.some((entry) => entry.key === 'LIVE'),
    JSON.stringify({ exit: job3.job?.exit, rotation: rotation?.status, picks: pickAfterRotation.length, error: job3.job?.contractError || null }))

  // 4: Reserve heisst unbenutzt. Zwei gesunde Keys, zwei Jobs: beide werden gezogen.
  await a.post('/api/config/key', { name: 'OPENROUTER_API_KEY', value: 'sk-or-key-one-ONE1,sk-or-key-two-TWO2' })
  const snapBefore = await a.routing()
  const job4 = await a.runJob({ task: 'K-4: ziehe beide Schluessel.' })
  const job5 = await a.runJob({ task: 'K-5: ziehe beide Schluessel erneut.' })
  const snapAfter = await a.routing()
  const drawn = snapAfter?.keys?.filter((key) => key.rpm > 0).length || 0
  ok('keys.reserve_is_idle',
    snapBefore?.keys?.length === 2 && job4.job?.exit === 0 && job5.job?.exit === 0 && drawn === 2 &&
      snapAfter.keys.every((key) => key.safeRpm >= 5 && key.phase === 'active'),
    JSON.stringify({ keys: snapBefore?.keys?.length, gezogen: drawn, atem: (snapAfter?.keys || []).map((key) => `${key.rpm}/${key.safeRpm}:${key.phase}`) }))

  // 5: Pin auf ein Pool-Modell eines anderen Providers. OpenRouter ist aktiv,
  // der Pin liegt bei Agnes — vorher endete das mit "kein routbares
  // Pool-Modell", obwohl das Modell Gewicht 1 und einen Key hatte.
  await a.post('/api/config/key', { name: 'OPENROUTER_API_KEY', value: 'sk-or-pin-key-PIN1' })
  await a.onlyPool([{ provider: 'openrouter', model: 'muse-ember-1.1:free' }, { provider: 'agnes', model: 'agnes-2.5-flash' }])
  const job6 = await a.runJob({ task: 'K-6: Pin ueber Provider-Grenze.', model: 'agnes-2.5-flash' })
  const route6 = job6.trace.find((event) => event.type === 'routing.model')
  ok('keys.pin_cross_provider',
    job6.enqueue === 202 && job6.job?.state === 'complete' && job6.job?.provider === 'agnes' && route6?.model === 'agnes-2.5-flash',
    JSON.stringify({ enqueue: job6.enqueue, provider: job6.job?.provider, modell: route6?.model, exit: job6.job?.exit, fehler: String(job6.job?.contractError || '').slice(0, 120) }))

  // 6: Der Fehlschlag nennt den Grund. Gewicht 0 heisst pausiert.
  await a.post('/api/config/models', { provider: 'openrouter', model: 'muse-ember-1.1:free', pool: true, weight: 0 })
  const job7 = await a.runJob({ task: 'K-7: Pin auf ein pausiertes Modell.', model: 'muse-ember-1.1:free' })
  const noPool = (job7.trace || []).find((event) => event.type === 'routing.no_pool_model')
  const meldung = String(noPool?.detail || job7.job?.contractError || '')
  ok('keys.no_pool_reason',
    job7.job?.exit === 94 && noPool?.grund === 'pin_paused' && /Gewicht 0/.test(meldung) && /muse-ember-1\.1:free/.test(meldung),
    JSON.stringify({ exit: job7.job?.exit, grund: noPool?.grund, meldung: meldung.slice(0, 160) }))
  await a.stop()

  // --- Daemon MIT Umgebungsschluessel plus gespeichertem Schluessel --------
  const b = await boot({ openrouterKey: 'sk-or-env-key-ENV2' })
  await b.onlyPool([{ provider: 'openrouter', model: 'muse-ember-1.1:free' }])
  await b.post('/api/config/models', { provider: 'openrouter', model: 'muse-ember-1.1:free', pool: true, weight: 1 })
  const addKey = await b.post('/api/config/key', { name: 'OPENROUTER_API_KEY', value: 'sk-or-env-key-ENV2,sk-or-saved-key-SAVE' })
  const snap = await b.routing()
  const before = seen.length
  const job8 = await b.runJob({ task: 'K-8: zwei Quellen, zwei Kandidaten.' })
  const job9 = await b.runJob({ task: 'K-9: zwei Quellen, zwei Kandidaten erneut.' })
  const tails = new Set(seen.slice(before).map((entry) => entry.key))
  ok('keys.both_sources_two',
    addKey.data?.saved === true && snap?.keys?.length === 2 && job8.job?.exit === 0 && job9.job?.exit === 0 &&
      tails.has('ENV2') && tails.has('SAVE'),
    JSON.stringify({ keys: snap?.keys?.length, tails: [...tails], job8: `${job8.job?.state}/${job8.job?.exit} ${String(job8.job?.contractError || '').slice(0, 100)}`, job9: `${job9.job?.state}/${job9.job?.exit}`, ruf: seen.slice(before) }))
  await b.stop()
} catch (error) {
  failed += 1
  console.error(`FAIL  keys.lauf — ${error.stack || error.message}`)
} finally {
  stub.close()
}

if (failed) {
  console.error(`${failed} Schluessel-Pruefung(en) rot`)
  process.exit(1)
}
console.log('Schluessel-Pruefungen gruen')
