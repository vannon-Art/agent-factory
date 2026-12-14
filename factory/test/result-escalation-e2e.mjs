// End-to-End: Ein echter Missionsjob liest nur Dateien und meldet `partial`
// mit einer Freitextfrage. Der Statuspfad muss ihn als `failed` beenden und
// ein Battle starten, statt ihn zu blocken.
//
// Kein Regel-Import, kein Verdrahtungs-String: der Test ruft `runJob` mit
// echter Route, echtem Prompt, echter Modellschleife, echtem Contract-Gate und
// echter Eskalation. Der einzige Ersatz ist der HTTP-Stub, der wie ein Modell
// antwortet. Danach zaehlen DB-Zeilen und Trace, nicht der Bericht des Stubs.
import http from 'node:http'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { removeTree } from './lib/tmp-cleanup.mjs'

const dir = mkdtempSync(path.join(tmpdir(), 'factory-result-e2e-'))

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

let calls = 0
const stub = http.createServer(async (req, res) => {
  let raw = ''
  for await (const chunk of req) raw += chunk
  const parsed = (() => { try { return JSON.parse(raw) } catch { return {} } })()
  const messages = parsed.messages || []
  const joined = messages.map((message) => (typeof message.content === 'string' ? message.content : '')).join('\n')
  const roles = [...joined.matchAll(/role="([a-z0-9-]+)"/g)]
  const role = roles.length ? roles[roles.length - 1][1] : 'code-researcher'
  const afterTool = messages.some((message) => message.role === 'tool')
  calls += 1
  if (!afterTool) {
    // Erste Runde: nur lesen. Kein Schreibaufruf, kein Diff.
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({
      id: `stub-read-${calls}`,
      object: 'chat.completion',
      choices: [{
        index: 0,
        message: {
          role: 'assistant',
          content: null,
          tool_calls: [{
            id: `call-read-${calls}`,
            type: 'function',
            function: { name: 'read_file', arguments: JSON.stringify({ path: 'factory/README.md' }) },
          }],
        },
        finish_reason: 'tool_calls',
      }],
      usage: { prompt_tokens: 20, completion_tokens: 10 },
    }))
    return
  }
  // Danach der Abschluss: `partial` plus Frage im Freitext, ohne
  // `missing_input`. Genau dieser Abschluss war frueher erlaubt.
  const contract = {
    version: 1,
    role,
    status: 'partial',
    summary: 'Welcher Massstab gilt: Treffer oder Zeilen? Bitte sagen Sie es mir, dann messe ich.',
    evidence: ['factory/README.md:1'],
    board: {
      state: 'working',
      summary: 'Frage offen, keine Messung',
      openTasks: [],
      knownIssues: [],
      checked: ['orchestrator'],
      handoff: '',
    },
  }
  const content = `Befund gelesen.\n\nCONTRACT:\n\`\`\`json\n${JSON.stringify(contract, null, 2)}\n\`\`\``
  res.writeHead(200, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({
    id: `stub-contract-${calls}`,
    object: 'chat.completion',
    choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 30, completion_tokens: 40 },
  }))
})

const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
await listen(stub)
const port = stub.address().port

process.env.FACTORY_DB = path.join(dir, 'factory.db')
process.env.FACTORY_DATA_DIR = dir
process.env.FACTORY_WORKERS = '0'
process.env.FACTORY_PROVIDER = 'lmstudio'
process.env.LMSTUDIO_BASE_URL = `http://127.0.0.1:${port}/v1`
process.env.FACTORY_BASE_URL = ''

const { run, get, all, closeDb } = await import('../lib/db.mjs')
const { nowIso } = await import('../lib/store.mjs')
const { upsertCatalogModel } = await import('../lib/model-catalog.mjs')
const { reloadProviders } = await import('../lib/providers.mjs')
const { runJob } = await import('../lib/orchestrator/turn/run.mjs')
const { jobFromRow } = await import('../lib/records.mjs')
const { state } = await import('../lib/orchestrator/state.mjs')
const { configureRoleMode } = await import('../lib/orchestrator/role-mode.mjs')
// Der Turn schreibt den Rollenmodus am Ende. Ohne die Referenz bricht
// `adjustRole` erst nach dem Abschluss ab und verdeckt das Ergebnis.
configureRoleMode(state)

try {
  // Zehn eigene Modelle, alle auf denselben Stub. Das Panel hat sieben
  // Sitze und braucht sieben verschiedene Fingerprints; ein einzelnes Modell
  // wuerde die Eskalation an der Besetzung scheitern lassen.
  for (let index = 0; index < 10; index += 1) {
    upsertCatalogModel('lmstudio', {
      model: `stub-result-${index}`,
      pool: true,
      weight: 1,
      contextWindow: 64000,
      maxOutputTokens: 8000,
    })
  }
  reloadProviders()

  const at = nowIso()
  const sessionId = 'session-result-e2e'
  const missionId = 'mission-result-e2e'
  const jobId = 'job-result-e2e'
  run(
    `INSERT INTO sessions(id, name, project, created_at, updated_at) VALUES (?, 'Ergebnis-E2E', 'factory', ?, ?)`,
    sessionId, at, at,
  )
  run(
    `INSERT INTO missions(id, session_id, goal, state, stage, stage_index, scope, acceptance, revision, created_at, updated_at)
     VALUES (?, ?, ?, 'running', 'implement', 0, '', '', 1, ?, ?)`,
    missionId, sessionId, 'Erkundung: nur lesen, Ergebnis als Frage.', at, at,
  )
  run(
    `INSERT INTO jobs(id, role, task, state, created_at, mission_id, session_id, revision)
     VALUES (?, 'code-researcher', ?, 'queued', ?, ?, ?, 1)`,
    jobId, 'Lies die README und melde den Befund.', at, missionId, sessionId,
  )

  const job = jobFromRow(get('SELECT * FROM jobs WHERE id = ?', jobId))
  job.state = 'running'
  await runJob(job)

  const row = get('SELECT state, status, exit, error, contract FROM jobs WHERE id = ?', jobId)
  const contract = (() => { try { return JSON.parse(row?.contract || '{}') } catch { return {} } })()
  const trace = all('SELECT type, data FROM events ORDER BY seq').map((event) => {
    try { return { type: event.type, ...JSON.parse(event.data || '{}') } } catch { return { type: event.type } }
  })
  const mine = trace.filter((event) => event.jobId === jobId)
  const reads = mine.filter((event) => event.type === 'tool.call' && event.werkzeug === 'read_file')
  const writes = mine.filter((event) => event.type === 'tool.call' && ['write_file', 'replace_in_file'].includes(event.werkzeug))

  ok('e2e.job_reads_only',
    reads.length >= 1 && writes.length === 0,
    `${reads.length} read_file, ${writes.length} write`)
  ok('e2e.contract_was_partial_text',
    contract.status === 'partial' && !contract.missing_input,
    `status=${contract.status} missing_input=${contract.missing_input ? 'ja' : 'nein'}`)
  ok('e2e.job_failed_not_partial',
    row?.state === 'failed' && row?.status === 'failed' && row?.exit === 88,
    `state=${row?.state} status=${row?.status} exit=${row?.exit}`)
  ok('e2e.failure_names_free_text',
    /Freitextfrage ist kein Eingang/.test(String(row?.error || '')),
    String(row?.error || '').slice(0, 160))
  ok('e2e.no_block',
    row?.state !== 'blocked' && get('SELECT state FROM missions WHERE id = ?', missionId)?.state !== 'blocked',
    `job=${row?.state} mission=${get('SELECT state FROM missions WHERE id = ?', missionId)?.state}`)
  ok('e2e.refusal_in_trace',
    mine.some((event) => event.type === 'job.result_refused' && /Freitextfrage ist kein Eingang/.test(String(event.grund || ''))),
    `${mine.filter((event) => event.type === 'job.result_refused').length} job.result_refused`)
  ok('e2e.escalation_in_trace',
    mine.some((event) => event.type === 'job.result_escalated'),
    `${mine.filter((event) => event.type === 'job.result_escalated').length} job.result_escalated`)

  const mission = get('SELECT state, stage FROM missions WHERE id = ?', missionId)
  const stage = get("SELECT state, job_id FROM mission_stages WHERE mission_id = ? AND stage = 'team-meeting'", missionId)
  const meeting = get("SELECT id, state, job_kind FROM jobs WHERE mission_id = ? AND job_kind = 'team_meeting'", missionId)
  ok('e2e.battle_started',
    mission?.state === 'running' && mission?.stage === 'team-meeting' &&
    Boolean(stage) && ['starting', 'running'].includes(stage.state) &&
    Boolean(meeting) && meeting.state === 'queued',
    JSON.stringify({ mission, stage, meeting }))
} finally {
  closeDb()
  stub.close()
  await removeTree(dir)
}

if (failed) {
  console.error(`${failed} E2E-Pruefung(en) rot`)
  process.exit(1)
}
console.log('Ergebnis-Eskalation E2E gruen')
