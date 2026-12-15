// Benchmark-Schleife der Debug-Oberflaeche: Issue-Link rein, Metriken im
// 500-ms-Takt raus. Vordefinierte Laeufe spielen die Aufzeichnung ab;
// jedes andere Issue startet einen echten Factory-Lauf (startIssueJob),
// Solo bleibt dann ehrlich "missing". Ohne Starter: "unsupported".
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseIssueUrl, summarizeEvents } from './benchmark-format.mjs'
import { isOpenJob, isTerminalState } from '../domain/hierarchy.mjs'

export { parseIssueUrl, summarizeEvents } from './benchmark-format.mjs'

// Vordefinierte Benchmarks. Die Solo-Werte stammen aus dem aufgezeichneten
// Solo-Lauf in _bench (ms-solo-Kopie + acceptance-284.mjs); der Factory-
// Trace ist das Artefakt des Treibers daneben. Nur Issues mit belegtem
// Lauf stehen hier — alles andere bleibt ehrlich "unsupported", statt
// Metriken eines fremden Traces zu zeigen.
// FACTORY_BENCH_ROOT zeigt auf das _bench-Verzeichnis neben dem Repo; ohne
// das Verzeichnis bleibt der Factory-Teil ehrlich "missing".
export function defaultPredefined() {
  // Default relativ zum Repo, nicht zum Startverzeichnis: `_bench` liegt
  // neben dem Repo-Root. Ein Daemon-Start aus einem anderen cwd darf den
  // Trace nicht still verlieren.
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
  const benchRoot = process.env.FACTORY_BENCH_ROOT || path.resolve(repoRoot, '..', '_bench')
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
  startIssueJob,
  loadJob,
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
    const hadChild = Boolean(killChild(id))
    const run = runs.get(id)
    // Auch ein generischer Lauf ohne Treiber-Kind endet beim Stop: sonst
    // bleibt er fuer immer `running` stehen, waehrend sein Timer laengst weg ist.
    if (run && run.state === 'running' && (hadChild || run.jobId)) {
      run.state = 'failed'
      run.driverDone = true
      run.message = 'Benchmark gestoppt'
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
      // Kein vordefinierter Lauf: Die Factory hat keine vorgegebene
      // Aufgabe — gegebenes Issue rein, echter Lauf raus (Solo bleibt
      // "missing", Metriken kommen aus der Job-Zeile, nie erfunden).
      // Ohne verdrahteten Starter bleibt es ehrlich "unsupported".
      if (!startIssueJob) {
        run.state = 'unsupported'; run.steps.factory = 'unsupported'
        run.message = `Kein vordefinierter Benchmark fuer ${run.issue.key} registriert.`
        stop(run.id); return
      }
      run.steps.solo = 'missing'
      try {
        if (!run.jobId) {
          const started = await startIssueJob(run.issue)
          run.jobId = started?.id || started?.jobId || null
          if (!run.jobId) throw new Error('kein Job gestartet')
          run.state = 'running'; run.steps.factory = 'running'
          run.message = `Factory-Lauf ${run.jobId} bearbeitet ${run.issue.key}.`
        } else {
          const rec = loadJob ? await Promise.resolve().then(() => loadJob(run.jobId)).catch(() => null) : null
          if (rec) {
            run.metrics.factory = { jobId: run.jobId, state: rec.state, exit: rec.exit ?? null, durationMs: rec.finishedAt && rec.startedAt ? Date.parse(rec.finishedAt) - Date.parse(rec.startedAt) : null }
            // Eine Wahrheit fuer "fertig" und "offen": `complete_with_errors`
            // mit Exit 96 ist offen (wartet auf Eingang), nicht gescheitert —
            // `isOpenJob`/`isTerminalState` aus der Hierarchie entscheiden.
            // `complete_with_warnings` ist kein Job-Zustand, nur Contract-Status.
            if (isOpenJob(rec)) {
              run.state = 'running'; run.steps.factory = 'running'
              run.message = `Factory-Lauf ${run.jobId} wartet auf Eingang (${rec.state}, Exit ${rec.exit ?? '?'}).`
            } else if (isTerminalState(rec.state)) {
              const done = rec.state === 'complete'
              run.state = done ? 'done' : 'failed'; run.steps.factory = run.state
              run.message = `Factory-Lauf ${run.jobId} endete als ${rec.state} (Exit ${rec.exit ?? '?'}).`
              stop(run.id)
            }
          }
        }
      } catch (error) {
        run.state = 'failed'; run.steps.factory = 'failed'
        run.message = `Factory-Lauf: ${error?.message || 'unbekannt'}`; stop(run.id)
      }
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
    void refresh(run).catch(() => {})
    const timer = setInterval(() => { void refresh(run).catch(() => {}) }, tickMs)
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
