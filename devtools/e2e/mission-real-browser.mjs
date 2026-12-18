// Echte-Mission-E2E (F2): Drei reale Missionen laufen ueber echte API-Aufrufe,
// Runtime-Funktionen und Werkzeuge (write_file). Die Erweiterungs-Mission
// schreibt eine echte Datei, erzeugt eine Lieferung und wendet sie per API auf
// ein getrenntes Ziel an. Eine Fehler-Mission scheitert in Stufe plan, eine
// zweite erst in der Mitte nach dem Schreiben (adversarial-review); beide
// muessen isoliert bleiben. Fake-LLM liefert nur deterministische Antworten
// und Werkzeugaufrufe; HTTP, Runtime, Store, Events, SSE, Tools, Dateien und
// Apply sind real. Keine echten Keys.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createStore } from '../../factory/runtime/store.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createRuntime } from '../../factory/runtime/service.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { createAuthWall } from '../../factory/api/auth.mjs'
import { createApiServer } from '../../factory/api/server.mjs'
import {
  TARGET_FILE, MID_FILE, FAIL_MARKER, MID_FAIL_MARKER, FAIL_GOAL, MID_FAIL_GOAL, GOAL,
  BASELINE, EXTENDED, MID_BASELINE, MID_EXTENDED, STAGES, ROLES, MODELS, PROVIDERS, KEY_VALUES,
  createFakeLlm, traceJob,
} from './mission-real-fixtures.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const OUT_DIR = path.join(ROOT, '.freebuff', 'context')
const TRACE_FILE = path.join(OUT_DIR, 'f2-real-mission-trace.json')
const LOG_FILE = path.join(OUT_DIR, 'f2-real-mission.log')
const TOKEN = 'e2e-real-mission-token'
const checks = [], apiTrace = [], llmCalls = [], toolCalls = [], logLines = []
let startedAt = Date.now()
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const emit = (line) => { logLines.push(line); console.log(line) }

function check(condition, label, detail = '') {
  const ok = Boolean(condition)
  checks.push({ label, ok, detail: detail ? String(detail) : '' })
  if (!ok) throw new Error(`${label}${detail ? `: ${detail}` : ''}`)
  emit(`PASS ${label}${detail ? ` — ${detail}` : ''}`)
}

async function apiCall(baseUrl, route, { method = 'GET', body, token = TOKEN } = {}) {
  const headers = { accept: 'application/json' }
  if (token) headers.authorization = `Bearer ${token}`
  const init = { method, headers }
  if (body !== undefined) {
    headers['content-type'] = 'application/json'
    init.body = JSON.stringify(body)
  }
  const res = await fetch(`${baseUrl}${route}`, init)
  const text = await res.text()
  let json = null
  try { json = JSON.parse(text) } catch { json = null }
  const entry = { n: apiTrace.length + 1, method, route, status: res.status, bytes: text.length, atMs: Date.now() - startedAt }
  if (json && typeof json === 'object' && json.error) {
    entry.code = json.code ?? null
    entry.error = json.error
  }
  if (body && body.goal) entry.goal = body.goal.slice(0, 80)
  apiTrace.push(entry)
  return { status: res.status, json, text }
}

async function waitFor(predicate, timeoutMs, label) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) { if (predicate()) return; await sleep(10) }
  throw new Error(`Timeout: ${label}`)
}

async function waitMission(baseUrl, id, doneWhen, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs
  let last = null
  while (Date.now() < deadline) {
    const res = await apiCall(baseUrl, `/api/missions/${encodeURIComponent(id)}`)
    if (res.status !== 200 || !res.json?.mission) throw new Error(`GET Mission ${id}: HTTP ${res.status}`)
    last = res.json.mission
    if (doneWhen(last)) return last
    if (['failed', 'blocked', 'done'].includes(last.state)) throw new Error(`Mission ${id} endete unerwartet: ${last.state} (${last.stage})`)
    await sleep(20)
  }
  throw new Error(`Mission ${id} Timeout: ${JSON.stringify(last)}`)
}

async function waitNoActiveJobs(baseUrl, timeoutMs = 3000) {
  const deadline = Date.now() + timeoutMs
  let jobs = []
  while (Date.now() < deadline) {
    const res = await apiCall(baseUrl, '/api/jobs')
    if (res.status === 200) {
      jobs = res.json.jobs || []
      if (!jobs.some((job) => ['running', 'queued'].includes(job.state))) return jobs
    }
    await sleep(15)
  }
  throw new Error(`Haengende Jobs: ${jobs.filter((job) => ['running', 'queued'].includes(job.state)).map((job) => job.id).join(', ')}`)
}

function startSse(baseUrl, token, out) {
  const controller = new AbortController()
  const done = (async () => {
    const res = await fetch(`${baseUrl}/api/events/stream?after=0`, { headers: { authorization: `Bearer ${token}`, accept: 'text/event-stream' }, signal: controller.signal })
    out.status = res.status
    if (!res.ok || !res.body) throw new Error(`SSE HTTP ${res.status}`)
    const reader = res.body.getReader(), decoder = new TextDecoder()
    let buffer = ''
    try {
      while (true) {
        const { value, done: ended } = await reader.read()
        if (ended) break
        buffer += decoder.decode(value, { stream: true })
        for (let cut = buffer.indexOf('\n\n'); cut >= 0; cut = buffer.indexOf('\n\n')) {
          const frame = buffer.slice(0, cut)
          buffer = buffer.slice(cut + 2)
          const data = frame.split('\n').filter((line) => line.startsWith('data: ')).map((line) => line.slice(6)).join('\n')
          if (data) out.frames.push(JSON.parse(data))
        }
      }
    } catch (error) { if (!controller.signal.aborted) out.error = String(error?.message || error) }
  })()
  return { frames: out.frames, stop: async () => { controller.abort(); await done.catch(() => {}) } }
}

async function main() {
  startedAt = Date.now()
  fs.mkdirSync(OUT_DIR, { recursive: true })
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-real-mission-'))
  const workspaceRoot = path.join(base, 'workspace')
  const targetDir = path.join(base, 'target')
  const dataDir = path.join(base, 'data')
  for (const dir of [workspaceRoot, targetDir, dataDir]) fs.mkdirSync(dir, { recursive: true })
  const workspaceFile = path.join(workspaceRoot, TARGET_FILE)
  const targetFile = path.join(targetDir, TARGET_FILE)
  const midWorkspaceFile = path.join(workspaceRoot, MID_FILE)
  const midTargetFile = path.join(targetDir, MID_FILE)
  for (const root of [workspaceRoot, targetDir]) {
    fs.mkdirSync(path.dirname(path.join(root, TARGET_FILE)), { recursive: true })
    fs.writeFileSync(path.join(root, TARGET_FILE), BASELINE, 'utf8')
  }
  fs.mkdirSync(path.dirname(midWorkspaceFile), { recursive: true })
  fs.writeFileSync(midWorkspaceFile, MID_BASELINE, 'utf8')
  const rolesDir = path.join(ROOT, 'factory', 'roles')
  let store = null
  let server = null
  let sse = null
  let failure = null
  const run = {
    schema: 'f2.real-mission-trace/v2',
    generatedAt: new Date().toISOString(),
    fake: 'Fake-LLM liefert nur deterministische Modellantworten und write_file-Aufrufe (kein Netz, keine echten Keys).',
    real: ['HTTP-API', 'Auth-Wand', 'Runtime/Turn', 'Store (SQLite-Datei)', 'Event-Log (JSONL)', 'SSE', 'Werkzeuge/Workspace-Dateien', 'Deliverable/Apply', 'node --check'],
    scenarios: {},
    jobs: [],
    toolCalls,
  }
  let sseOut = { status: null, frames: [], error: null }
  try {
    let tick = 1_700_000_000_000
    const now = () => { tick += 1; return tick }
    store = createStore({ file: path.join(dataDir, 'factory.db'), now })
    const eventLog = createEventLog({ file: path.join(dataDir, 'events.jsonl'), now })
    const workspace = createWorkspace({ root: workspaceRoot })
    const skillEngine = createSkillEngine({ libraryDir: path.join(ROOT, 'factory', 'skill'), rolesDir })
    const runtime = createRuntime({
      store, eventLog, workspace, applyDir: targetDir,
      config: { maxSteps: 6, budgets: { requestTimeoutMs: 5000 } },
      skillEngine, llm: createFakeLlm(llmCalls, toolCalls), providers: PROVIDERS,
      env: {}, getValues: (name) => KEY_VALUES[name] ?? [],
      root: base, rolesDir, now,
    })
    server = createApiServer({
      runtime, auth: createAuthWall({ host: '127.0.0.1', token: TOKEN }),
      autoTick: true, now,
    })
    const started = await server.start({ port: 0, host: '127.0.0.1' })
    run.server = { url: started.url, port: started.port, autoTick: true }
    sse = startSse(started.url, TOKEN, sseOut)
    await waitFor(() => sseOut.status === 200, 3000, 'SSE-Verbindung')
    check(sseOut.status === 200, 'SSE-Strom /api/events/stream verbindet real', `HTTP ${sseOut.status}`)

    // 1) Fehlerfall: Mission A scheitert absichtlich im ersten Modellaufruf (plan).
    const failPost = await apiCall(started.url, '/api/missions', { method: 'POST', body: { goal: FAIL_GOAL } })
    check(failPost.status === 201 && failPost.json?.mission?.id, 'Fehler-Mission per POST /api/missions angelegt', `HTTP ${failPost.status}`)
    const failId = failPost.json.mission.id
    const failedMission = await waitMission(started.url, failId, (mission) => mission.state === 'failed')
    check(failedMission.state === 'failed' && failedMission.stageIndex === 0 && failedMission.stage === 'plan', 'Fehler-Mission endet sauber als failed auf Stufe plan', `${failedMission.state}/${failedMission.stage}`)
    const jobsAfterFail = await waitNoActiveJobs(started.url)
    const failJobs = jobsAfterFail.filter((job) => job.missionId === failId)
    check(failJobs.length === 1, 'Fehler-Mission hat genau einen Job', `jobs=${failJobs.length}`)
    const failJob = failJobs[0]
    check(failJob.state === 'failed' && failJob.exit === 90 && failJob.result?.code === 'provider_unavailable', 'Fehler-Job traegt Exit 90 und provider_unavailable', `${failJob.state}/${failJob.exit}/${failJob.result?.code}`)
    check(String(failJob.result?.error || '').includes('Isolierter E2E-Modellfehler'), 'Fehlertext nennt die Ursache klar', failJob.result?.error)
    check(fs.readFileSync(workspaceFile, 'utf8') === BASELINE, 'Fehler-Mission veraendert die Workspace-Datei nicht')
    check(fs.readFileSync(targetFile, 'utf8') === BASELINE, 'Fehler-Mission veraendert das Zielverzeichnis nicht')
    const failEventsRes = await apiCall(started.url, '/api/events?after=0')
    const failEvents = failEventsRes.json.events
    check(failEvents.some((event) => event.jobId === failJob.id && event.type === 'job.failed'), 'Event-Log belegt job.failed fuer den Fehler-Job')
    check(!failEvents.some((event) => event.jobId === failJob.id && event.type === 'delivery.created'), 'Fehler-Job erzeugt keine Lieferung')
    run.scenarios.failureIsolation = {
      goal: FAIL_GOAL, missionId: failId, state: failedMission.state, stage: failedMission.stage,
      jobId: failJob.id, jobState: failJob.state, exit: failJob.exit,
      resultCode: failJob.result?.code ?? null, error: failJob.result?.error ?? null,
      workspaceUnchanged: true, targetUnchanged: true,
    }

    // 2) Echte Erweiterungs-Mission: 7 Stufen, write_file, Deliverable, Apply.
    const post = await apiCall(started.url, '/api/missions', { method: 'POST', body: { goal: GOAL } })
    check(post.status === 201 && post.json?.mission?.id, 'Echte Mission per POST /api/missions gestartet', `HTTP ${post.status}`)
    const missionId = post.json.mission.id
    check(post.json.mission.stage === 'plan' && post.json.mission.state === 'active' && post.json.mission.jobIds?.length === 1, 'Mission startet auf Stufe plan mit einem Job')
    const doneMission = await waitMission(started.url, missionId, (mission) => mission.state === 'done')
    check(doneMission.state === 'done' && doneMission.stage === 'push' && doneMission.stageIndex === 6 && doneMission.jobIds?.length === 7, 'Mission durchlaeuft alle 7 Stufen bis done', `${doneMission.state}/${doneMission.stage}/${doneMission.jobIds?.length}`)
    const allJobs = await waitNoActiveJobs(started.url)
    check(!allJobs.some((job) => job.state === 'running' || job.state === 'queued'), 'Kein Job bleibt running oder queued', `jobs=${allJobs.length}`)
    const missionJobs = allJobs.filter((job) => job.missionId === missionId)
    check(missionJobs.map((job) => job.stage).join(',') === STAGES.join(','), 'Stufenfolge ist exakt plan bis push', missionJobs.map((job) => job.stage).join(','))
    check(missionJobs.map((job) => job.role).join(',') === ROLES.join(','), 'Rollenfolge ist exakt Orchestrator bis Publish', missionJobs.map((job) => job.role).join(','))
    check(missionJobs.every((job) => ['complete', 'complete_with_warnings'].includes(job.state) && job.exit === 0), 'Alle 7 Missions-Jobs enden erfolgreich mit Exit 0', missionJobs.map((job) => `${job.stage}:${job.state}/${job.exit}`).join(' '))
    check(missionJobs.map((job) => job.result?.provider?.model).join(',') === MODELS.join(','), 'Provider-Pool rotiert Modelle und Pruefrollen meiden das Ersteller-Modell', missionJobs.map((job) => job.result?.provider?.model).join(','))
    const editorJob = missionJobs.find((job) => job.stage === 'implement')
    const reviewJobs = missionJobs.filter((job) => ['plan-review', 'adversarial-review', 'harden', 'final-gate'].includes(job.stage))
    check(reviewJobs.every((job) => job.result?.provider?.model !== editorJob.result?.provider?.model), 'Keine Pruefrolle nutzt das Editor-Modell', reviewJobs.map((job) => `${job.stage}:${job.result?.provider?.model}`).join(' '))

    const extensionCalls = llmCalls.filter((call) => !call.failed && !call.goal.includes(MID_FAIL_MARKER))
    check(extensionCalls.length === 8, 'Fake-LLM wurde fuer die Erweiterungs-Mission genau 8x gerufen (Editor mit Werkzeugschritt)', `calls=${extensionCalls.length}`)
    check(extensionCalls.filter((call) => call.role === 'editor').length === 2, 'Editor nutzt zwei echte Modellschritte (write_file, dann Vertrag)')
    check(extensionCalls.filter((call) => call.role === 'editor').every((call) => call.toolNames.includes('write_file')), 'Editor bekommt write_file als Werkzeug angeboten')
    check(extensionCalls.filter((call) => call.role !== 'editor').every((call) => !call.toolNames.includes('write_file')), 'Andere Rollen bekommen kein write_file angeboten')
    check(extensionCalls.every((call) => call.apiKeyPresent === true), 'Alle Modellaufrufe nutzen aufgeloeste Key-Slots (Werte nicht geloggt)')

    const writtenWorkspace = fs.readFileSync(workspaceFile, 'utf8')
    check(writtenWorkspace === EXTENDED, 'Echter write_file-Toolcall erweitert die Workspace-Datei auf Platte')
    const syntax = spawnSync(process.execPath, ['--check', workspaceFile], { encoding: 'utf8' })
    check(syntax.status === 0, 'Workspace-Datei ist syntaktisch gueltig (node --check)', (syntax.stderr || '').trim())

    const dlvRes = await apiCall(started.url, `/api/jobs/${encodeURIComponent(editorJob.id)}/deliverable`)
    check(dlvRes.status === 200 && dlvRes.json?.id && dlvRes.json.files?.includes(TARGET_FILE), 'GET /api/jobs/:id/deliverable liefert echte Lieferung', `HTTP ${dlvRes.status}`)
    check(String(dlvRes.json.patch || '').includes('+export function multiply'), 'Liefer-Patch enthaelt die neue multiply-Funktion')
    check(String(dlvRes.json.patch || '').includes('-') && String(dlvRes.json.patch || '').includes(`--- a/${TARGET_FILE}`), 'Liefer-Patch ist ein echter Unified Diff gegen die Basis')
    const dlvId = dlvRes.json.id
    const listBefore = await apiCall(started.url, '/api/deliverables')
    check(listBefore.status === 200 && listBefore.json.deliverables?.some((entry) => entry.id === dlvId && entry.applied === false), 'Lieferung ist vor Apply als nicht angewendet sichtbar')
    check(fs.readFileSync(targetFile, 'utf8') === BASELINE, 'Ziel-Datei ist vor Apply noch im Basisstand')

    const applied = await apiCall(started.url, `/api/deliverables/${encodeURIComponent(dlvId)}/apply`, { method: 'POST' })
    check(applied.status === 200 && applied.json?.applied?.includes(TARGET_FILE), 'POST /api/deliverables/:id/apply wendet die Lieferung real an', `HTTP ${applied.status}`)
    check(applied.json?.target === 'target' && typeof applied.json?.appliedAt === 'string', 'Apply nennt getrenntes Ziel und Zeitstempel', `${applied.json?.target}/${applied.json?.appliedAt}`)
    const appliedTarget = fs.readFileSync(targetFile, 'utf8')
    check(appliedTarget === EXTENDED, 'Ziel-Datei auf Platte enthaelt nach Apply die echte Erweiterung')
    const targetSyntax = spawnSync(process.execPath, ['--check', targetFile], { encoding: 'utf8' })
    check(targetSyntax.status === 0, 'Angewendete Ziel-Datei ist syntaktisch gueltig (node --check)')
    const again = await apiCall(started.url, `/api/deliverables/${encodeURIComponent(dlvId)}/apply`, { method: 'POST' })
    check(again.status === 409 && again.json?.code === 'already_applied', 'Zweites Apply wird mit 409 already_applied abgewiesen', `HTTP ${again.status}/${again.json?.code}`)
    check(fs.readFileSync(targetFile, 'utf8') === EXTENDED, 'Abgewiesenes zweites Apply laesst die Ziel-Datei unveraendert')
    const listAfter = await apiCall(started.url, '/api/deliverables')
    const listed = listAfter.json.deliverables?.find((entry) => entry.id === dlvId)
    check(listed?.applied === true && typeof listed?.appliedAt === 'string', 'Lieferung ist nach Apply als angewendet persistiert')

    // 3) Mitte-Fehler: Editor schreibt real, Evil-Twin scheitert danach; nichts leckt ins Ziel.
    const midPost = await apiCall(started.url, '/api/missions', { method: 'POST', body: { goal: MID_FAIL_GOAL } })
    check(midPost.status === 201 && midPost.json?.mission?.id, 'Mitte-Fehler-Mission per POST /api/missions gestartet', `HTTP ${midPost.status}`)
    const midId = midPost.json.mission.id
    const midMission = await waitMission(started.url, midId, (mission) => mission.state === 'failed')
    check(midMission.state === 'failed' && midMission.stage === 'adversarial-review' && midMission.stageIndex === 3, 'Mitte-Fehler-Mission scheitert erst nach implement auf Stufe adversarial-review', `${midMission.state}/${midMission.stage}/${midMission.stageIndex}`)
    const jobsAfterMid = await waitNoActiveJobs(started.url)
    check(!jobsAfterMid.some((job) => job.state === 'running' || job.state === 'queued'), 'Kein Job bleibt nach Mitte-Fehler running oder queued', `jobs=${jobsAfterMid.length}`)
    const midJobs = jobsAfterMid.filter((job) => job.missionId === midId)
    check(midJobs.map((job) => job.stage).join(',') === 'plan,plan-review,implement,adversarial-review', 'Mitte-Fehler-Mission lief bis implement und stoppte dann', midJobs.map((job) => `${job.stage}:${job.state}`).join(' '))
    const midEditorJob = midJobs.find((job) => job.stage === 'implement')
    const midFailJob = midJobs.find((job) => job.stage === 'adversarial-review')
    check(midEditorJob?.state === 'complete' && midEditorJob?.exit === 0 && midFailJob?.state === 'failed' && midFailJob?.exit === 90 && midFailJob?.result?.code === 'provider_unavailable', 'Mitte-Fehler: Editor fertig, Evil-Twin scheitert mit Exit 90/provider_unavailable', `${midEditorJob?.state}/${midFailJob?.state}/${midFailJob?.exit}/${midFailJob?.result?.code}`)
    check(String(midFailJob?.result?.error || '').includes('Isolierter E2E-Modellfehler in der Mitte'), 'Mitte-Fehlertext nennt die Ursache klar', midFailJob?.result?.error)
    const midWritten = fs.readFileSync(midWorkspaceFile, 'utf8')
    check(midWritten === MID_EXTENDED, 'Mitte-Fehler: echter write_file-Aufruf schreibt die Mittendatei im Workspace', `bytes=${midWritten.length}`)
    const midSyntax = spawnSync(process.execPath, ['--check', midWorkspaceFile], { encoding: 'utf8' })
    check(midSyntax.status === 0, 'Mittendatei im Workspace ist syntaktisch gueltig (node --check)', (midSyntax.stderr || '').trim())
    check(fs.readFileSync(workspaceFile, 'utf8') === EXTENDED, 'Mitte-Fehler laesst die Rechner-Datei im Workspace unveraendert')
    check(fs.readFileSync(targetFile, 'utf8') === EXTENDED, 'Mitte-Fehler laesst die angewendete Ziel-Datei unveraendert')
    check(!fs.existsSync(midTargetFile), 'Mitte-Fehler erzeugt keine Datei im getrennten Ziel')
    const midDlvRes = await apiCall(started.url, `/api/jobs/${encodeURIComponent(midEditorJob.id)}/deliverable`)
    check(midDlvRes.status === 200 && midDlvRes.json?.files?.includes(MID_FILE) && String(midDlvRes.json.patch || '').includes('+export const mid = 2'), 'Mitte-Fehler: Editor-Lieferung existiert real, ist aber nicht angewendet', `HTTP ${midDlvRes.status}`)
    const midDlvId = midDlvRes.json.id
    const midList = await apiCall(started.url, '/api/deliverables')
    check(midList.status === 200 && midList.json.deliverables?.some((entry) => entry.id === midDlvId && entry.applied === false), 'Mitte-Lieferung bleibt als nicht angewendet sichtbar')
    const midEventsRes = await apiCall(started.url, '/api/events?after=0')
    const midEvents = midEventsRes.json.events
    check(midEvents.some((event) => event.jobId === midEditorJob.id && event.type === 'delivery.created') && !midEvents.some((event) => event.jobId === midEditorJob.id && event.type === 'delivery.applied'), 'Mitte-Fehler: delivery.created ohne delivery.applied')
    check(midEvents.some((event) => event.jobId === midFailJob.id && event.type === 'job.failed'), 'Mitte-Fehler: job.failed im Event-Log')
    const midMissionFinal = await apiCall(started.url, `/api/missions/${encodeURIComponent(midId)}`)
    check(midMissionFinal.json?.mission?.state === 'failed', 'Mitte-Fehler-Mission bleibt failed')
    const extMissionFinal = await apiCall(started.url, `/api/missions/${encodeURIComponent(missionId)}`)
    check(extMissionFinal.json?.mission?.state === 'done', 'Erfolgreiche Erweiterungs-Mission bleibt nach Mitte-Fehler done')
    run.scenarios.midFailureIsolation = {
      goal: MID_FAIL_GOAL, missionId: midId, state: midMission.state, stage: midMission.stage, stageIndex: midMission.stageIndex,
      jobIds: midMission.jobIds, editorJobId: midEditorJob.id, failedJobId: midFailJob.id,
      resultCode: midFailJob.result?.code ?? null, error: midFailJob.result?.error ?? null,
      deliverableId: midDlvId, workspaceMidChanged: true, targetMidAbsent: true, calculatorTargetUnchanged: true,
    }

    const midCalls = llmCalls.filter((call) => call.goal.includes(MID_FAIL_MARKER))
    check(midCalls.filter((call) => !call.failed).length === 4 && midCalls.filter((call) => call.failed).length === 1, 'Mitte-Fehler rief vier erfolgreiche Modellschritte und einen isolierten Fehlschlag', `ok=${midCalls.filter((call) => !call.failed).length}/failed=${midCalls.filter((call) => call.failed).length}`)
    check(midCalls.find((call) => call.failed)?.role === 'evil-twin', 'Mitte-Fehler scheiterte in der Evil-Twin-Pruefung')
    const failedCalls = llmCalls.filter((call) => call.failed)
    check(failedCalls.length === 2 && failedCalls.some((call) => call.role === 'orchestrator' && call.goal.includes(FAIL_MARKER)) && failedCalls.some((call) => call.role === 'evil-twin' && call.goal.includes(MID_FAIL_MARKER)), 'Beide Fehlerfaelle scheiterten isoliert in ihrer jeweiligen Rolle')
    check(toolCalls.length === 2 && toolCalls.every((call) => call.name === 'write_file' && String(call.toolResult || '').includes('"written":true')), 'Debug-Trace enthaelt beide echten write_file-Toolaufrufe mit Werkzeugantwort', `toolCalls=${toolCalls.length}`)
    check(toolCalls.some((call) => call.path === TARGET_FILE) && toolCalls.some((call) => call.path === MID_FILE), 'Tool-Trace nennt beide real geschriebenen Pfade', toolCalls.map((call) => call.path).join(', '))

    const snapshotRes = await apiCall(started.url, '/api/snapshot')
    const snap = snapshotRes.json
    check(snapshotRes.status === 200 && snap.missions?.find((mission) => mission.id === missionId)?.state === 'done' && snap.missions?.find((mission) => mission.id === failId)?.state === 'failed' && snap.missions?.find((mission) => mission.id === midId)?.state === 'failed', 'Snapshot zeigt alle drei Missionen mit ihren echten Zustaenden')
    check(snap.jobs?.length === 12 && snap.deliverables?.some((entry) => entry.id === dlvId && entry.applied === true && entry.jobId === editorJob.id) && snap.deliverables?.some((entry) => entry.id === midDlvId && entry.applied === false && entry.jobId === midEditorJob.id), 'Snapshot enthaelt 12 Jobs, angewendete und nicht angewendete Lieferung')
    check(snap.apply?.ready === true, 'Snapshot meldet Apply-Ziel bereit')

    const finalEventsRes = await apiCall(started.url, '/api/events?after=0')
    const events = finalEventsRes.json.events
    check(events.length > 20 && events.every((event, index) => event.seq === index + 1), 'Event-Log hat lueckenlose monotone Sequenz', `events=${events.length}`)
    const completedMissionJobs = missionJobs.filter((job) => events.some((event) => event.jobId === job.id && event.type === 'job.completed'))
    check(completedMissionJobs.length === 7, 'Jeder der 7 Missions-Jobs hat ein job.completed-Event', `completed=${completedMissionJobs.length}`)
    check(events.filter((event) => missionJobs.some((job) => job.id === event.jobId) && event.type === 'provider.resolved').length === 7, 'Sieben provider.resolved-Events fuer die Missions-Jobs')
    check(events.some((event) => event.jobId === editorJob.id && event.type === 'delivery.created' && event.payload?.deliveryId === dlvId), 'delivery.created-Event verweist auf die echte Lieferung')
    check(events.some((event) => event.jobId === editorJob.id && event.type === 'delivery.applied' && event.payload?.deliveryId === dlvId), 'delivery.applied-Event belegt die Anwendung')
    const failStateFinal = await apiCall(started.url, `/api/missions/${encodeURIComponent(failId)}`)
    check(failStateFinal.json?.mission?.state === 'failed', 'Fehler-Mission bleibt nach den Folge-Missionen isoliert failed')

    await waitFor(() => sse.frames.length >= events.length, 2500, 'SSE-Frames vollstaendig')
    await sse.stop()
    const sseSeqs = sse.frames.map((event) => event.seq)
    check(sse.frames.length === events.length && sseSeqs.every((seq, index) => seq === index + 1), 'SSE liefert jedes Event lueckenlos in Reihenfolge', `frames=${sse.frames.length}/${events.length}`)
    check(sse.frames.every((event, index) => event.type === events[index].type), 'SSE-Eventtypen stimmen mit GET /api/events ueberein')

    const hasCall = (method, pattern, status) => apiTrace.some((call) => call.method === method && pattern.test(call.route) && call.status === status)
    check(hasCall('POST', /^\/api\/missions$/, 201), 'API-Beleg: POST /api/missions 3x mit 201')
    check(hasCall('GET', /^\/api\/missions\/[^/]+$/, 200), 'API-Beleg: GET /api/missions/:id mit 200')
    check(hasCall('GET', /^\/api\/jobs$/, 200), 'API-Beleg: GET /api/jobs mit 200')
    check(hasCall('GET', /^\/api\/jobs\/[^/]+\/deliverable$/, 200), 'API-Beleg: GET /api/jobs/:id/deliverable mit 200')
    check(hasCall('GET', /^\/api\/deliverables$/, 200), 'API-Beleg: GET /api/deliverables mit 200')
    check(hasCall('POST', /^\/api\/deliverables\/[^/]+\/apply$/, 200) && hasCall('POST', /^\/api\/deliverables\/[^/]+\/apply$/, 409), 'API-Beleg: POST /api/deliverables/:id/apply mit 200 und 409')
    check(hasCall('GET', /^\/api\/events\?after=0$/, 200) && hasCall('GET', /^\/api\/snapshot$/, 200), 'API-Beleg: GET /api/events und GET /api/snapshot mit 200')
    const httpCalls = apiTrace.filter((call) => !call.stream)
    check(httpCalls.length >= 12 && httpCalls.every((call) => call.method && call.route && Number.isInteger(call.status)), 'Debug-Trace enthaelt jeden realen HTTP-Aufruf', `httpCalls=${httpCalls.length}`)

    run.scenarios.extensionMission = {
      goal: GOAL, missionId, state: doneMission.state, stage: doneMission.stage, stageIndex: doneMission.stageIndex,
      jobIds: doneMission.jobIds, deliverableId: dlvId,
      patch: dlvRes.json.patch, apply: applied.json,
      disk: { workspaceFile: TARGET_FILE, workspaceEqualsExpected: writtenWorkspace === EXTENDED, targetEqualsExpected: appliedTarget === EXTENDED },
      models: missionJobs.map((job) => ({ stage: job.stage, role: job.role, providerId: job.result?.provider?.providerId, model: job.result?.provider?.model })),
    }
    run.missions = {
      failure: { id: failId, state: 'failed', jobIds: [failJob.id] },
      extension: { id: missionId, state: 'done', jobIds: doneMission.jobIds },
      midFailure: { id: midId, state: 'failed', jobIds: midMission.jobIds },
    }
    run.jobs = [...failJobs, ...missionJobs, ...midJobs].map((job) => traceJob(job, events))
    run.events = events.map((event) => ({ seq: event.seq, type: event.type, jobId: event.jobId ?? null, payload: event.payload ?? null }))
    run.sse = { status: sseOut.status, frames: sse.frames.length, seqs: sseSeqs }
    emit(`PASS mission-real-browser — ${checks.length} Checks gruen, Mission ${missionId} done, Fehler-Mission ${failId} failed, Mitte-Fehler ${midId} failed, Apply ${TARGET_FILE}`)
  } catch (error) {
    failure = error
    throw error
  } finally {
    if (sse) await sse.stop().catch(() => {})
    if (sseOut.status !== null) {
      apiTrace.push({ n: apiTrace.length + 1, method: 'GET', route: '/api/events/stream?after=0', status: sseOut.status, stream: true, frames: sseOut.frames.length, atMs: Date.now() - startedAt })
    }
    run.ok = !failure
    run.error = failure ? { message: failure.message || String(failure), stack: failure.stack || '' } : null
    run.checks = checks
    run.apiCalls = apiTrace
    run.llmCalls = llmCalls
    run.toolCalls = toolCalls
    run.sseError = sseOut.error
    run.finishedAt = new Date().toISOString()
    fs.writeFileSync(TRACE_FILE, `${JSON.stringify(run, null, 2)}\n`, 'utf8')
    if (failure) logLines.push(`FAIL ${failure.message || failure}`)
    logLines.push(`SUMMARY ${checks.filter((entry) => entry.ok).length}/${checks.length} Checks gruen, httpCalls=${apiTrace.filter((call) => !call.stream).length}, traceEntries=${apiTrace.length}, llmCalls=${llmCalls.length}, toolCalls=${toolCalls.length}`)
    logLines.push(`TRACE ${path.relative(ROOT, TRACE_FILE)}`)
    fs.writeFileSync(LOG_FILE, `${logLines.join('\n')}\n`, 'utf8')
    if (server) await server.close().catch(() => {})
    store?.close?.()
    fs.rmSync(base, { recursive: true, force: true })
  }
}

main().catch((error) => {
  console.error(`FAIL mission-real-browser — ${error?.message || error}`)
  process.exit(1)
})
