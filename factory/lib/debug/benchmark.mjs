// Benchmark-Schleife der Debug-Oberflaeche: Issue-Link rein, Metriken im
// 500-ms-Takt raus. Vordefiniert ist nur, wer einen belegten Lauf hat;
// mit rerun=true startet der Runner den Treiber und laedt den Trace neu.
// Ohne Registrierung: ehrlich "unsupported" statt erfundener Metriken.
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { normalizeEvent } from './parser.mjs'
import { dimensionForType, phaseForType } from './config.mjs'

export function parseIssueUrl(input) {
  const text = String(input || '').trim()
  if (!text) return null
  let url
  try { url = new URL(text) } catch { return null }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  if (url.hostname !== 'github.com') return null
  const match = url.pathname.match(/^\/([^/]+)\/([^/]+)\/issues\/(\d+)\/?$/)
  if (!match) return null
  const owner = match[1]
  const repo = match[2]
  const number = Number(match[3])
  return {
    owner,
    repo,
    number,
    key: `${owner}/${repo}#${number}`,
    url: `https://github.com/${owner}/${repo}/issues/${number}`,
  }
}

// "Wann hat was funktioniert": ein Event ist failed, wenn Typ oder Status
// einen Fehler nennen oder der Exit-Code nicht 0 ist. routing.done und
// tool.call sind die Erfolgs-Signale des Systems, job.end mit Exit 0 auch.
// Alles andere ist Rahmen (info) — sichtbar, aber weder gut noch schlecht.
export function eventOutcome(ev) {
  const type = String(ev?.type || '')
  const status = String(ev?.status ?? '')
  const text = `${type} ${status}`.toLowerCase()
  const failed = /fehler|error|deny|violations|failed|blocked/.test(text)
    || (ev?.exit !== null && ev?.exit !== undefined && Number(ev.exit) !== 0)
  if (failed) return 'failed'
  if (/routing\.done|tool\.call/.test(type)) return 'ok'
  if (type === 'job.end') return 'ok'
  return 'info'
}

function compareEvents(a, b) {
  const seqA = Number(a.seq) || 0
  const seqB = Number(b.seq) || 0
  if (seqA !== seqB) return seqA - seqB
  const offA = Number(a.tsOffsetMs) || 0
  const offB = Number(b.tsOffsetMs) || 0
  if (offA !== offB) return offA - offB
  return String(a.ts || '').localeCompare(String(b.ts || ''))
}

// Rohe Trace-Events (DB-Zeilen, Live-Envelopes oder schon normierte
// Events) in eine sortierte Zeitachse plus Zaehlung ueberfuehren.
// Sortiert wird nach seq, dann nach Zeit-Offset — dieselbe Ordnung,
// die auch die Live-Liste der Oberflaeche zeigt.
export function summarizeEvents(rawEvents = []) {
  const rows = Array.isArray(rawEvents) ? rawEvents : []
  // Null ist das frueheste Event der Menge, nicht die erste Zeile: rohe
  // Trace-Zeilen kommen unsortiert an, sonst werden alle Offsets negativ
  // gegen einen falschen Start gerechnet.
  let runStartMs = null
  for (const row of rows) {
    const ts = Date.parse(row?.t || row?.at || row?.ts || '')
    if (Number.isFinite(ts) && (runStartMs === null || ts < runStartMs)) runStartMs = ts
  }
  const events = rows.map((row) => {
    if (row && typeof row === 'object' && 'dimension' in row && 'seq' in row) {
      return {
        ...row,
        dimension: row.dimension || dimensionForType(row.type),
        phase: row.phase || phaseForType(row.type),
      }
    }
    return normalizeEvent(row, { runStartMs })
  }).sort(compareEvents)

  const byType = {}
  const byDimension = {}
  const byPhase = {}
  const byStage = {}
  const counts = {
    providerPicks: 0,
    providerDone: 0,
    fallbacks: 0,
    llmErrors: 0,
    toolCalls: 0,
    hookDenies: 0,
    skillViolationEvents: 0,
    skillViolations: 0,
    tokens: 0,
    durationMs: 0,
  }
  let outcome = null
  const bump = (map, key) => { if (key) map[key] = (map[key] || 0) + 1 }
  for (const ev of events) {
    bump(byType, ev.type)
    bump(byDimension, ev.dimension)
    bump(byPhase, ev.phase)
    bump(byStage, ev.data?.stage || ev.stage)
    if (ev.type === 'routing.pick') counts.providerPicks += 1
    if (ev.type === 'routing.done') counts.providerDone += 1
    if (ev.type === 'routing.fallback') counts.fallbacks += 1
    if (ev.type === 'llm.fehler') counts.llmErrors += 1
    if (ev.type === 'tool.call') counts.toolCalls += 1
    if (ev.type === 'hook.deny') counts.hookDenies += 1
    if (ev.type === 'skill.violations') {
      counts.skillViolationEvents += 1
      const violations = ev.data?.violations
      counts.skillViolations += Array.isArray(violations) ? violations.length : (Number(ev.data?.count) || 0)
    }
    if (typeof ev.tokens === 'number') counts.tokens += ev.tokens
    if (typeof ev.durMs === 'number') counts.durationMs += ev.durMs
    if (ev.type === 'job.end') {
      outcome = { status: ev.status ?? null, exit: ev.exit ?? null, contractOk: ev.data?.contractOk ?? null, seq: ev.seq }
    }
  }

  const timeline = events.slice(-1000).map((ev) => ({
    seq: ev.seq || 0,
    tsOffsetMs: ev.tsOffsetMs ?? null,
    ts: ev.ts || null,
    type: ev.type,
    dimension: ev.dimension,
    phase: ev.phase,
    outcome: eventOutcome(ev),
    jobId: ev.jobId || null,
    status: ev.status ?? null,
    exit: ev.exit ?? null,
    contractOk: ev.data?.contractOk ?? null,
    tool: ev.tool || null,
    model: ev.model || null,
    provider: ev.provider || null,
  }))
  const first = events[0]
  const last = events[events.length - 1]
  return {
    total: events.length,
    byType,
    byDimension,
    byPhase,
    byStage,
    counts,
    firstSeq: first?.seq || 0,
    lastSeq: last?.seq || 0,
    wallMs: typeof first?.tsOffsetMs === 'number' && typeof last?.tsOffsetMs === 'number'
      ? last.tsOffsetMs - first.tsOffsetMs
      : null,
    outcome,
    timeline,
    timelineTruncated: events.length > 1000,
  }
}

// Vordefinierte Benchmarks. Die Solo-Werte stammen aus dem aufgezeichneten
// Solo-Lauf in _bench (ms-solo-Kopie + acceptance-284.mjs); der Factory-
// Trace ist das Artefakt des Treibers daneben. Nur Issues mit belegtem
// Lauf stehen hier — alles andere bleibt ehrlich "unsupported", statt
// Metriken eines fremden Traces zu zeigen.
// FACTORY_BENCH_ROOT zeigt auf das _bench-Verzeichnis neben dem Repo; ohne
// das Verzeichnis bleibt der Factory-Teil ehrlich "missing".
export function defaultPredefined() {
  const benchRoot = process.env.FACTORY_BENCH_ROOT || path.resolve(process.cwd(), '..', '_bench')
  return {
    'vercel/ms#284': {
      title: 'Roundtrip Scientific Notation',
      solo: {
        durationMs: 127000,
        acceptancePass: 11,
        acceptanceTotal: 11,
        testsPass: 170,
        changedFiles: 2,
        insertions: 23,
        deletions: 2,
        source: 'recorded solo run (_bench/ms-solo, _bench/acceptance-284.mjs)',
      },
      traceFile: path.join(benchRoot, 'factory-trace.json'),
      driverFile: path.join(benchRoot, 'factory-driver.mjs'),
    },
  }
}

export function createBenchmarkRunner({
  tickMs = 500,
  maxRuns = 20,
  driverTimeoutMs = 600000,
  predefined = defaultPredefined(),
  loadTrace,
  spawnDriver,
  nowFn = () => new Date(),
} = {}) {
  const runs = new Map()
  const timers = new Map()
  const children = new Map()
  const driverTimers = new Map()
  const inflight = new Map()
  let counter = 0
  const readTrace = loadTrace || ((file) => {
    try { return JSON.parse(readFileSync(file, 'utf8')) } catch { return null }
  })
  const spawnFn = spawnDriver || ((driverFile) => spawn(process.execPath, [driverFile], { stdio: 'ignore' }))
  const snapshot = (run) => (run ? JSON.parse(JSON.stringify(run)) : null)

  function clearDriverTimer(id) {
    const timer = driverTimers.get(id)
    if (timer) { clearTimeout(timer); driverTimers.delete(id) }
  }

  // Kind beenden heisst killen, nicht nur vergessen (haengender Treiber).
  function killChild(id) {
    clearDriverTimer(id)
    const child = children.get(id)
    if (child) {
      children.delete(id)
      try { child.kill() } catch { /* schon weg */ }
    }
    return child || null
  }

  function stop(id) {
    const timer = timers.get(id)
    if (timer) {
      clearInterval(timer)
      timers.delete(id)
    }
    if (killChild(id)) {
      const run = runs.get(id)
      if (run && run.state === 'running') {
        run.state = 'failed'
        run.driverDone = true
        run.message = 'Benchmark gestoppt'
      }
    }
  }

  function stopAll() {
    for (const id of [...timers.keys()]) stop(id)
    for (const id of [...children.keys()]) killChild(id)
    children.clear()
  }

  async function refresh(run, { final = false } = {}) {
    const existing = inflight.get(run.id)
    if (existing && !final) return existing
    if (existing && final) await existing.catch(() => {})
    const work = refreshInner(run, { final })
    inflight.set(run.id, work)
    try {
      return await work
    } finally {
      if (inflight.get(run.id) === work) inflight.delete(run.id)
    }
  }

  async function refreshInner(run, { final = false } = {}) {
    run.ticks += 1
    run.updatedAt = nowFn().toISOString()
    const def = predefined[run.issue.key]
    if (!def) {
      run.state = 'unsupported'
      run.steps.factory = 'unsupported'
      run.message = `Kein vordefinierter Benchmark fuer ${run.issue.key} registriert.`
      stop(run.id)
      return
    }
    if (def.solo) {
      run.metrics.solo = { ...def.solo }
      run.steps.solo = 'done'
    } else run.steps.solo = 'missing'
    const raw = def.traceFile ? await readTrace(def.traceFile) : null
    if (Array.isArray(raw)) {
      run.metrics.factory = summarizeEvents(raw)
      run.steps.factory = run.spawned && !run.driverDone ? 'running' : 'done'
    } else if (!run.spawned) {
      run.steps.factory = 'missing'
    }

    if (run.rerun && def.driverFile && !run.spawned) {
      // Eins nach dem anderen: zwei Treiber auf denselben Trace waeren ein Rennen.
      if (children.size > 0) {
        run.state = 'failed'
        run.driverDone = true
        run.message = 'Ein Benchmark-Treiber laeuft bereits — erst dessen Ende abwarten'
        stop(run.id)
        return
      }
      run.spawned = true
      run.steps.factory = 'running'
      run.state = 'running'
      try {
        const child = spawnFn(def.driverFile)
        children.set(run.id, child)
        const driverTimer = setTimeout(() => {
          driverTimers.delete(run.id)
          if (children.get(run.id) !== child) return
          try { child.kill() } catch { /* schon weg */ }
          children.delete(run.id)
          run.driverExit = null
          run.driverDone = true
          run.state = 'failed'
          run.message = `Benchmark-Treiber Timeout nach ${driverTimeoutMs} ms`
          stop(run.id)
        }, driverTimeoutMs)
        driverTimer.unref?.()
        driverTimers.set(run.id, driverTimer)
        child.on('exit', (code) => {
          clearDriverTimer(run.id)
          run.driverExit = code
          run.driverDone = true
          children.delete(run.id)
          void refresh(run, { final: true }).then(() => {
            run.state = code === 0 ? 'done' : 'failed'
            stop(run.id)
          })
        })
        child.on('error', () => {
          clearDriverTimer(run.id)
          run.spawned = false
          run.driverDone = true
          run.state = 'failed'
          children.delete(run.id)
          stop(run.id)
        })
      } catch {
        run.state = 'failed'
        run.spawned = false
        run.driverDone = true
        stop(run.id)
      }
      return
    }

    if (!run.spawned) {
      run.state = Array.isArray(raw) ? 'done' : 'failed'
      if (!Array.isArray(raw)) run.message = `Factory-Trace nicht gefunden: ${def.traceFile}`
      stop(run.id)
    } else if (run.driverDone && final) {
      run.state = run.driverExit === 0 ? 'done' : 'failed'
      stop(run.id)
    }
  }

  function start(issueUrl, { rerun = false } = {}) {
    const issue = parseIssueUrl(issueUrl)
    if (!issue) return null
    // Deckel gegen unbegrenztes Wachstum: aelteste fertige Laeufe fallen
    // zuerst raus; sind alle noch aktiv, lehnt der Runner ehrlich ab.
    while (runs.size >= maxRuns) {
      const oldestDone = [...runs.values()]
        .filter((candidate) => ['done', 'failed', 'unsupported'].includes(candidate.state))
        .sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt)))[0]
      if (!oldestDone) return null
      runs.delete(oldestDone.id)
      stop(oldestDone.id)
    }
    counter += 1
    const id = `bench-${issue.number}-${counter}`
    const run = {
      id,
      issue,
      rerun: Boolean(rerun),
      state: 'running',
      steps: { issue: 'done', solo: 'pending', factory: 'pending' },
      metrics: {},
      ticks: 0,
      startedAt: nowFn().toISOString(),
      updatedAt: nowFn().toISOString(),
      spawned: false,
      driverDone: false,
    }
    runs.set(id, run)
    void refresh(run)
    const timer = setInterval(() => { void refresh(run) }, tickMs)
    timer.unref?.()
    timers.set(id, timer)
    return snapshot(run)
  }

  return {
    start,
    get: (id) => snapshot(runs.get(id) || null),
    list: () => [...runs.values()]
      .sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)))
      .map(snapshot),
    refresh: (id) => {
      const run = runs.get(id)
      if (!run) return Promise.resolve(null)
      return refresh(run).then(() => snapshot(run))
    },
    stop,
    stopAll,
  }
}
