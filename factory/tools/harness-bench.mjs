// Harness-Benchmark: derselbe Auftrag, derselbe Pruefer, beide Wege.
//
//   node factory/tools/harness-bench.mjs --base http://127.0.0.1:7717 --runs 3 --label after
//   node factory/tools/harness-bench.mjs --mode single --model nvidia/nemotron-3.5-lightning-30b-a3b
//
// Zwei Wege, eine Aufgabe:
//   harness — echter Job ueber den laufenden Daemon (Router, Werkzeuge, Contract)
//   single  — ein Modellaufruf ohne Werkzeug, direkt beim Provider
//
// Der Pruefer ist fest und kennt beide Wege nicht: er sucht im Ergebnis nach
// Fakten, die nur im Baum stehen. Damit ist der Vergleich nicht die Ausgabe
// des Harness, sondern ein dritter Leser.
//
// Gemessen wird je Lauf: bestanden (Pruefer), Dauer Submit bis terminal,
// Aufrufe, fehlgeschlagene Aufrufe, Tokens. Kein Key wird ausgegeben.
import path from 'node:path'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { getProvider, providerKeys } from '../lib/providers.mjs'

const arg = (name, fallback = '') => {
  const index = process.argv.indexOf(name)
  return index > -1 ? process.argv[index + 1] : fallback
}
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const BASE = String(arg('--base', 'http://127.0.0.1:7717')).replace(/\/+$/, '')
const MODE = arg('--mode', 'harness')
const RUNS = Math.max(1, Number(arg('--runs', '3')) || 3)
const LABEL = arg('--label', MODE)
const MODEL = arg('--model', 'nvidia/nemotron-3.5-lightning-30b-a3b')
const ROLE = arg('--role', 'thinker')
const TIMEOUT_MS = Number(arg('--timeout', '240000')) || 240000
const OUT = path.join(ROOT, 'artifacts', 'harness-bench')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// Aufgaben mit Pruefer. Jede Antwort steht als Datei im Baum; ein Modell ohne
// Werkzeuge muesste sie aus dem Gedaechtnis kennen. Genau das ist die Frage:
// was bringt das Harness ueber ein einzelnes Modell hinaus.
const TASKS = [
  {
    id: 'key-choice',
    ask: 'Nenne die Datei und die Funktion, in der der Router den Schluessel fuer einen Modellaufruf waehlt.',
    // `pickKey` steht in `factory/lib/router.mjs`.
    expect: (text) => /pickKey/.test(text) && /router\.mjs/.test(text),
    need: 'pickKey in router.mjs',
  },
  {
    id: 'score-table',
    ask: 'Nenne die Tabelle, in der der gelernte Modell-Score gespeichert wird.',
    expect: (text) => /model_scores/.test(text),
    need: 'model_scores',
  },
  {
    id: 'reject-status',
    ask: 'Welcher HTTP-Status eines Provider-Aufrufs sperrt einen Schluessel dauerhaft statt ihn in Cooldown zu schicken?',
    expect: (text) => /\b(401|403)\b/.test(text),
    need: '401/403',
  },
]

const json = async (url, init) => {
  const response = await fetch(url, init)
  const text = await response.text()
  let body = null
  try { body = JSON.parse(text) } catch { body = text }
  return { status: response.status, body }
}

async function runHarness(task) {
  const started = Date.now()
  const created = await json(`${BASE}/api/jobs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      role: ROLE,
      task: `${task.ask}\nAntworte in einem Satz und liefere den Contract der Rolle ${ROLE} mit summary, scope, acceptance, evidence (datei:zeile), board {state: done, summary, openTasks: [], knownIssues: [], checked: [orchestrator], handoff}.`,
      // Ein Pin braucht den Provider: die Job-Route prueft das Modell gegen das
      // Template des Providers und meldet sonst "Modell nicht im Template".
      ...(MODEL ? { model: MODEL, provider: MODEL.includes('/') ? MODEL.split('/')[0] : '' } : {}),
    }),
  })
  const job = created.body
  if (!job?.id) return { ok: false, ms: Date.now() - started, error: `create HTTP ${created.status}`, text: '' }
  let final = null
  while (Date.now() - started < TIMEOUT_MS) {
    const current = await json(`${BASE}/api/jobs/${job.id}`)
    final = current.body
    if (final?.state && !['running', 'queued', 'waiting'].includes(final.state)) break
    await sleep(400)
  }
  const ms = Date.now() - started
  const text = [
    typeof final?.contract === 'string' ? final.contract : JSON.stringify(final?.contract || {}),
    final?.result || '',
  ].join('\n')
  const trace = await json(`${BASE}/api/trace?since=0&limit=20000`)
  const mine = (trace.body?.events || []).filter((entry) => entry.jobId === job.id || entry.jobID === job.id)
  const picks = mine.filter((entry) => entry.type === 'routing.pick').length
  const failures = mine.filter((entry) => entry.type === 'llm.fehler').length
  const tokens = mine.filter((entry) => entry.type === 'routing.done').reduce((sum, entry) => sum + (Number(entry.tokens) || 0), 0)
  return {
    jobId: job.id,
    state: final?.state || null,
    exit: final?.exit ?? null,
    model: final?.model || null,
    ms,
    picks,
    failures,
    tokens,
    passed: task.expect(text),
    contractOk: Boolean(final?.contract) && !final?.contractError,
    error: (final?.error || final?.contractError || '').slice(0, 200),
    text: text.slice(0, 400),
  }
}

async function runSingle(task) {
  const provider = getProvider(String(MODEL).split('/')[0] === 'nvidia' ? 'nvidia' : String(MODEL).split('/')[0])
  const key = providerKeys(provider)[0] || ''
  const started = Date.now()
  try {
    const response = await fetch(`${provider.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: MODEL,
        messages: [{ role: 'user', content: task.ask }],
        max_tokens: 4000,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    const body = JSON.parse(await response.text())
    const text = String(body?.choices?.[0]?.message?.content || '')
    const usage = (body?.usage?.prompt_tokens || 0) + (body?.usage?.completion_tokens || 0)
    return {
      state: response.ok ? 'complete' : 'failed',
      exit: response.ok ? 0 : 1,
      model: MODEL,
      ms: Date.now() - started,
      picks: 1,
      failures: response.ok ? 0 : 1,
      tokens: usage,
      passed: response.ok && task.expect(text),
      contractOk: false,
      error: response.ok ? '' : String(body?.error?.message || '').slice(0, 200),
      text: text.slice(0, 400),
    }
  } catch (error) {
    return { state: 'failed', exit: 1, model: MODEL, ms: Date.now() - started, picks: 1, failures: 1, tokens: 0, passed: false, contractOk: false, error: error.message, text: '' }
  }
}

const results = []
for (const task of TASKS) {
  for (let run = 1; run <= RUNS; run += 1) {
    const result = MODE === 'single' ? await runSingle(task) : await runHarness(task)
    const row = { task: task.id, need: task.need, run, mode: MODE, ...result }
    results.push(row)
    console.log(`${row.passed ? 'PASS' : 'FAIL'}  ${row.task} #${row.run} ${row.state}/${row.exit} ${row.ms} ms · ${row.picks} Aufrufe · ${row.failures} Fehler · ${row.tokens} Tokens${row.error ? ` · ${row.error}` : ''}`)
  }
}

const sum = (rows, field) => rows.reduce((total, row) => total + (Number(row[field]) || 0), 0)
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b)
  if (!sorted.length) return 0
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2)
}
const summary = {
  label: LABEL,
  mode: MODE,
  model: MODEL || 'router (spread)',
  base: BASE,
  runs: results.length,
  passRate: Number((results.filter((row) => row.passed).length / Math.max(1, results.length)).toFixed(4)),
  contractRate: Number((results.filter((row) => row.contractOk).length / Math.max(1, results.length)).toFixed(4)),
  msMedian: median(results.map((row) => row.ms)),
  msTotal: sum(results, 'ms'),
  calls: sum(results, 'picks'),
  failedCalls: sum(results, 'failures'),
  tokens: sum(results, 'tokens'),
  failedCallsPerJob: Number((sum(results, 'failures') / Math.max(1, results.length)).toFixed(3)),
  results,
  at: new Date().toISOString(),
}

mkdirSync(OUT, { recursive: true })
const file = path.join(OUT, `${LABEL}.json`)
writeFileSync(file, `${JSON.stringify(summary, null, 2)}\n`)
console.log(`\n## ${LABEL} (${MODE}${MODEL ? ` · ${MODEL}` : ' · spread'})`)
console.log(`Bestanden ${(summary.passRate * 100).toFixed(0)}% · Contract ${(summary.contractRate * 100).toFixed(0)}% · Median ${summary.msMedian} ms · ${summary.calls} Aufrufe · ${summary.failedCalls} Fehler (${summary.failedCallsPerJob}/Job) · ${summary.tokens} Tokens`)
console.log(`Beleg: ${path.relative(ROOT, file)}`)
