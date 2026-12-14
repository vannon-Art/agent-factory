// Reallauf-Benchmark: echter Daemon, echter Provider, begrenzter Auftrag.
//
// Kommando:
//   npm run benchmark:live -- --port 7840 --run n1
//   npm run benchmark:live -- --root /pfad/zum/altstand --port 7850 --run b1
// Umgebung: Provider-Key als Deployment-Secret (`Nvidia`/`Agnes`) oder
//   NVIDIA_API_KEY; kein zweiter Ausfuehrungspfad, der Daemon bleibt der Pfad.
// Auftrag: Rolle team-lead. Ein fertiger Kind-Job (editor) wird vor dem Start
//   als Fixture in dieselbe DB gelegt; der Manager liest drei echte Runtime-
//   Dateien, ruft read_job_result ab und liefert ohne Delegation einen Contract. Modell,
//   Limits und Task sind in beiden Varianten identisch (3aa68d5 als Basisstand).
//   Handoff wird separat in `factory/test/stage-runtime.mjs` gemessen.
// Messung: Gesamtdauer Submit->terminal, Tokens aus routing.done, stage.timing
//   (nur neuer Stand), Job-/Session-Korrelation, SSE/Replay ueber
//   /api/events mit Last-Event-ID bis job.end. Temp-DB bleibt im Log-Pfad.
import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, openSync } from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { config } from './lib/store.mjs'
const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i > -1 ? process.argv[i + 1] : fallback }
const ROOT = path.resolve(arg('--root', path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')))
const PORT = Number(arg('--port', '7840'))
const RUN = arg('--run', 'live')
const PROVIDER = arg('--provider', config.optimization.measurement.provider)
const MODEL = arg('--model', config.optimization.measurement.model)
const PROFILE = config.optimizationProfile
const TIMEOUT_MS = Number(arg('--timeout', String(config.optimization.measurement.timeoutMs))) || config.optimization.measurement.timeoutMs
const CONTEXT_NOTES = Math.max(1, Number(config.optimization.measurement.contextNotes) || 28)
const NOTE_BYTES = Math.max(200, Number(config.optimization.measurement.noteBytes) || 820)
const REPETITION_TAG = RUN.split('-').at(-1).match(/[0-9]+/)?.[0] || '1'
const REQUIRED_FILES = Object.freeze([
  'factory/lib/atomizer/config.mjs',
  'factory/lib/weighting.mjs',
  'factory/lib/compression/levels.mjs',
])
const MAX_PROVIDER_CALLS = Math.trunc(Number(config.optimization.measurement.maxProviderCalls))
const MAX_OUTPUT_TOKENS = Math.trunc(Number(config.optimization.measurement.runtimeMaxOutputTokens))
const REQUEST_TIMEOUT_MS = Math.trunc(Number(config.optimization.measurement.requestTimeoutMs))
const TMP = mkdtempSync(path.join(os.tmpdir(), 'factory-live-'))
const DB = path.join(TMP, 'factory.db')
const base = `http://127.0.0.1:${PORT}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const env = { ...process.env, FACTORY_PORT: String(PORT), FACTORY_DB: DB, FACTORY_DATA_DIR: TMP, FACTORY_WORKERS: '1', FACTORY_WORKSPACES: `live=${ROOT}|rw`, FACTORY_MODEL: MODEL, FACTORY_PROVIDER: PROVIDER, FACTORY_OPTIMIZATION_PROFILE: PROFILE }
const daemon = (suffix) => spawn(process.execPath, [path.join(ROOT, 'factory', 'server.mjs')], { cwd: ROOT, env, stdio: ['ignore', openSync(path.join(TMP, 'daemon-' + suffix + '.log'), 'w'), openSync(path.join(TMP, 'daemon-' + suffix + '.err'), 'w')] })
// Sonde: der Daemon antwortet erst spaeter; ein Netzfehler ist bis zum Timeout normal.
const up = async () => { for (let i = 0; i < 100; i += 1) { try { if ((await fetch(base + '/api/health')).ok) return true } catch {}; await sleep(100) } return false }
let child = daemon('init')
// Aufraeumen beim Beenden: SIGKILL auf einen toten Prozess ist kein Fehler.
try { if (!(await up())) throw new Error('init daemon not up') } finally { child.kill('SIGTERM'); await sleep(400); try { child.kill('SIGKILL') } catch {} }
process.env.FACTORY_DB = DB; process.env.FACTORY_DATA_DIR = TMP; process.env.FACTORY_WORKSPACES = `live=${ROOT}|rw`
const { run } = await import(pathToFileURL(path.join(ROOT, 'factory', 'lib', 'db.mjs')).href)
const { createSession, recordSessionNote } = await import(pathToFileURL(path.join(ROOT, 'factory', 'lib', 'session-repo.mjs')).href)
const now = new Date().toISOString()
run("INSERT OR REPLACE INTO provider_models(provider, model, source, context_window, max_output_tokens, free, weight, pool, enabled, stale, fetched_at) VALUES (?,?,'benchmark',NULL,?,0,1,1,1,0,?)", PROVIDER, MODEL, MAX_OUTPUT_TOKENS, now)
const session = createSession({ name: 'Runtime Calibration ' + REPETITION_TAG, project: 'factory', workspace: 'live' })
// Same marker for both profiles in a pair; F-<number> is also an anchor that
// the deterministic evidence sieve must carry through turn compression.
const sentinel = `F-${REPETITION_TAG}`
for (let index = 0; index < CONTEXT_NOTES; index += 1) {
  const important = index === CONTEXT_NOTES - 1
  const padding = 'Historischer Kontext ohne Bezug zur aktuellen Aufgabe. '.repeat(Math.ceil(NOTE_BYTES / 55))
  const summary = important
    ? `Hoch gewichteter, verifizierter Benchmark-Fund: ${sentinel}. ${padding}`
    : `Historische Notiz ${index}: niedrige Relevanz fuer den aktuellen Auftrag. ${padding}`
  recordSessionNote({
    sessionId: session.id, role: 'researcher',
    contract: { summary, evidence: [`factory/lib/status.mjs:${index + 1}`] },
    status: 'complete', weight: important ? 0.99 : 0.2,
    trust: important ? 0.99 : 0.2,
    source: `benchmark-context:${PROFILE}:${index}`, revision: index,
  })
}
const parent = 'live-parent-' + RUN
const childId = 'live-child-' + REPETITION_TAG
const childContract = JSON.stringify({ role: 'editor', status: 'complete', summary: 'Datei gelesen', evidence: ['factory/lib/status.mjs:1'], scope: 'Datei lesen', acceptance: 'gelesen' })
run("INSERT INTO jobs(id, role, task, state, created_at, finished_at, session_id, parent_id, workspace, contract, exit) VALUES (?, 'editor', 'Kind: Datei lesen', 'done', ?, ?, ?, ?, 'live', ?, 0)", childId, now, now, session.id, parent, childContract)
run("INSERT INTO jobs(id, role, task, state, created_at, session_id, workspace, model) VALUES (?, 'team-lead', ?, 'queued', ?, ?, 'live', ?)", parent, `Der Kind-Job ${childId} ist bereits fertig und hat factory/lib/status.mjs gelesen. Lies zusaetzlich genau diese drei Dateien mit je einem read_file-Aufruf: ${REQUIRED_FILES.join(', ')}. Lies den Kind-Job genau einmal mit read_job_result. Lies den hoch gewichteten, verifizierten Benchmark-Fund aus dem Session-Kontext und uebernimm dessen Sentinel exakt in summary. Nutze ausschliesslich diese vier Werkzeugaufrufe, delegiere nicht und liefere danach den vollstaendigen Contract der Rolle team-lead mit einer belegten Aussage und einer evidence-Angabe datei:zeile fuer JEDE der drei gelesenen Dateien, board {state: done, summary, openTasks: [], knownIssues: [], checked: [orchestrator], handoff}.`, now, session.id, MODEL)
const t0 = Date.now()
child = daemon('run')
const out = { run: RUN, profile: PROFILE, provider: PROVIDER, model: MODEL, root: ROOT, db: DB, id: parent, sessionId: session.id, contextNotes: CONTEXT_NOTES, sessionContextBudgetBytes: config.optimization.context.sessionContextBytes, maxOutputTokens: MAX_OUTPUT_TOKENS, requestTimeoutMs: REQUEST_TIMEOUT_MS }
try {
  if (!(await up())) throw new Error('daemon not up')
  let job = null
  let budgetStopped = false
  let polls = 0
  for (let i = 0; i < Math.ceil(TIMEOUT_MS / 150); i += 1) {
    const r = await fetch(`${base}/api/jobs/${parent}`); job = r.ok ? await r.json() : null
    if (job?.state && !['running', 'queued', 'waiting'].includes(job.state)) break
    polls += 1
    // Der Deckel zaehlt routing.pick, also begonnene Provider-Calls, nicht nur
    // erfolgreiche Antworten. Ein laufender HTTP-Call wird nicht abgeschnitten;
    // nach Erreichen des Limits wird der Job vor dem naechsten Call abgebrochen.
    if (polls % 2 === 0) {
      const currentTrace = await (await fetch(base + '/api/trace?since=0&limit=5000')).json()
      const startedCalls = (currentTrace.events || []).filter((event) => event.jobId === parent && event.type === 'routing.pick').length
      if (!budgetStopped && startedCalls >= MAX_PROVIDER_CALLS) {
        budgetStopped = true
        await fetch(`${base}/api/jobs/${parent}/cancel`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: base },
          body: JSON.stringify({ reason: `Benchmark-Deckel: ${MAX_PROVIDER_CALLS} Provider-Calls` }),
        })
      }
    }
    await sleep(150)
  }
  out.ms = Date.now() - t0
  out.budgetStopped = budgetStopped
  out.state = job?.state; out.exit = job?.exit; out.error = job?.error || null
  const trace = await (await fetch(base + '/api/trace?since=0&limit=5000')).json()
  const ev = (trace.events || []).filter((e) => e.jobId === parent)
  out.events = ev.length
  const completedCalls = ev.filter((e) => e.type === 'routing.done')
  out.tokens = completedCalls.reduce((s, e) => s + (Number(e.tokens) || 0), 0)
  out.promptTokens = completedCalls.reduce((s, e) => s + (Number(e.promptTokens) || 0), 0)
  out.completionTokens = completedCalls.reduce((s, e) => s + (Number(e.completionTokens) || 0), 0)
  out.promptBytes = completedCalls.reduce((s, e) => s + (Number(e.promptBytes) || 0), 0)
  out.calls = completedCalls.length
  out.providerCallPicks = ev.filter((e) => e.type === 'routing.pick').length
  out.stages = ev.filter((e) => e.type === 'stage.timing')
  out.stageNames = [...new Set(out.stages.map((s) => s.stage))]
  out.stageCount = out.stages.length
  out.correlated = out.stages.filter((s) => s.jobId === parent && s.sessionId === session.id).length
  const ids = (trace.events || []).map((e) => Number(e.id)).filter(Number.isFinite)
  const since = ids.length ? Math.max(1, Math.min(...ids)) : 1
  const sse = await new Promise((resolve) => {
    let buf = ''
    const req = http.request(base + '/api/events', { headers: { 'Last-Event-ID': String(since) } }, (res) => {
      res.on('data', (c) => { buf += c; if (buf.includes('"type":"job.end"')) { req.destroy(); resolve(buf) } })
      res.on('end', () => resolve(buf))
    })
    req.on('error', () => resolve(buf)); req.end(); setTimeout(() => { req.destroy(); resolve(buf) }, 4000)
  })
  const sseEvents = sse.split('\n').filter((l) => l.startsWith('data: ')).map((l) => { try { return JSON.parse(l.slice(6)) } catch { return null } }).filter(Boolean)
  out.sseBytes = sse.length
  out.sseJobEnd = sseEvents.some((e) => e.jobId === parent && e.type === 'job.end')
  out.sseStages = sseEvents.filter((e) => e.jobId === parent && e.type === 'stage.timing').length
  out.sseStageNames = [...new Set(sseEvents.filter((e) => e.jobId === parent && e.type === 'stage.timing').map((e) => e.stage))]
  const toolEvents = ev.filter((e) => e.type === 'tool.call')
  out.tools = toolEvents.map((e) => e.werkzeug)
  out.toolFailures = toolEvents.filter((e) => e.ok === false).length
  out.delegations = ev.filter((e) => e.type === 'job.dispatch' || e.type === 'job.queued').map((e) => e.type)
  let contract = job?.contract || null
  if (typeof contract === 'string') { try { contract = JSON.parse(contract) } catch { contract = null } }
  out.contract = contract ? { role: contract.role || null, status: contract.status || null, summary: String(contract.summary || '').slice(0, 240) } : null
  out.quality = {
    terminalComplete: ['complete', 'done'].includes(job?.state),
    exitZero: Number(job?.exit) === 0,
    contractPresent: Boolean(contract
      && contract.role === 'team-lead'
      && ['complete', 'done'].includes(contract.status)
      && contract.summary
      && Array.isArray(contract.evidence)
      && contract.evidence.some((entry) => typeof entry === 'string' && /:\d+$/.test(entry))),
    sentinelPreserved: String(contract?.summary || '').includes(sentinel),
    evidenceCoverage: REQUIRED_FILES.every((file) => Array.isArray(contract?.evidence)
      && contract.evidence.some((entry) => typeof entry === 'string' && entry.startsWith(file + ':') && /:\d+$/.test(entry))),
    expectedToolSet: out.tools.length === 4
      && out.tools.filter((name) => name === 'read_job_result').length === 1
      && out.tools.filter((name) => name === 'read_file').length === 3,
    noToolFailures: out.toolFailures === 0,
    noDelegation: out.delegations.length === 0,
    usageReported: out.calls > 0 && out.promptTokens > 0 && out.tokens > 0 && out.promptBytes > 0,
    withinCallBudget: out.providerCallPicks <= MAX_PROVIDER_CALLS && !out.budgetStopped,
  }
  out.qualityPass = Object.values(out.quality).every(Boolean)
  out.types = Object.fromEntries([...new Set(ev.map((e) => e.type))].map((t) => [t, ev.filter((e) => e.type === t).length]))
// Aufraeumen beim Beenden: SIGKILL auf einen toten Prozess ist kein Fehler.
} catch (e) { out.err = e.message } finally { child.kill('SIGTERM'); await sleep(500); try { child.kill('SIGKILL') } catch {} }
console.log(JSON.stringify(out))
