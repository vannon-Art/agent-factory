// Vollstaendiger Job durch den echten Runtime-Pfad, ohne Provider-Backend.
//
// Kommando:   npm run benchmark:stages
//             npm run benchmark:stages -- --db /tmp/stages.db   (DB behalten)
// Umgebung:   Node >= 20, keine Keys, kein Netz. `globalThis.fetch` wird durch
//             einen Stub ersetzt, der dieselbe OpenAI-kompatible Antwortform
//             liefert wie der echte Provider — `chat()` bleibt der einzige
//             Aufrufpunkt, es gibt keinen zweiten Ausfuehrungspfad.
// Iterationen: 1 Job, Rolle team-lead, 1 echter Werkzeugaufruf. Die
//             Prompt-Tabelle daneben nutzt 500 Iterationen je Variante.
// Repro:      Temp-DB bleibt mit --db erhalten; danach
//             npm run benchmark:prompt -- --events <db> liest dieselben Events.
import { mkdtempSync, mkdirSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dbIndex = process.argv.indexOf('--db')
const dbPath = dbIndex > -1 ? path.resolve(process.argv[dbIndex + 1]) : path.join(mkdtempSync(path.join(os.tmpdir(), 'factory-stages-')), 'factory.db')
mkdirSync(path.dirname(dbPath), { recursive: true })

process.env.FACTORY_DB = dbPath
process.env.FACTORY_DATA_DIR = path.dirname(dbPath)
process.env.FACTORY_WORKERS = '1'
process.env.FACTORY_RPM_LIMIT = '1000'
process.env.FACTORY_MODEL = 'nvidia/nemotron-3.5-super-vl-120b-a12b'
// Hermetisch: kein Deployment-Alias aus der Umgebung.
delete process.env.Agnes
delete process.env.Nvidia
process.env.NVIDIA_API_KEY = 'stage-stub-key'
process.env.NVIDIA_API_KEYS = 'stage-stub-key'
process.env.FACTORY_API_KEY = 'stage-stub-key'
process.env.AGNES_API_KEY = 'stage-stub-key'
process.env.GROQ_API_KEY = 'stage-stub-key'
process.env.OPENAI_API_KEY = 'stage-stub-key'
process.env.FACTORY_WORKSPACES = `stagebench=${ROOT}|rw`

// --- Provider-Stub: dieselbe Antwortform wie ein echter Chat-Provider --------
let providerCalls = 0
let promptTokens = 0
let completionTokens = 0
globalThis.fetch = async (url, init = {}) => {
  providerCalls += 1
  const body = JSON.parse(init.body || '{}')
  const messages = Array.isArray(body.messages) ? body.messages : []
  // Token-Zaehlung aus der echten Anfrage, nicht aus festen Zahlen: sonst
  // misst ein Vorher-Nachher-Vergleich nur den Stub.
  const promptTokensFor = (content) => Math.ceil(Buffer.byteLength(JSON.stringify(content), 'utf8') / 4)
  const hasToolResult = messages.some((message) => message.role === 'tool')
  const json = (payload) => new Response(JSON.stringify(payload), { status: 200, headers: { 'Content-Type': 'application/json' } })
  if (!hasToolResult) {
    return json({
      id: 'stage-stub-1', object: 'chat.completion', created: Math.floor(Date.now() / 1000), model: body.model || 'stage-stub',
      choices: [{ index: 0, finish_reason: 'tool_calls', message: { role: 'assistant', content: 'Ich lese zuerst das Verzeichnis.', tool_calls: [{ id: 'call-stage-1', type: 'function', function: { name: 'list_dir', arguments: JSON.stringify({ path: 'factory/lib' }) } }] } }],
      usage: (() => { const p = promptTokensFor(messages); promptTokens += p; completionTokens += 20; return { prompt_tokens: p, completion_tokens: 20, total_tokens: p + 20 } })(),
    })
  }
  const contract = {
    role: 'team-lead',
    status: 'complete',
    summary: 'Stub-Lauf mit echtem Werkzeug und Handoff',
    scope: 'Nur der Stufen-Benchmark.',
    acceptance: 'Alle sieben Stufen mit Events, SSE-Abruf bestaetigt.',
    evidence: ['factory/benchmark-stages.mjs:1'],
    board: {
      state: 'done',
      summary: 'Werkzeug gelesen, Contract geliefert',
      openTasks: [],
      knownIssues: [],
      checked: ['orchestrator'],
      handoff: 'Ergebnis an den Abruf.',
    },
  }
  return json({
    id: 'stage-stub-2', object: 'chat.completion', created: Math.floor(Date.now() / 1000), model: body.model || 'stage-stub',
    choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: `Fertig. CONTRACT:\n\`\`\`json\n${JSON.stringify(contract)}\n\`\`\`` } }],
    usage: (() => { const p = promptTokensFor(messages); promptTokens += p; completionTokens += 60; return { prompt_tokens: p, completion_tokens: 60, total_tokens: p + 60 } })(),
  })
}

const { measurePrompt, printPromptTable } = await import('./benchmark-prompt.mjs')
const { init, shutdown } = await import('./lib/orchestrator.mjs')
const { createSession } = await import('./lib/session-repo.mjs')
const { run, get, findRowStoreId, withWorkspace } = await import('./lib/db.mjs')

const now = new Date().toISOString()
// Pool-Auswahl ist Betreiberentscheidung, nicht Fetch-Ergebnis: genau eine
// Zeile, damit der echte Router sie wie eine Nutzerauswahl behandelt.
run("INSERT OR REPLACE INTO provider_models(provider, model, source, context_window, max_output_tokens, free, weight, pool, enabled, stale, fetched_at) VALUES ('nvidia','nvidia/nemotron-3.5-super-vl-120b-a12b','benchmark',131072,8192,0,1,1,1,0,?)", now)
const { syncCapabilityRegistry } = await import('./lib/capability-store.mjs')
syncCapabilityRegistry({})
const session = createSession({ name: 'Stufen-Benchmark', project: 'factory', workspace: 'stagebench' })
const childContract = JSON.stringify({ role: 'editor', status: 'complete', summary: 'Kind fertig', evidence: ['factory/lib/status.mjs:1'], scope: 'Kind', acceptance: 'ok' })
run("INSERT OR REPLACE INTO jobs(id, role, task, state, created_at, finished_at, session_id, parent_id, workspace, contract, exit) VALUES ('stage-child','editor','Kind-Auftrag','done',?,?,?,'stage-parent','stagebench',?,0)",
  now, now, session.id, childContract)
run("INSERT OR REPLACE INTO jobs(id, role, task, state, created_at, session_id, workspace, model) VALUES ('stage-parent','team-lead','Stufen-Benchmark: ein Werkzeug, ein Handoff, ein Contract.','queued',?,?,'stagebench',?)",
  now, session.id, 'nvidia/nemotron-3.5-super-vl-120b-a12b')

const deadline = Date.now() + 60000
const submittedAt = Date.now()
let job = null
let terminalAt = 0
await init()
// Der Parent-Job laeuft nach der Migration im Workspace-Store; aus der
// globalen DB gelesen bliebe sein Zustand fuer immer offen (`unbekannt`).
const benchmarkStore = findRowStoreId('jobs', 'id', 'stage-parent')
const readParent = () => benchmarkStore === null
  ? get("SELECT id, state, exit, contract FROM jobs WHERE id = 'stage-parent'")
  : withWorkspace(benchmarkStore, () => get("SELECT id, state, exit, contract FROM jobs WHERE id = 'stage-parent'"))
const stageRows = []
let sseFrames = 0
try {
  while (Date.now() < deadline) {
    job = readParent()
    if (job && ['complete', 'done', 'failed', 'blocked', 'cancelled', 'invalid_contract'].includes(job.state)) { terminalAt = Date.now(); break }
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
  // Dieselbe Funktion, die der SSE-Route `/api/events` haengt: `stream(res,{since})`
  // mit Replay ab dem ersten Stage-Event. Kein SQL-Query als Datenquelle.
  const since = Math.max(0, Number(get("SELECT MIN(seq) AS s FROM events WHERE type = 'stage.timing'")?.s || 1) - 1)
  const { EventEmitter } = await import('node:events')
  const { stream } = await import('./lib/trace.mjs')
  const res = new EventEmitter()
  const chunks = []
  res.writeHead = () => {}
  res.write = (chunk) => { chunks.push(String(chunk)); return true }
  res.end = () => {}
  stream(res, { since })
  res.emit('close')
  const payloads = chunks.join('').split('\n\n')
  for (const frame of payloads) {
    const line = frame.split('\n').find((entry) => entry.startsWith('data: '))
    if (!line) continue
    let parsed = null
    try { parsed = JSON.parse(line.slice(6)) } catch { continue }
    sseFrames += 1
    // Der SSE-Envelope flacht die Event-Daten: type/id/t + Felder.
    if (parsed?.type === 'stage.timing' && parsed.jobId === 'stage-parent') stageRows.push(parsed)
  }
} finally {
  await shutdown()
}
const jobStages = stageRows.filter((row) => row.jobId === 'stage-parent')
const wanted = ['queue_wait', 'contract_resolve', 'prompt_build', 'provider_call', 'tool', 'handoff', 'validation']
const summary = new Map()
for (const row of jobStages) {
  const entry = summary.get(row.stage) || { n: 0, sum: 0, max: 0 }
  entry.n += 1
  entry.sum += Number(row.ms) || 0
  entry.max = Math.max(entry.max, Number(row.ms) || 0)
  summary.set(row.stage, entry)
}

const totalMs = (terminalAt || Date.now()) - submittedAt
const stageMs = [...summary.values()].reduce((sum, entry) => sum + entry.sum, 0)
console.log(`\nJob stage-parent: state=${job?.state ?? 'unbekannt'} exit=${job?.exit ?? '-'} provider_calls=${providerCalls} DB=${dbPath}`)
console.log(`Gesamtdauer Submit->terminal: ${totalMs} ms | Summe der Stufen: ${stageMs.toFixed(2)} ms | Provider-Tokens: prompt=${promptTokens} completion=${completionTokens}`)
console.log('\n| Stufe | Events | avg ms | max ms |')
console.log('| --- | ---: | ---: | ---: |')
let missing = 0
for (const stage of wanted) {
  const entry = summary.get(stage)
  if (!entry) { missing += 1; console.log(`| ${stage} | 0 | - | - |`); continue }
  console.log(`| ${stage} | ${entry.n} | ${(entry.sum / entry.n).toFixed(2)} | ${entry.max.toFixed(2)} |`)
}
const sessionRows = jobStages.filter((row) => row.sessionId === session.id).length
console.log(`\nKorrelation: ${jobStages.length} Events mit jobId=stage-parent, ${sessionRows} davon mit sessionId=${session.id}`)
console.log(`SSE/Replay-Abruf (trace.stream, dieselbe Funktion wie /api/events): ${sseFrames} Frames gelesen, ${jobStages.length} stage.timing fuer stage-parent`)
printPromptTable(measurePrompt({ role: 'editor', iterations: 500 }))
if (missing) {
  console.log(`\nUNVOLLSTAENDIG: ${missing} Stufe(n) ohne Event — Lauf oben lesen, nicht schoenreden.`)
  process.exitCode = 1
} else {
  console.log('\nAlle sieben Stufen haben echte Events.')
}
