// Ein echter Auftrag durch die Missionsstrecke: der Agent baut ein Wuerfelspiel.
//
// Aufruf: `node factory/test/dice-mission.mjs [--timeout-min 45] [--label lauf]`
//
// Kein Stub, kein Mock: echter Daemon, echter Provider, echte Mission ueber die
// HTTP-Tuer. Der Treiber baut nur die Strecke und liest mit; den Spielcode
// schreibt der Agent der Fabrik.
//
// Ausgabe: Stufenprotokoll auf stdout, Beleg nach `factory/test/.tmp/dice/`.
// Exit: 0 Mission complete und Datei da, 2 blockiert, 3 Zeit, 4 complete ohne Datei.
import path from 'node:path'
import { mkdir, writeFile, rm } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { freePort, startDaemon } from './daemon-fixture.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.tmp', 'dice')
const GAME = path.join(ROOT, 'factory', 'workspaces', 'tmp', 'dice')
const args = process.argv.slice(2)
const argOf = (name, fallback) => {
  const at = args.indexOf(name)
  return at >= 0 && args[at + 1] ? args[at + 1] : fallback
}
const LABEL = argOf('--label', 'lauf')
const TIMEOUT_MIN = Number(argOf('--timeout-min', '45'))
// `--direct` startet keine Mission, sondern einen Editor-Job ueber dieselbe
// HTTP-Tuer. Er ist der belegte Ausweichpfad, wenn die Missionskette in einer
// Stufe blockiert; der Job laeuft durch denselben Daemon und Provider.
const DIRECT = args.includes('--direct')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const GOAL = [
  'Baue ein kleines Wuerfelspiel als einzelne HTML-Datei `index.html` im Workspace.',
  'Zwei Wuerfel werden gewuerfelt, das Ergebnis wird angezeigt, ein Knopf startet neu.',
  'Die Datei laeuft ohne Build und ohne Netzwerk direkt im Browser.',
].join(' ')

const ACCEPTANCE = [
  'Im Workspace liegt eine einzelne Datei index.html.',
  'Sie zeigt zwei Wuerfel mit Augenzahl, einen Knopf zum Wuerfeln und einen Knopf zum Neustart.',
  'Nach dem Klick aendert sich das Ergebnis sichtbar; Neustart setzt es zurueck.',
].join(' ')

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

if (existsSync(TMP) && !args.includes('--keep')) await rm(TMP, { recursive: true, force: true })
await mkdir(TMP, { recursive: true })
if (!existsSync(GAME)) await mkdir(GAME, { recursive: true })

const port = await freePort()
const daemon = await startDaemon({
  root: ROOT,
  dataDir: TMP,
  name: LABEL,
  port,
  env: {
    FACTORY_PROVIDER: 'nvidia',
    // Echter Key explizit (die Fixture leert Shell-Keys hermetisch).
    // Kein Modell-Pin: die Mission routet ueber den Factory-Router
    // (Mindestkontext-Guard gegen 4k-Modelle inklusive).
    NVIDIA_API_KEY: process.env.NVIDIA_API_KEY || '',
    // Ein Arbeiter: der Schluessel meldet ein Fenster von 7 Anfragen. Zwei
    // Wellen gleichzeitig leeren es sofort, und der Job stirbt mit Exit 3.
    FACTORY_WORKERS: '1',
    FACTORY_RPM_LIMIT: '40',
    FACTORY_KEY_WAIT_MS: '600000',
    FACTORY_TOKEN: '',
    FACTORY_TOKEN_REQUIRED: '',
    FACTORY_BASE_URL: '',
    NVIDIA_BASE_URL: '',
    AGNES_BASE_URL: '',
    FACTORY_WORKSPACES: `dice=${GAME}|rw`,
  },
})
await daemon.ready()

const evidence = {
  kind: 'dice-mission',
  label: LABEL,
  startedAt: new Date().toISOString(),
  goal: GOAL,
  acceptance: ACCEPTANCE,
  workspace: 'dice',
}
let exitCode = 1
let session = null
let missionId = null
let directJobId = null

try {
  // Ein frisches Datenverzeichnis hat keinen Modell-Pool; ohne Eintrag endet
  // jede Mission mit Exit 94 "kein routbares Pool-Modell". Der Pool wird hier
  // ueber die dokumentierte Tuer gefuellt, nicht per DB-Insert.
  evidence.pool = []
  for (const model of ['nvidia/nemotron-3.5-lightning-30b-a3b', 'nvidia/nemotron-3.5-super-vl-120b-a12b']) {
    const seeded = await post(`${daemon.base}/api/config/models`, { provider: 'nvidia', model, pool: true })
    evidence.pool.push({ model, status: seeded.status, saved: Boolean(seeded.body?.saved) })
  }

  const created = await post(`${daemon.base}/api/sessions`, { name: `Wuerfel ${LABEL}`, project: 'dice', workspace: 'dice' })
  session = created.body
  if (created.status !== 200 && created.status !== 201) throw new Error(`Session: HTTP ${created.status} ${JSON.stringify(created.body).slice(0, 200)}`)
  evidence.session = { id: session?.id, status: created.status, workspace: session?.workspace }

  if (DIRECT) {
    const queued = await post(`${daemon.base}/api/jobs`, {
      role: 'editor',
      task: `${GOAL}\n\nSchreibe index.html selbst mit write_file. Eine Datei, kein Build, keine externen Assets.`,
      acceptance: ACCEPTANCE,
      sessionId: session?.id,
    })
    directJobId = queued.body?.id || queued.body?.job?.id || null
    evidence.jobStart = { status: queued.status, id: directJobId }
    if (queued.status !== 202 || !directJobId) throw new Error(`Job nicht gestartet: HTTP ${queued.status} ${JSON.stringify(queued.body).slice(0, 200)}`)
    // Ein Editor ohne Edit-Scope schreibt nichts; die Freigabe geht ueber die
    // dokumentierte Tuer.
    const released = await post(`${daemon.base}/api/jobs/${directJobId}/release`, { scope: 'edit', note: 'Wuerfelspiel: Schreiben im Workspace freigegeben.' })
    evidence.jobRelease = { status: released.status }
    console.log(`JOB ${directJobId}`)
  } else {
  const started = await post(`${daemon.base}/api/missions`, { goal: GOAL, sessionId: session?.id, acceptance: ACCEPTANCE })
  missionId = started.body?.mission?.id || started.body?.id
  evidence.missionStart = { status: started.status, id: missionId }
  if (![200, 201, 202].includes(started.status) || !missionId) {
    throw new Error(`Mission nicht gestartet: HTTP ${started.status} ${JSON.stringify(started.body).slice(0, 300)}`)
  }
  console.log(`MISSION ${missionId}`)
  }

  const deadline = Date.now() + TIMEOUT_MIN * 60 * 1000
  const journal = []
  let signature = ''
  while (Date.now() < deadline) {
    if (DIRECT) {
      const found = await json(`${daemon.base}/api/jobs/${directJobId}`)
      const job = found.body?.job || found.body
      const state = String(job?.state || '')
      if (state !== signature) {
        console.log(`JOB ${state} exit=${job?.exit ?? '-'}`)
        signature = state
      }
      if (['complete', 'failed', 'blocked', 'cancelled'].includes(state)) break
      await sleep(10000)
      continue
    }
    const current = await json(`${daemon.base}/api/missions/${missionId}`)
    const mission = current.body?.mission || current.body
    const state = String(mission?.state || '')
    const stage = String(mission?.stage || '')
    const next = `${state}/${stage}/${mission?.revision}`
    if (next !== signature) {
      journal.push({ at: new Date().toISOString(), state, stage, revision: mission?.revision, error: mission?.error || null })
      console.log(`MISSION ${state}/${stage} rev=${mission?.revision}${mission?.error ? ` — ${String(mission.error).slice(0, 160)}` : ''}`)
      signature = next
    }
    if (['complete', 'failed', 'cancelled', 'blocked'].includes(state)) break
    await sleep(10000)
  }

  let mission = null
  if (DIRECT) {
    const found = await json(`${daemon.base}/api/jobs/${directJobId}`)
    const job = found.body?.job || found.body
    evidence.job = { id: directJobId, state: job?.state, exit: job?.exit ?? null, error: String(job?.error || '').slice(0, 300) }
    const finished = String(job?.state || '') === 'complete'
    mission = {
      state: finished ? 'complete' : (['failed', 'blocked', 'cancelled'].includes(String(job?.state)) ? 'blocked' : 'timeout'),
      stage: 'direct',
      error: job?.error || null,
      journal: [],
    }
  } else {
    const final = await json(`${daemon.base}/api/missions/${missionId}`)
    mission = final.body?.mission || final.body
  }
  const trace = await json(`${daemon.base}/api/trace?since=0&limit=20000`)
  const events = trace.body?.events || []
  const byType = {}
  for (const event of events) byType[event.type] = (byType[event.type] || 0) + 1
  const done = events.filter((event) => event.type === 'routing.done')
  const status = await json(`${daemon.base}/api/status`)
  const jobs = status.body?.jobs || []

  evidence.mission = {
    id: missionId,
    state: mission?.state,
    stage: mission?.stage,
    revision: mission?.revision,
    error: mission?.error || null,
    journal,
  }
  evidence.jobs = {
    total: jobs.length,
    byRole: jobs.reduce((map, job) => { map[job.role] = (map[job.role] || 0) + 1; return map }, {}),
    failed: jobs.filter((job) => ['failed', 'blocked'].includes(job.state))
      .map((job) => ({ id: job.id, role: job.role, state: job.state, exit: job.exit, error: String(job.error || '').slice(0, 300) })),
  }
  evidence.trace = {
    rows: events.length,
    routingCalls: done.length,
    tokens: done.reduce((sum, event) => sum + Number((event.data || event).tokens || 0), 0),
    providers: [...new Set(done.map((event) => (event.data || event).provider).filter(Boolean))],
    models: [...new Set(done.map((event) => (event.data || event).modell || (event.data || event).model).filter(Boolean))],
    byType,
  }
  const file = path.join(GAME, 'index.html')
  evidence.game = { path: path.relative(ROOT, file), exists: existsSync(file), bytes: existsSync(file) ? (await import('node:fs')).statSync(file).size : 0 }

  if (mission?.state === 'blocked') exitCode = 2
  else if (mission?.state !== 'complete') exitCode = 3
  else if (!evidence.game.exists) exitCode = 4
  else exitCode = 0
} catch (error) {
  evidence.crash = String(error?.stack || error)
  exitCode = 1
} finally {
  evidence.finishedAt = new Date().toISOString()
  evidence.exit = exitCode
  evidence.daemonLog = daemon.log().slice(-3000)
  await writeFile(path.join(TMP, `evidence-${LABEL}.json`), `${JSON.stringify(evidence, null, 2)}\n`)
  console.log(`ERGEBNIS ${LABEL}: exit=${exitCode} state=${evidence.mission?.state || 'crash'} tokens=${evidence.trace?.tokens || 0} datei=${evidence.game?.exists ? 'ja' : 'nein'}`)
  await daemon.stop()
}
process.exit(exitCode)
