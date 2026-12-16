// Echter E2E-Lauf: echter Daemon, echter Provider, echter Job. Kein Stub.
//
// Aufruf: `npm run test:e2e:live`
//
// Die Keys liegen in den Projekt-Secrets (`Nvidia`, `Agnes`) und werden ueber
// `providerKeys()` gelesen — derselbe Pfad wie der Router, keine Fixture-Keys.
// Ausgegeben wird nur der Name, nie der Wert. Die Belege unter
// `docs/evidence/e2e-live/` tragen maskierte Key-Referenzen (`provider#key#n`).
//
// Der Agnes-Key antwortet live mit HTTP 401 (`Invalid token`). Das ist ein
// Befund ueber den Schluessel, kein Grund zu springen: die Sonde steht im
// Beleg, der echte Job laeuft mit dem Provider, dessen Schluessel traegt.
//
// Ein 401/429 des Jobs ist rot, nicht Skip: Ursache, Statuscode und Retry-Pfad
// stehen im Beleg. Ein Lauf ohne echten Modellaufruf ist kein E2E-Lauf.
import path from 'node:path'
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { getProvider, providerKeys } from '../lib/providers.mjs'
import { resolveEnv } from '../lib/env.mjs'
import { freePort, startDaemon } from './daemon-fixture.mjs'
import { assureOwnDaemon } from './lib/daemon-identity.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.e2e-live')
const EVIDENCE = path.join(ROOT, 'docs', 'evidence', 'e2e-live')
const LIVE_MODEL = 'nvidia/nemotron-3.5-lightning-30b-a3b'
const AGNES_MODELS = ['agnes-2.5-flash', 'agnes-3.0-flash']
const AGNES_URL = 'https://apihub.agnes-ai.com/v1/chat/completions'
const NVIDIA_URL = 'https://integrate.api.nvidia.com/v1/chat/completions'
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

// Maskierung: jeder echte Key-Wert wird ersetzt, bevor irgendetwas auf Platte
// oder stdout landet. Zusaetzlich faengt das Muster typische Token-Formen ab,
// falls ein Provider den Schluessel in eine Fehlermeldung schreibt.
const secrets = []
for (const id of ['nvidia', 'agnes']) {
  for (const [index, key] of providerKeys(getProvider(id)).entries()) {
    if (key) secrets.push({ value: key, label: `${id}#key#${index + 1}` })
  }
}
const mask = (text) => {
  let out = String(text ?? '')
  for (const entry of secrets) out = out.split(entry.value).join(entry.label)
  return out.replace(/(sk-|nvapi-)[A-Za-z0-9_-]{8,}/g, '<maskiert>')
}
const summarise = (value) => mask(typeof value === 'string' ? value : JSON.stringify(value))

const json = async (url, init) => {
  const response = await fetch(url, init)
  const text = await response.text()
  let body = null
  try { body = JSON.parse(text) } catch { body = text }
  return { status: response.status, body }
}
const post = (url, body) => json(url, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body || {}),
})
const waitFor = async (url, timeoutMs = 60000) => {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    // Testaufbau: Fehler absichtlich ignoriert
    try { if ((await fetch(url)).ok) return true } catch {}
    await sleep(150)
  }
  return false
}

// Eine echte Antwort, kein Stub: Status, Modell, Nutzung, Latenz. Der Rohtext
// bleibt auf stdout, damit ein 401 nicht als "Netzfehler" durchgeht.
async function probeProvider({ url, key, model }) {
  const started = Date.now()
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: 'Antworte mit dem einen Wort: bereit' }],
        max_tokens: 24,
      }),
      signal: AbortSignal.timeout(60000),
    })
    const text = await response.text()
    let body = null
    try { body = JSON.parse(text) } catch { body = null }
    return {
      model,
      status: response.status,
      ms: Date.now() - started,
      answered: response.ok ? String(body?.choices?.[0]?.message?.content || '').trim().slice(0, 80) : '',
      usage: body?.usage || null,
      error: response.ok ? null : summarise(body?.error?.message || text).slice(0, 240),
    }
  } catch (error) {
    return { model, status: 0, ms: Date.now() - started, answered: '', usage: null, error: summarise(error.cause?.code || error.message) }
  }
}

await rm(TMP, { recursive: true, force: true })
await mkdir(TMP, { recursive: true })
await mkdir(EVIDENCE, { recursive: true })

const names = {
  Agnes: resolveEnv('Agnes'),
  Nvidia: resolveEnv('Nvidia'),
}
// Geprueft wird ueber denselben Pfad, den der Router faehrt (providerKeys
// ueber alle Schichten), nicht ueber die Alias-Namen in der Prozessumgebung:
// die Aliase stehen nur in der Shell des Betreibers, die Keys selbst in den
// Projekt-Schichten. Ein Lauf ohne Shell-Aliase ist sonst faelschlich rot,
// obwohl jeder echte Call traegt.
const present = {
  Nvidia: providerKeys(getProvider('nvidia')).length > 0,
  Agnes: providerKeys(getProvider('agnes')).length > 0,
}

// Ohne echten Schluessel laeuft kein echter Job. Das ist kein Skip (der sagt
// "Umgebung fehlt, Testaussage bleibt offen") und kein PASS: die Zeile steht
// als `NOT_RUN` mit Grund im Lauf, und `verify.mjs` zaehlt daraus
// `not_run` + `run=incomplete`. Kein Stub, kein Attrappen-Provider.
if (secrets.length === 0) {
  const source = names.Nvidia.source || names.Agnes.source || 'keine'
  console.log(`NOT_RUN  e2eLive — kein Provider-Key (Nvidia/Agnes nirgends gesetzt, Quelle ${source}); test:e2e:live braucht einen echten Schluessel`)
  process.exit(0)
}

ok('e2e_live.secret_names', present.Agnes || present.Nvidia,
  `vorhanden: ${Object.entries(present).filter(([, set]) => set).map(([name]) => name).join(', ') || 'keiner'} · Quelle providerKeys (Router-Schicht)`)

// Agnes zuerst: der Auftrag nennt diesen Provider, und ein 401 ist ein Befund.
const agnesProbes = []
const agnesKeys = providerKeys(getProvider('agnes'))
if (agnesKeys.length > 0) {
  for (const model of AGNES_MODELS) agnesProbes.push(await probeProvider({ url: AGNES_URL, key: agnesKeys[0], model }))
}
ok('e2e_live.agnes_probe', agnesProbes.length > 0,
  agnesProbes.map((entry) => `${entry.model}=HTTP ${entry.status}${entry.error ? ` (${entry.error.slice(0, 60)})` : ''}`).join(' · ') || 'kein Agnes-Key vorhanden')

// Der Job-Provider: der erste, dessen echter Aufruf 200 liefert. Kein Stub.
const liveCandidates = []
for (const [id, url] of [['nvidia', NVIDIA_URL], ['agnes', AGNES_URL]]) {
  const keys = providerKeys(getProvider(id))
  if (keys.length === 0) continue
  const models = id === 'nvidia'
    ? ['nvidia/nemotron-3.5-lightning-30b-a3b']
    : AGNES_MODELS
  const cached = agnesProbes.find((entry) => entry.status === 200)
  liveCandidates.push(...models.map((model) => ({ id, url, key: keys[0], model, cached: id === 'agnes' ? cached : null })))
}
let live = null
for (const candidate of liveCandidates) {
  const probe = candidate.cached || await probeProvider({ url: candidate.url, key: candidate.key, model: candidate.model })
  if (probe.status === 200) { live = { ...candidate, probe }; break }
}
ok('e2e_live.provider_answer', Boolean(live),
  live ? `${live.model} HTTP 200 in ${live.probe.ms} ms` : 'kein Schluessel antwortet mit 200 — Befund, kein Skip')

let daemon = null
let evidencePath = null
const evidence = {
  kind: 'e2e-live',
  date: new Date().toISOString(),
  command: 'npm run test:e2e:live',
  secrets: Object.fromEntries(Object.entries(names).map(([name, entry]) => [name, { present: entry.set, source: entry.source }])),
  // Nur Referenzen, nie Werte: der Beleg nennt jeden benutzten Schluessel als
  // `provider#key#n`, damit ein Leser die Maskierung pruefen kann.
  keyRefs: secrets.map((entry) => entry.label),
  providerProbes: agnesProbes.map((entry) => ({ ...entry, answered: mask(entry.answered), error: mask(entry.error) })),
  live: null,
}
let job = null
let finalJob = null
let traceEvents = []
let latencyMs = 0
let daemonLog = ''

try {
  if (!live) {
    evidence.exit = 1
    evidence.result = 'kein Provider antwortet mit 200'
  } else {
    const port = await freePort()
    daemon = await startDaemon({
      root: ROOT,
      dataDir: TMP,
      name: 'live',
      port,
      env: {
        FACTORY_PROVIDER: live.id,
        // Echte Keys explizit (die Fixture leert Shell-Keys hermetisch).
        NVIDIA_API_KEY: process.env.NVIDIA_API_KEY || '',
        AGNES_API_KEY: process.env.AGNES_API_KEY || '',
        AGNES_API_KEY_2: process.env.AGNES_API_KEY_2 || '',
        FACTORY_MODEL: live.model,
        FACTORY_WORKERS: '1',
        FACTORY_RPM_LIMIT: '100',
        // Loopback ohne Tokenzwang; die DB ist Wegwerf.
        FACTORY_TOKEN: '',
        FACTORY_TOKEN_REQUIRED: '',
        // Keine geerbte Base-URL: der echte Endpunkt aus dem Provider-Katalog gilt.
        FACTORY_BASE_URL: '',
        NVIDIA_BASE_URL: '',
        AGNES_BASE_URL: '',
      },
    })
    await daemon.ready()
    const own = await assureOwnDaemon(daemon.base, daemon.child.pid)
    if (!own.ok) throw new Error(own.reason)

    // Seit S1 ist FACTORY_MODEL nur Praeferenz: ohne Pool-Eintrag routet nichts.
    const seeded = await post(`${daemon.base}/api/config/models`, { provider: live.id, model: live.model, pool: true })
    ok('e2e_live.model_pool', Boolean(seeded.body?.saved), summarise(seeded.body).slice(0, 160))

    const session = await post(`${daemon.base}/api/sessions`, { name: 'E2E Live', project: 'factory' })
    const startedAt = Date.now()
    const created = await post(`${daemon.base}/api/jobs`, {
      role: 'thinker',
      task: 'Ein echter Lauf: Schreibe GENAU den Satz "E2E-Live: der echte Provider hat geantwortet." und liefere danach den Contract der Rolle thinker mit summary, scope, acceptance, evidence (datei:zeile), board {state: done, summary, openTasks: [], knownIssues: [], checked: [orchestrator], handoff}. Keine weiteren Werkzeuge.',
      sessionId: session.body?.id,
      acceptance: 'Die Antwort enthaelt den Satz und einen gueltigen Contract.',
    })
    job = created.body
    // 202 ist der echte Vertrag: der Job ist angenommen und laeuft asynchron.
    ok('e2e_live.job_created', [200, 202].includes(created.status) && Boolean(job?.id), `HTTP ${created.status} ${job?.id || summarise(created.body).slice(0, 120)}`)

    const deadline = Date.now() + 240000
    while (job?.id && Date.now() < deadline) {
      const current = await json(`${daemon.base}/api/jobs/${job.id}`)
      finalJob = current.body
      if (finalJob?.state && !['running', 'queued', 'waiting'].includes(finalJob.state)) break
      await sleep(500)
    }
    latencyMs = Date.now() - startedAt
    ok('e2e_live.job_terminal', finalJob?.state === 'complete' && finalJob?.exit === 0,
      `${finalJob?.state}/${finalJob?.exit} nach ${latencyMs} ms · ${summarise(finalJob?.error || finalJob?.contractError || '').slice(0, 160)}`)

    const trace = await json(`${daemon.base}/api/trace?since=0&limit=5000`)
    traceEvents = (trace.body?.events || []).filter((entry) => entry.jobId === job.id || entry.jobID === job.id)
    const done = traceEvents.filter((entry) => entry.type === 'routing.done')
    const tokens = done.reduce((sum, entry) => sum + (Number(entry.tokens) || 0), 0)
    ok('e2e_live.trace_job', traceEvents.some((entry) => entry.type === 'job.end') && done.length >= 1,
      `${traceEvents.length} Zeilen · Typen ${[...new Set(traceEvents.map((entry) => entry.type))].join(',')}`)
    ok('e2e_live.routing_tokens', done.length >= 1 && tokens > 0,
      `${done.length} routing.done · ${tokens} Tokens · ${done.map((entry) => entry.model || '').filter(Boolean).join(',')}`)

    evidence.live = {
      provider: live.id,
      model: live.model,
      probe: { ...live.probe, answered: mask(live.probe.answered), error: mask(live.probe.error) },
      sessionId: session.body?.id || null,
      jobId: job?.id || null,
      latencyMs,
      state: finalJob?.state || null,
      exit: finalJob?.exit ?? null,
      error: mask(finalJob?.error || finalJob?.contractError || ''),
      tokens,
      routingCalls: done.length,
      job: finalJob ? JSON.parse(mask(JSON.stringify(finalJob))) : null,
      trace: traceEvents.slice(0, 40).map((entry) => JSON.parse(mask(JSON.stringify(entry)))),
    }
  }
} catch (error) {
  failed += 1
  console.log(`FAIL  e2e_live.crash — ${mask(error?.stack || error)}`)
  evidence.crash = mask(error?.message || error)
} finally {
  daemonLog = daemon?.log?.() || ''
  try { await daemon?.stop() } catch (error) { failed += 1; console.log(`FAIL  e2e_live.daemon_clean — ${mask(error.message)}`) }
  daemon = null
}

ok('e2e_live.latency', evidence.live ? evidence.live.latencyMs > 0 : failed > 0,
  evidence.live ? `${evidence.live.latencyMs} ms Submit bis terminal` : 'kein Job, keine Latenz')

// Beleg schreiben und zuruecklesen: eine Datei ohne Key ist die Bedingung.
evidence.exit = failed ? 1 : 0
evidence.daemonLog = mask(daemonLog).slice(-2000)
const stamp = evidence.date.slice(0, 10)
evidencePath = path.join(EVIDENCE, `${stamp}-live.json`)
await writeFile(evidencePath, `${JSON.stringify(evidence, null, 2)}\n`)
const written = await readFile(evidencePath, 'utf8')
const leaked = secrets.filter((entry) => written.includes(entry.value)).map((entry) => entry.label)
const maskedRefs = secrets.filter((entry) => written.includes(entry.label)).map((entry) => entry.label)
ok('e2e_live.evidence_masked', leaked.length === 0 && maskedRefs.length === secrets.length,
  `${path.relative(ROOT, evidencePath)} · maskiert ${maskedRefs.join(',') || 'keine'} · Klartext ${leaked.length}`)
await rm(TMP, { recursive: true, force: true })

console.log(failed
  ? `E2E live: ${failed} Pruefung(en) rot`
  : `E2E live: gruen · Job ${evidence.live?.jobId} · ${evidence.live?.model} · ${evidence.live?.latencyMs} ms · ${evidence.live?.tokens} Tokens`)
process.exit(failed ? 1 : 0)
