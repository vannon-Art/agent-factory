// Vier gemeldete Symptome als echte Laeufe: Mehrere Modelle im Pool, ein
// OpenAI-kompatibler Stub, der echte Daemon. Kein Mock der Pipeline — Job,
// Route, Prompt, Modellschleife, Contract, Abschluss.
//
//   turns.delegation_ends_with_result   Job mit mehreren Modellen delegiert und endet mit Ergebnis
//   turns.exploration_evidence_completes  Erkundung mit belegtem Fund ist ein Ergebnis
//   turns.exploration_without_evidence_fails  Behauptung ohne Beleg faellt weiter
//   turns.question_waits_for_user       Rueckfrage endet als partial, nicht als Grabstein
//   turns.routing_single_call           Routing kostet einen Aufruf und bleibt unter dem Deckel
//   turns.pool_has_alternatives         der Pool bietet mehr als einen Kandidaten
import http from 'node:http'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'
import { mkdtempSync } from 'node:fs'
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

const contract = (role, checked, extra = {}) => ({
  role,
  status: 'complete',
  summary: `${role} hat den Auftrag beendet.`,
  evidence: ['factory/config.json:1'],
  scope: 'Symptom-Pruefung: Delegation, Abschluss, Routing.',
  acceptance: 'Der Job ist terminal und belegt.',
  board: { state: 'done', summary: 'Abgeschlossen.', openTasks: [], knownIssues: [], checked, handoff: 'Keine offenen Punkte.' },
  ...extra,
})
const block = (body) => `Bericht.\n\nCONTRACT:\n\`\`\`json\n${JSON.stringify(body, null, 2)}\n\`\`\``

// Zaehler je Marker: wie viele Modellaufrufe hat ein Szenario gekostet?
const calls = new Map()
const bump = (marker) => calls.set(marker, (calls.get(marker) || 0) + 1)

const stub = http.createServer(async (req, res) => {
  let raw = ''
  for await (const chunk of req) raw += chunk
  let parsed = {}
  try { parsed = JSON.parse(raw) } catch { /* Testaufbau: Fehler absichtlich ignoriert */ }
  const messages = parsed.messages || []
  const system = String(messages.find((m) => m.role === 'system')?.content || '')
  const text = messages.map((m) => (typeof m.content === 'string' ? m.content : '')).join('\n')
  const roleMatch = [...system.matchAll(/role="([a-z0-9-]+)"/g)]
  const role = roleMatch.length ? roleMatch[roleMatch.length - 1][1] : 'thinker'
  // Ein Delegationsaufruf nur beim ersten Modellschritt: danach gibt es ein
  // Werkzeugergebnis. Vorher dispatchte der Stub bei jedem Schritt erneut und
  // der Test mass die Dubletten-Sperre statt der Kette.
  const afterTool = messages.some((m) => m.role === 'tool')
  const resumed = text.includes('DELEGATIONS-RUNDE')
  const marker = ['TURNS-DELEGATE', 'TURNS-EXPLORE', 'TURNS-NO-EVIDENCE', 'TURNS-QUESTION', 'TURNS-ROUTE']
    .find((name) => text.includes(name)) || 'sonstig'
  bump(marker)

  const dispatch = (childRole, childTask) => ({
    role: 'assistant',
    content: null,
    tool_calls: [{
      id: `turns-${calls.get(marker)}`,
      type: 'function',
      function: {
        name: 'dispatch_job',
        arguments: JSON.stringify({
          role: childRole,
          task: childTask,
          acceptance: 'Das Kind ist abgenommen, wenn es terminal ist.',
          context: marker,
        }),
      },
    }],
  })
  const answer = (body) => ({ role: 'assistant', content: block(body) })

  let message
  if (marker === 'TURNS-DELEGATE') {
    if (role === 'department-manager' && !afterTool && !resumed) message = dispatch('team-lead', 'TURNS-DELEGATE: pruefe das Team.')
    else if (role === 'team-lead' && !afterTool && !resumed) message = dispatch('editor', 'TURNS-DELEGATE: lies die Ablage.')
    else if (role === 'team-lead') message = answer(contract(role, ['editor']))
    else if (role === 'department-manager') message = answer(contract(role, ['team-lead']))
    else message = answer(contract(role, ['team-lead']))
  } else if (marker === 'TURNS-EXPLORE' || marker === 'TURNS-NO-EVIDENCE') {
    const evidence = marker === 'TURNS-EXPLORE' ? ['factory/config.json:1'] : ['gibt/es/nicht.mjs:1']
    message = afterTool
      ? answer(contract(role, ['orchestrator'], { evidence }))
      : { role: 'assistant', content: null, tool_calls: [{ id: `turns-read-${calls.get(marker)}`, type: 'function', function: { name: 'read_file', arguments: JSON.stringify({ path: 'factory/config.json' }) } }] }
  } else if (marker === 'TURNS-QUESTION') {
    message = afterTool
      ? answer({
        role, status: 'partial',
        summary: 'Welcher Massstab gilt fuer die Abnahme: Bytes oder Zeilen?',
        evidence: ['factory/config.json:1'],
        scope: 'Symptom-Pruefung: Rueckfrage.',
        acceptance: 'Ohne die Antwort ist die Messung nicht eindeutig.',
        board: { state: 'working', summary: 'Frage offen.', openTasks: ['Massstab klaren'], knownIssues: [], checked: ['orchestrator'], handoff: 'Warte auf den Nutzer.' },
      })
      : { role: 'assistant', content: null, tool_calls: [{ id: `turns-read-${calls.get(marker)}`, type: 'function', function: { name: 'read_file', arguments: JSON.stringify({ path: 'factory/config.json' }) } }] }
  } else {
    message = answer(contract(role, ['orchestrator']))
  }

  res.writeHead(200, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({
    id: `turns-stub-${Date.now()}`,
    object: 'chat.completion',
    choices: [{ index: 0, message, finish_reason: message.tool_calls ? 'tool_calls' : 'stop' }],
    usage: { prompt_tokens: 12, completion_tokens: 12 },
  }))
})
await new Promise((resolve, reject) => {
  stub.once('error', reject)
  stub.listen(0, '127.0.0.1', resolve)
})
const stubBase = `http://127.0.0.1:${stub.address().port}/v1`

const TMP_ROOT = path.join(ROOT, 'factory', 'test', '.tmp')
mkdirSync(TMP_ROOT, { recursive: true })
const DIR = mkdtempSync(path.join(TMP_ROOT, 'factory-turns-'))
const PORT = await freePort()
const BASE = `http://127.0.0.1:${PORT}`

const env = {
  ...stripProviderKeys(process.env),
  FACTORY_PORT: String(PORT),
  FACTORY_HOST: '127.0.0.1',
  FACTORY_DATA_DIR: DIR,
  FACTORY_DB: path.join(DIR, 'factory.db'),
  FACTORY_PROVIDER: 'agnes',
  FACTORY_WORKERS: '1',
  FACTORY_RPM_LIMIT: '600',
  FACTORY_HEARTBEAT_MS: '2000',
  AGNES_API_KEY: 'turns-agnes-fixture',
  AGNES_BASE_URL: stubBase,
  MISTRAL_API_KEY: 'turns-mistral-fixture',
  MISTRAL_BASE_URL: stubBase,
}
delete env.FACTORY_MODEL
delete env.FACTORY_BASE_URL
delete env.FACTORY_ROUTE_STRATEGY

let log = ''
const daemon = spawn(process.execPath, [path.join(ROOT, 'factory', 'server.mjs')], {
  cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'],
})
daemon.stdout.on('data', (chunk) => { log += chunk })
daemon.stderr.on('data', (chunk) => { log += chunk })

const json = async (route, options = {}) => {
  const response = await fetch(`${BASE}${route}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  })
  const text = await response.text()
  let data = null
  try { data = text ? JSON.parse(text) : null } catch { data = text }
  return data
}
const post = (route, body) => json(route, { method: 'POST', body: JSON.stringify(body) })

async function waitHealth() {
  for (let i = 0; i < 200; i += 1) {
    try { if ((await fetch(`${BASE}/api/health`)).ok) return true } catch { /* Testaufbau: Fehler absichtlich ignoriert */ }
    await sleep(150)
  }
  throw new Error(`Daemon nicht bereit: ${log.slice(-600)}`)
}

async function runJob({ role, task, sessionId }) {
  const started = Date.now()
  const created = await post('/api/jobs', { role, task, sessionId })
  if (!created?.id) throw new Error(`Enqueue ${role}: ${JSON.stringify(created).slice(0, 200)}`)
  let job = null
  for (let i = 0; i < 400; i += 1) {
    job = await json(`/api/jobs/${created.id}`)
    if (!['running', 'queued', 'waiting'].includes(job?.state)) break
    await sleep(100)
  }
  return { id: created.id, job, wallMs: Date.now() - started }
}

const readDb = (sql) => {
  const db = new DatabaseSync(path.join(DIR, 'factory.db'))
  try { return db.prepare(sql).all() } finally { db.close() }
}
const traceOf = (jobId) => readDb(`SELECT at, type, data FROM events WHERE type IN ('routing.model','routing.pick','job.result_refused','job.waiting') AND data LIKE '%"jobId":"${jobId}"%'`).map((row) => {
  let data = {}
  try { data = JSON.parse(row.data) } catch { /* Testaufbau: Fehler absichtlich ignoriert */ }
  return { at: row.at, type: row.type, ...data }
})

try {
  await waitHealth()
  const agnes = await post('/api/config/models', { provider: 'agnes', model: 'agnes-2.5-flash', pool: true, weight: 1 })
  const mistral = await post('/api/config/models', { provider: 'mistral', model: 'mistral-large-latest', pool: true, weight: 1 })
  ok('turns.pool_seeded', agnes?.saved === true && mistral?.saved === true, JSON.stringify([agnes?.saved, mistral?.saved]))
  const session = await post('/api/sessions', { name: 'Symptom-Pruefung', project: 'factory' })

  // 2 + 4: Delegation ueber zwei Ebenen, Ergebnis statt Turn-Ende.
  const delegation = await runJob({ role: 'department-manager', task: 'TURNS-DELEGATE: zerlege die Ablage.', sessionId: session?.id })
  await sleep(400)
  const rows = readDb(`SELECT id, role, parent_id, state, exit, model FROM jobs WHERE task LIKE '%TURNS-DELEGATE%' OR parent_id IS NOT NULL AND parent_id IN (SELECT id FROM jobs WHERE task LIKE '%TURNS-DELEGATE%')`)
  const children = rows.filter((row) => row.parent_id)
  const parentTrace = traceOf(delegation.id)
  const route = parentTrace.find((event) => event.type === 'routing.model')
  ok('turns.delegation_ends_with_result',
    delegation.job?.state === 'complete' && delegation.job?.exit === 0 && children.length >= 2 && parentTrace.some((event) => event.type === 'job.waiting'),
    JSON.stringify({ state: delegation.job?.state, exit: delegation.job?.exit, kinder: children.map((row) => `${row.role}:${row.state}/${row.exit}`) }))
  ok('turns.pool_has_alternatives',
    Array.isArray(route?.alternatives) && route.alternatives.length >= 1,
    JSON.stringify({ model: route?.model, alternatives: route?.alternatives || [] }))
  ok('turns.delegation_children_terminal',
    children.length >= 2 && children.every((row) => row.exit === 0),
    JSON.stringify(children.map((row) => `${row.role}:${row.state}/${row.exit}`)))

  // 1a: Erkundung mit belegtem Fund ist ein Ergebnis.
  const explore = await runJob({ role: 'code-searcher', task: 'TURNS-EXPLORE: finde die Ablagestelle.', sessionId: session?.id })
  ok('turns.exploration_evidence_completes',
    explore.job?.state === 'complete' && explore.job?.exit === 0,
    JSON.stringify({ state: explore.job?.state, exit: explore.job?.exit, fehler: explore.job?.contractError || null }))

  // 1b: Behauptung ohne Beleg faellt weiter (die Pruefung bleibt scharf).
  const invented = await runJob({ role: 'code-searcher', task: 'TURNS-NO-EVIDENCE: erfinde einen Fund.', sessionId: session?.id })
  const inventedTrace = traceOf(invented.id).filter((event) => event.type === 'job.result_refused')
  ok('turns.exploration_without_evidence_fails',
    invented.job?.exit === 88 && inventedTrace.some((event) => event.art === 'ergebnis'),
    JSON.stringify({ exit: invented.job?.exit, refused: inventedTrace.map((event) => event.grund) }))

  // 1c: Rueckfrage ohne maschinellen Eingang ist ein Wartezustand, kein Grabstein.
  const question = await runJob({ role: 'code-researcher', task: 'TURNS-QUESTION: pruefe den Massstab.', sessionId: session?.id })
  const questionTrace = traceOf(question.id).filter((event) => event.type === 'job.result_refused')
  ok('turns.question_waits_for_user',
    question.job?.exit === 96 && question.job?.status === 'partial' && question.job?.state === 'complete_with_errors' &&
      questionTrace.some((event) => event.art === 'eingang') && /Massstab/.test(String(question.job?.result || '')),
    JSON.stringify({ state: question.job?.state, status: question.job?.status, exit: question.job?.exit, refused: questionTrace.map((event) => event.art) }))

  // 3: Routing kostet einen Aufruf und keine Extrarunde.
  const plain = await runJob({ role: 'thinker', task: 'TURNS-ROUTE: kurzer Befund.', sessionId: session?.id })
  const plainTrace = traceOf(plain.id)
  const picked = plainTrace.find((event) => event.type === 'routing.pick')
  const created = new Date(String(plain.job?.createdAt || plain.job?.created_at || '')).getTime()
  const pickAt = picked ? new Date(String(picked.at).endsWith('Z') ? picked.at : `${picked.at}Z`).getTime() : null
  const routeMs = Number.isFinite(created) && pickAt !== null ? pickAt - created : null
  ok('turns.routing_single_call',
    plain.job?.exit === 0 && calls.get('TURNS-ROUTE') === 1 && routeMs !== null && routeMs < 1500,
    JSON.stringify({ exit: plain.job?.exit, aufrufe: calls.get('TURNS-ROUTE'), routeMs }))
} catch (error) {
  failed += 1
  console.error(`FAIL  turns.lauf — ${error.stack || error.message}`)
} finally {
  daemon.kill('SIGTERM')
  await sleep(800)
  try { daemon.kill('SIGKILL') } catch { /* Testaufbau: Fehler absichtlich ignoriert */ }
  stub.close()
  rmSync(DIR, { recursive: true, force: true })
}

if (failed) {
  console.error(`${failed} Symptom-Pruefung(en) rot`)
  process.exit(1)
}
console.log('Symptom-Pruefungen gruen')
