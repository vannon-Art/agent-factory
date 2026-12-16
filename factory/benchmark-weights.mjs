#!/usr/bin/env node
// Gewichts-Probe gegen einen laufenden Daemon mit echtem Provider-Key.
// Startet echte Jobs, kostet echte Tokens, schreibt Nachweise nach
// docs/benchmarks/. Ohne --yes passiert nichts.
//
// Warum so klein und seriell:
// - Parallel enqueued verschiebt die Last den Router (Kapazitaetsstrafe) und
//   das Gewicht ist nicht mehr die Ursache. Deshalb ein Job zur Zeit.
// - Der Retry-Ledger (model_scores) zaehlt Provider-Versuche, nicht Job-Erfolg.
//   Fuer die Modellwahl zaehlt hier die jobs-Tabelle: Status + Contract.
// - Haengende Provider-Calls werden nach --max-job-ms abgebrochen, sonst
//   blockiert ein lahmes Modell den ganzen Lauf.
//
// Ablauf:
//   1. Evidenz aus allen bisherigen Benchmark-Jobs (job-level) lesen.
//   2. Neutral: beide Gewichte 1.
//   3. Kalibriert: besseres Modell 10, schlechteres 1.
//   4. Fehlkalibriert: schlechteres Modell 10, besseres 1.
// Danach: Wahl, Erfolg, Tokens, Dauer und die Gewichtsprotokolle vergleichen.
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { preferenceLabel } from './lib/weighting.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
// Denselben Pfad wie der Daemon aufloesen (lib/db/connection.mjs): ein
// Benchmark gegen eine andere Datenbank rankt sonst Modelle anhand fremder
// oder veralteter Jobs.
const DATA_DIR = process.env.FACTORY_DATA_DIR
  ? path.resolve(ROOT, process.env.FACTORY_DATA_DIR)
  : path.join(ROOT, 'factory', 'data')
const DB_FILE = process.env.FACTORY_DB
  ? path.resolve(ROOT, process.env.FACTORY_DB)
  : path.join(DATA_DIR, 'factory.db')
const args = process.argv.slice(2)
const flag = (name, fallback) => {
  const hit = args.find((arg) => arg.startsWith(`--${name}=`))
  return hit ? hit.split('=').slice(1).join('=') : fallback
}
if (!args.includes('--yes')) {
  console.error('Benchmark startet echte Jobs und verbraucht Tokens. Mit --yes bestaetigen.')
  process.exit(2)
}

const BASE = flag('base', 'http://127.0.0.1:7717').replace(/\/+$/, '')
const COUNT = Math.max(2, Math.min(5, Number(flag('count', 2)) || 2))
const MAX_JOB_MS = Math.max(20000, Math.min(120000, Number(flag('max-job-ms', 60000)) || 60000))
const PROVIDER = flag('provider', 'nvidia')
const MODEL_A = flag('model-a', 'nvidia/nemotron-3.5-super-vl-120b-a12b')
const MODEL_B = flag('model-b', 'nvidia/nemotron-3.5-lightning-30b-a3b')
const OUT_DIR = path.resolve(ROOT, flag('out-dir', 'docs/benchmarks'))
const STAMP = new Date().toISOString().replace(/[:.]/g, '-')
const START = new Date().toISOString()

const short = (id) => String(id).split('/').pop()
const NAMES = { [MODEL_A]: short(MODEL_A), [MODEL_B]: short(MODEL_B) }

const post = async (route, body) => {
  const res = await fetch(BASE + route, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  })
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new Error(`${route} HTTP ${res.status}: ${JSON.stringify(data)}`)
  return data
}
const get = async (route) => {
  const res = await fetch(BASE + route, { signal: AbortSignal.timeout(15000) })
  if (!res.ok) throw new Error(`${route} HTTP ${res.status}`)
  return res.json()
}

function task(marker) {
  return `Gewichtsbenchmark ${marker}. Antworte ausschliesslich mit genau einem gueltigen CONTRACT-Block, kein Text davor oder danach:
CONTRACT:
\`\`\`json
{"role":"thinker","status":"complete","summary":"Benchmark ${marker} beantwortet.","evidence":[],"board":{"state":"done","summary":"Benchmark ${marker} abgeschlossen.","openTasks":[],"knownIssues":[],"checked":[],"handoff":""}}
\`\`\``
}

const tokensOf = (job) => {
  const usage = job.usage || {}
  const tokens = Number(usage.total_tokens ?? (Number(usage.prompt_tokens || 0) + Number(usage.completion_tokens || 0)))
  return Number.isFinite(tokens) ? tokens : null
}

function summarize(job, phase, extra = {}) {
  const ms = job.startedAt && job.finishedAt ? Math.max(0, Date.parse(job.finishedAt) - Date.parse(job.startedAt)) : null
  const ok = (job.status === 'complete' || job.status === 'complete_with_warnings') && !job.contractError
  return {
    id: job.id,
    phase,
    model: job.model,
    provider: job.provider,
    status: job.status || (extra.timeout ? 'timeout' : 'unknown'),
    exit: job.exit,
    ok,
    tokens: tokensOf(job),
    ms,
    error: job.error || job.contractError || null,
    ...extra,
  }
}

async function waitJob(id) {
  const deadline = Date.now() + MAX_JOB_MS
  while (Date.now() < deadline) {
    const job = await get(`/api/jobs/${encodeURIComponent(id)}`)
    if (job.finishedAt) return { job }
    await new Promise((resolve) => setTimeout(resolve, 1000))
  }
  // Abbrechen, nicht ewig warten. Der Lauf soll enden, auch wenn ein Modell haengt.
  await post(`/api/jobs/${encodeURIComponent(id)}/cancel`, {}).catch(() => null)
  await new Promise((resolve) => setTimeout(resolve, 1500))
  const job = await get(`/api/jobs/${encodeURIComponent(id)}`).catch(() => null)
  return { job, timeout: true }
}

async function runPhase(name, { count = COUNT } = {}) {
  const session = await post('/api/sessions', { name: `Benchmark ${name} ${STAMP}`, project: 'benchmark' })
  const finished = []
  for (let i = 0; i < count; i += 1) {
    const queued = await post('/api/jobs', {
      role: 'thinker',
      task: task(`${name}-${i + 1}`),
      sessionId: session.id,
    })
    const { job, timeout } = await waitJob(queued.id)
    finished.push(job ? summarize(job, name, { timeout: Boolean(timeout) }) : summarize({ ...queued, status: 'timeout', finishedAt: new Date().toISOString() }, name, { timeout: true }))
  }
  return finished
}

async function setWeight(model, weight) {
  return post('/api/config/models', { provider: PROVIDER, model, pool: true, weight })
}

function stats(rows) {
  const list = rows.filter(Boolean)
  const ok = list.filter((row) => row.ok).length
  // Ein Timeout hat keine Tokens und keine Dauer; er darf den Durchschnitt
  // nicht als 0-Token-Job nach unten ziehen.
  const tokens = list.map((row) => row.tokens).filter((value) => Number.isFinite(value) && value > 0)
  const times = list.map((row) => row.ms).filter((value) => Number.isFinite(value) && value > 0)
  const choices = {}
  for (const row of list) choices[row.model || 'unbekannt'] = (choices[row.model || 'unbekannt'] || 0) + 1
  return {
    n: list.length,
    ok,
    successRate: list.length ? Number((ok / list.length).toFixed(4)) : null,
    avgTokens: tokens.length ? Number((tokens.reduce((sum, value) => sum + value, 0) / tokens.length).toFixed(1)) : null,
    avgMs: times.length ? Number((times.reduce((sum, value) => sum + value, 0) / times.length).toFixed(0)) : null,
    choices,
  }
}

// Job-Evidenz: Status + Contract, nicht der Retry-Ledger. Alle bisherigen
// Benchmark-Jobs zaehlen, damit die Entscheidung nicht auf zwei Proben steht.
function jobEvidence() {
  const db = new DatabaseSync(DB_FILE, { readOnly: true })
  const rows = db.prepare("SELECT model, status, contract_error, usage, started_at, finished_at FROM jobs WHERE role = 'thinker' AND task LIKE 'Gewichtsbenchmark%'").all()
  db.close()
  const out = {}
  for (const model of [MODEL_A, MODEL_B]) {
    const list = rows.filter((row) => row.model === model)
    const ok = list.filter((row) => {
      const contract = row.contract_error
      const complete = row.status === 'complete' || row.status === 'complete_with_warnings'
      // `usage` ist Telemetrie, kein Erfolgskriterium: Provider ohne
      // Usage-Feld liefern trotzdem einen gueltigen Contract.
      return complete && !contract
    }).length
    const tokens = list.map((row) => {
      try { return Number(JSON.parse(row.usage || '{}').total_tokens) || 0 } catch { return 0 }
    })
    const times = list
      .filter((row) => row.started_at && row.finished_at)
      .map((row) => Math.max(0, Date.parse(row.finished_at) - Date.parse(row.started_at)))
    out[model] = {
      model,
      jobs: list.length,
      ok,
      successRate: list.length ? Number((ok / list.length).toFixed(4)) : null,
      avgTokens: list.length ? Number((tokens.reduce((sum, value) => sum + value, 0) / list.length).toFixed(1)) : null,
      avgMs: times.length ? Number((times.reduce((sum, value) => sum + value, 0) / times.length).toFixed(0)) : null,
    }
  }
  return out
}

const pct = (value) => (value === null || value === undefined ? 'n/a' : `${(value * 100).toFixed(1)} %`)
const num = (value) => (value === null || value === undefined ? 'n/a' : String(value))
const signed = (value, unit = '') => (value === null || value === undefined ? 'n/a' : `${value > 0 ? '+' : ''}${value}${unit}`)

try {
  await get('/api/health')
  const evidenceBefore = jobEvidence()
  const ranked = [
    { model: MODEL_A, ...evidenceBefore[MODEL_A] },
    { model: MODEL_B, ...evidenceBefore[MODEL_B] },
  ].sort((x, y) =>
    (y.successRate ?? 0) - (x.successRate ?? 0) ||
    (x.avgTokens ?? Number.MAX_SAFE_INTEGER) - (y.avgTokens ?? Number.MAX_SAFE_INTEGER) ||
    (x.avgMs ?? Number.MAX_SAFE_INTEGER) - (y.avgMs ?? Number.MAX_SAFE_INTEGER))
  const better = ranked[0]
  const worse = ranked[1]

  await setWeight(MODEL_A, 1)
  await setWeight(MODEL_B, 1)
  const neutral = await runPhase('neutral')

  await setWeight(better.model, 10)
  await setWeight(worse.model, 1)
  const calibrated = await runPhase('calibrated')

  await setWeight(worse.model, 10)
  await setWeight(better.model, 1)
  let misfit
  try {
    misfit = await runPhase('misfit')
  } finally {
    // Auch ein abgebrochener Lauf darf die Fehlkalibrierung nicht stehen
    // lassen; der naechste Job wuerde sonst das schlechtere Modell bevorzugen.
    await Promise.all([setWeight(better.model, 10), setWeight(worse.model, 1)])
  }
  const appliedAt = new Date().toISOString()

  const phases = {
    neutral: { ...stats(neutral), rows: neutral },
    calibrated: { ...stats(calibrated), rows: calibrated },
    misfit: { ...stats(misfit), rows: misfit },
  }
  const evidenceAfter = jobEvidence()

  const db = new DatabaseSync(DB_FILE, { readOnly: true })
  const history = db.prepare('SELECT provider, model, weight, source, created_at FROM weight_history WHERE created_at >= ? ORDER BY created_at').all(START)
  db.close()

  const verdict = {
    better: NAMES[better.model] || better.model,
    worse: NAMES[worse.model] || worse.model,
    neutralPickedBetter: Boolean(stats(neutral).choices[better.model]),
    calibratedPickedBetter: Boolean(stats(calibrated).choices[better.model]),
    misfitPickedWorse: Boolean(stats(misfit).choices[worse.model]),
    evidence: evidenceBefore,
  }
  const delta = (key) => {
    const before = stats(neutral)[key]
    const after = stats(calibrated)[key]
    return before !== null && after !== null ? Number((after - before).toFixed(4)) : null
  }

  await mkdir(OUT_DIR, { recursive: true })
  const jsonPath = path.join(OUT_DIR, 'weights-benchmark.json')
  const mdPath = path.join(OUT_DIR, 'weights-benchmark.md')
  const payload = {
    generatedAt: new Date().toISOString(),
    base: BASE,
    provider: PROVIDER,
    count: COUNT,
    maxJobMs: MAX_JOB_MS,
    serial: true,
    models: { a: MODEL_A, b: MODEL_B },
    phases,
    evidenceBefore,
    evidenceAfter,
    weightHistory: history,
    appliedWeights: { better: { model: better.model, weight: 10 }, worse: { model: worse.model, weight: 1 }, at: appliedAt },
    verdict,
  }
  await writeFile(jsonPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')

  const table = (key) => {
    const entry = phases[key]
    const choices = Object.entries(entry.choices).map(([id, count]) => `${NAMES[id] || id}: ${count}`).join(', ') || '—'
    return `| ${key} | ${entry.n} | ${entry.ok}/${entry.n} (${pct(entry.successRate)}) | ${num(entry.avgTokens)} | ${num(entry.avgMs)} | ${choices} |`
  }
  const lines = [
    '# Gewichts-Benchmark',
    '',
    `Stand: ${payload.generatedAt}`,
    '',
    `Drei Proben à ${COUNT} Jobs, seriell, Cap ${MAX_JOB_MS / 1000}s pro Job, echter Provider ${PROVIDER}.`,
    '',
    '## Aufbau',
    '',
    `- A: \`${MODEL_A}\``,
    `- B: \`${MODEL_B}\``,
    '- Neutral: beide Gewichte 1.',
    '- Kalibriert: das nach Job-Evidenz bessere Modell auf 10, das schlechtere auf 1.',
    '- Fehlkalibriert: das schlechtere Modell auf 10, das bessere auf 1.',
    '- Seriell, damit Last den Router nicht auf das andere Modell schiebt.',
    '',
    '## Job-Evidenz vor der Probe',
    '',
    '| Modell | Jobs | Erfolg | Tokens/Job | ms/Job |',
    '| --- | --- | --- | --- | --- |',
    ...Object.values(evidenceBefore).map((entry) => `| ${NAMES[entry.model] || entry.model} | ${entry.jobs} | ${entry.ok}/${entry.jobs} (${pct(entry.successRate)}) | ${num(entry.avgTokens)} | ${num(entry.avgMs)} |`),
    '',
    `Besser nach Erfolg, dann Tokens, dann Dauer: **${verdict.better}**.`,
    '',
    '## Probe',
    '',
    'Timeout zählt als Fehlschlag; Token- und Dauer-Mittel laufen nur über Jobs mit Verbrauch.',
    '',
    '| Phase | n | Erfolg | Tokens/Job | ms/Job | Router-Wahl |',
    '| --- | --- | --- | --- | --- | --- |',
    table('neutral'),
    table('calibrated'),
    table('misfit'),
    '',
    '## Gewichtsänderungen',
    '',
    history.length
      ? ['| Zeit | Modell | Gewicht | Quelle |', '| --- | --- | --- | --- |', ...history.map((row) => `| ${row.created_at} | ${NAMES[row.model] || row.model} | ${row.weight} (${preferenceLabel(row.weight).label}) | ${row.source} |`)].join('\n')
      : 'Keine protokollierte Änderung.',
    '',
    `## Angewandter Endstand\n\n- ${NAMES[better.model] || better.model}: 10 (${preferenceLabel(10).label})\n- ${NAMES[worse.model] || worse.model}: 1 (${preferenceLabel(1).label})\n- Gesetzt: ${appliedAt}\n`,
    '',
    '## Wie viel hat sich geändert',
    '',
    `- Neutral → kalibriert: Erfolgsrate ${signed((delta('successRate') ?? 0) * 100, ' pp')}, Tokens ${signed(delta('avgTokens'))}, Dauer ${signed(delta('avgMs'), ' ms')}.`,
    `- Neutral wählte das bessere Modell: ${verdict.neutralPickedBetter ? 'ja' : 'nein'}.`,
    `- Kalibriert wählte das bessere Modell: ${verdict.calibratedPickedBetter ? 'ja' : 'nein'}.`,
    `- Fehlkalibriert (Gewicht 10 auf ${verdict.worse}) wählte das schlechtere Modell: ${verdict.misfitPickedWorse ? 'ja' : 'nein'}.`,
    '',
    '## Urteil',
    '',
    verdict.misfitPickedWorse
      ? '- Das Gewicht kann die gelernte Rangfolge kippen. Ein falsch gesetztes Gewicht kostet direkt Qualität; die Kalibrierung ist kein Kosmetikschritt.'
      : '- Das Gewicht kippt die gelernte Rangfolge nicht. Es ist ein Tie-Breaker, kein Steuerrad; +0.27 reicht nicht gegen einen Evidenzabstand.',
    verdict.neutralPickedBetter
      ? '- Neutral routet bereits richtig; die Kalibrierung bestätigt das nur.'
      : '- Neutral routet falsch, obwohl die Job-Evidenz das bessere Modell kennt. Der gelernte Vektor bildet Job-Erfolg nicht sauber ab; das Gewicht ist der einzige Korrekturhebel.',
    '',
    '## Grenzen',
    '',
    `- ${COUNT} Jobs pro Phase, ein Provider, ein Aufgabentyp. Das ist eine Routing-Probe, keine Modellstudie.`,
    '- Der Retry-Ledger `model_scores` zählt Provider-Versuche, nicht Job-Erfolg; die Entscheidung hier nutzt bewusst die `jobs`-Tabelle.',
    '- Ein abgebrochener Job zählt als Fehlschlag, auch wenn der Provider nur langsam war.',
    '- Preise bleiben außen vor; der Free-Endpoint liefert keinen belastbaren Preis.',
    '',
    '## Rohdaten',
    '',
    '| Job | Phase | Modell | Status | Exit | Tokens | ms | Timeout |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
    ...Object.entries(phases).flatMap(([phase, entry]) => entry.rows.map((row) => `| ${row.id} | ${phase} | ${NAMES[row.model] || row.model || '—'} | ${row.status} | ${row.exit} | ${num(row.tokens)} | ${num(row.ms)} | ${row.timeout ? 'ja' : 'nein'} |`)),
    '',
    `Maschinenlesbar: \`${path.relative(ROOT, jsonPath)}\`.`,
    '',
  ]
  await writeFile(mdPath, `${lines.join('\n')}\n`, 'utf8')

  console.log(JSON.stringify({
    ok: true,
    better: verdict.better,
    worse: verdict.worse,
    phases: Object.fromEntries(Object.entries(phases).map(([key, entry]) => [key, { ...entry, rows: undefined }])),
    verdict,
    weightHistory: history,
    report: path.relative(ROOT, mdPath),
    json: path.relative(ROOT, jsonPath),
  }, null, 2))

  const successes = Object.values(phases).reduce((sum, phase) => sum + phase.ok, 0)
  process.exit(successes >= 1 ? 0 : 1)
} catch (error) {
  console.error(`Benchmark abgebrochen: ${error.message}`)
  process.exit(1)
}
