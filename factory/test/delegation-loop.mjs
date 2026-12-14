// Beweis fuer die Delegationsschleife: Ein Manager gibt seinen Worker frei,
// steht idle, wird vom Heartbeat bei Aktivitaet geweckt und bekommt die
// Kind-Ergebnisse. Der zweite Teil faehrt eine echte vierstufige Kette ueber
// die HTTP-API und einen OpenAI-kompatiblen Stub.
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { assureOwnDaemon, portHold } from './lib/daemon-identity.mjs'
import { freePort } from './daemon-fixture.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const hold = (res, ms) => new Promise((resolve) => {
  const timer = setTimeout(resolve, ms)
  res.once('close', () => { clearTimeout(timer); resolve() })
})
let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

// ── Teil 1: Heartbeat weckt einen idle Manager, ohne Worker zu blockieren ────
const unitDir = mkdtempSync(path.join(os.tmpdir(), 'factory-loop-unit-'))
process.env.FACTORY_DB = path.join(unitDir, 'loop.db')
process.env.FACTORY_WORKERS = '0'
process.env.FACTORY_HEARTBEAT_MS = '60000'
// 10 s statt 1 s: der Timeout misst die Wartezeit ab `waiting_at`, der Tick
// selbst (Outbox-Zustellung vor dem Sweep) braucht unter Last laenger als
// 1 s, bevor er ueberhaupt hinschaut. Mit 1 s blockierte der Sweep einen
// gerade erst wartenden Manager, bevor der Wake-Pfad ihn erreichen konnte.
// Der Timeout-Fall unten haengt seinen Vater 31 Minuten zurueck und loest
// bei 10 s unveraendert aus.
process.env.FACTORY_DELEGATION_WAIT_TIMEOUT_MS = '10000'

try {
  const { init, shutdown, heartbeatNow } = await import('../lib/orchestrator.mjs')
  const { createSession } = await import('../lib/session-repo.mjs')
  const { ensureAgent } = await import('../lib/agent-repo.mjs')
  const { saveAgentStatus } = await import('../lib/agent-state.mjs')
  const { get, run } = await import('../lib/db.mjs')

  await init()
  await heartbeatNow() // Cursor auf den aktuellen Stand setzen
  const session = createSession({ name: 'Heartbeat-Wake', project: 'factory' })
  const manager = ensureAgent('department-manager', 'main', true)
  saveAgentStatus(manager, {
    state: 'idle',
    summary: 'Wartet auf Aktivitaet der Kind-Jobs (Runde 1).',
    openTasks: '[]',
    knownIssues: '[]',
    checked: '[]',
    handoff: 'Testzustand.',
  })

  const parentId = 'job-heartbeat-parent'
  const childId = 'job-heartbeat-child'
  const now = new Date().toISOString()
  run(
    `INSERT INTO jobs(id, role, task, state, created_at, started_at, session_id, agent_id)
     VALUES (?, 'department-manager', 'Heartbeat-Wake-Test', 'waiting', ?, ?, ?, ?)`,
    parentId, now, now, session.id, manager.id,
  )
  run(`INSERT INTO job_waits(job_id, rounds, waiting_at, updated_at) VALUES (?, 1, ?, ?)`, parentId, now, now)
  run(
    `INSERT INTO jobs(id, role, task, state, created_at, started_at, parent_id, session_id)
     VALUES (?, 'team-lead', 'noch aktives Kind', 'running', ?, ?, ?, ?)`,
    childId, now, now, parentId, session.id,
  )
  run('INSERT INTO events(at, type, data) VALUES (?, ?, ?)', now, 'job.queued', JSON.stringify({ jobId: childId, role: 'team-lead', parentId }))

  const firstBeat = await heartbeatNow()
  ok('loop.heartbeat_wait', get('SELECT state FROM jobs WHERE id = ?', parentId)?.state === 'waiting' && firstBeat.woken === 0, `woken=${firstBeat.woken}`)
  ok('loop.idle_kept_alive', get('SELECT state FROM agent_status WHERE agent_id = ?', manager.id)?.state === 'idle', get('SELECT summary FROM agent_status WHERE agent_id = ?', manager.id)?.summary)

  run(`UPDATE jobs SET state = 'complete', status = 'complete', exit = 0, finished_at = ?, result_preview = 'LEAF-ERGEBNIS' WHERE id = ?`, new Date().toISOString(), childId)
  run('INSERT INTO events(at, type, data) VALUES (?, ?, ?)', new Date().toISOString(), 'job.end', JSON.stringify({ jobId: childId, role: 'team-lead', status: 'complete', exit: 0 }))
  const secondBeat = await heartbeatNow()
  const wakeEvent = get(
    `SELECT data FROM events WHERE type = 'manager.wake' AND json_extract(data, '$.jobId') = ? ORDER BY seq DESC LIMIT 1`,
    parentId,
  )
  const wakeData = wakeEvent ? JSON.parse(wakeEvent.data) : {}
  ok('loop.heartbeat_wake', get('SELECT state FROM jobs WHERE id = ?', parentId)?.state === 'queued' && secondBeat.woken >= 1, `state=${get('SELECT state FROM jobs WHERE id = ?', parentId)?.state} woken=${secondBeat.woken}`)
  ok('loop.wake_reason', wakeData.quelle === 'event.job.end' && wakeData.agentId === manager.id, JSON.stringify(wakeData))
  ok('loop.agent_awake', get('SELECT state FROM agent_status WHERE agent_id = ?', manager.id)?.state === 'working', get('SELECT summary FROM agent_status WHERE agent_id = ?', manager.id)?.summary)
  ok('loop.wait_row_kept', Boolean(get('SELECT 1 AS x FROM job_waits WHERE job_id = ?', parentId)), 'Resume-Kontext bleibt bis zum finalen Contract')

  // Ein haengendes Kind darf den Manager nicht unendlich idle lassen.
  const timeoutParent = 'job-heartbeat-timeout'
  const timeoutChild = 'job-heartbeat-timeout-child'
  const old = new Date(Date.now() - 31 * 60 * 1000).toISOString()
  run(
    `INSERT INTO jobs(id, role, task, state, created_at, started_at, session_id, agent_id)
     VALUES (?, 'department-manager', 'Timeout-Test', 'waiting', ?, ?, ?, ?)`,
    timeoutParent, old, old, session.id, manager.id,
  )
  run(`INSERT INTO job_waits(job_id, rounds, waiting_at, updated_at) VALUES (?, 1, ?, ?)`, timeoutParent, old, old)
  run(
    `INSERT INTO jobs(id, role, task, state, created_at, started_at, parent_id, session_id)
     VALUES (?, 'team-lead', 'haengendes Kind', 'running', ?, ?, ?, ?)`,
    timeoutChild, old, old, timeoutParent, session.id,
  )
  run('INSERT INTO events(at, type, data) VALUES (?, ?, ?)', old, 'job.queued', JSON.stringify({ jobId: timeoutChild, role: 'team-lead', parentId: timeoutParent }))
  const timeoutBeat = await heartbeatNow()
  const timeoutJob = get('SELECT state, status, exit, contract_error FROM jobs WHERE id = ?', timeoutParent)
  ok('loop.wait_timeout', timeoutJob?.state === 'blocked' && timeoutJob?.status === 'blocked' && timeoutJob?.exit === 96 && timeoutBeat.timedOut >= 1, JSON.stringify(timeoutJob))
  ok('loop.wait_timeout_cleanup', !get('SELECT 1 AS x FROM job_waits WHERE job_id = ?', timeoutParent) && Boolean(get(`SELECT 1 AS x FROM events WHERE type = 'manager.wait_timeout' AND json_extract(data, '$.jobId') = ?`, timeoutParent)), 'Wait-Row weg, Timeout-Spur da')

  // Board-Aktivitaet an den Orchestrator weckt einen komplett idle Manager.
  const boardSession = createSession({ name: 'Heartbeat-Board', project: 'factory' })
  const boardAgent = ensureAgent('orchestrator')
  const activeLeadId = 'job-board-active-lead'
  run(
    `INSERT INTO jobs(id, role, task, state, created_at, started_at, session_id, agent_id)
     VALUES (?, 'orchestrator', 'Board-Ping waehrend aktiv', 'running', ?, ?, ?, ?)`,
    activeLeadId, now, now, boardSession.id, boardAgent.id,
  )
  run('INSERT INTO events(at, type, data) VALUES (?, ?, ?)', now, 'job.queued', JSON.stringify({ jobId: activeLeadId, role: 'orchestrator' }))
  run('INSERT INTO events(at, type, data) VALUES (?, ?, ?)', new Date().toISOString(), 'board.delivered', JSON.stringify({ threadId: 'thread-heartbeat', role: 'orchestrator', von: 'nutzer' }))
  const pendingBeat = await heartbeatNow()
  const pending = get(`SELECT value FROM meta WHERE key = 'manager_pending_board_wake'`)
  ok('loop.board_ping_not_lost', Boolean(pending?.value) && pendingBeat.boardPending && !get(`SELECT id FROM jobs WHERE task LIKE 'HEARTBEAT-WAKE:%'`), JSON.stringify({ pending: pending?.value || null, beat: pendingBeat.boardPending }))

  run(`UPDATE jobs SET state = 'complete', status = 'complete', exit = 0, finished_at = ? WHERE id = ?`, new Date().toISOString(), activeLeadId)
  run('INSERT INTO events(at, type, data) VALUES (?, ?, ?)', new Date().toISOString(), 'job.end', JSON.stringify({ jobId: activeLeadId, role: 'orchestrator', status: 'complete', exit: 0 }))
  const boardBeat = await heartbeatNow()
  const boardWakeJob = get(`SELECT id, state, role, session_id FROM jobs WHERE task LIKE 'HEARTBEAT-WAKE:%' ORDER BY created_at DESC LIMIT 1`)
  ok('loop.board_activity_wake', boardWakeJob?.state === 'queued' && boardWakeJob?.role === 'orchestrator' && boardWakeJob?.session_id === boardSession.id && boardBeat.activityWake === boardWakeJob.id, JSON.stringify({ job: boardWakeJob, beat: boardBeat.activityWake }))
  ok('loop.board_pending_cleared', !get(`SELECT value FROM meta WHERE key = 'manager_pending_board_wake'`), 'Pending nach dem Wake entfernt')
  ok('loop.board_agent_awake', get('SELECT state FROM agent_status WHERE agent_id = ?', boardAgent.id)?.state === 'working', get('SELECT summary FROM agent_status WHERE agent_id = ?', boardAgent.id)?.summary)

  await shutdown()
} catch (error) {
  failed += 1
  console.error(`FAIL  loop.unit — ${error.stack || error.message}`)
}
rmSync(unitDir, { recursive: true, force: true })

// ── Teil 2: echte vierstufige Delegationskette ueber HTTP ────────────────────
// Das Datenverzeichnis muss im Baum liegen. Im System-Temp (ausserhalb von
// ROOT) startet `factory/server.mjs` stumm gar nicht: kein Log, kein Port,
// nur "Daemon nicht erreichbar". Deshalb unter `factory/test/.tmp/`, das ist
// ohnehin ignoriert und wird hier aufgeraeumt.
const E2E_ROOT = path.join(ROOT, 'factory', 'test', '.tmp')
mkdirSync(E2E_ROOT, { recursive: true })
const E2E_DIR = mkdtempSync(path.join(E2E_ROOT, 'delegation-loop-'))
// Der Port wird je Lauf gewaehlt, nicht fest vergeben. Mit der festen 7814 war
// die Suite nicht messbar, sobald irgendein Daemon der Maschine lief — und ein
// Test, der von einem fremden Prozess abhaengt, misst irgendwann irgendwas.
const PORT = await freePort()
const BASE = `http://127.0.0.1:${PORT}`

const contractFor = (role, summary) => JSON.stringify({
  role,
  status: 'complete',
  summary,
  evidence: [{ path: 'factory/config.json', line: 1, note: 'Delegationsloop-Test' }],
  scope: 'Delegationsloop bis zum Editor.',
  acceptance: 'Alle Ebenen terminal, Manager wurde resumed.',
  board: {
    state: 'done',
    summary,
    openTasks: [],
    knownIssues: [],
    checked: role === 'orchestrator' ? ['department-manager']
      : role === 'department-manager' ? ['team-lead']
        : role === 'team-lead' ? ['editor'] : ['team-lead'],
    handoff: 'Keine offenen Punkte.',
  },
})

const blockedContractFor = (role, summary) => JSON.stringify({
  role,
  status: 'blocked',
  summary,
  evidence: [],
  scope: 'Delegationsloop-Negativfall.',
  acceptance: 'Blockiert ist blockiert, kein stiller Erfolg.',
  board: {
    state: 'blocked',
    summary,
    openTasks: ['Kind konnte nicht abgenommen werden.'],
    knownIssues: [summary],
    checked: ['orchestrator'],
    handoff: 'Manager meldet blocked.',
  },
})

const stubRequests = []
let resumeSawChild = false
let repairResumes = 0
let restartResumes = 0
let limitResumes = 0
const stub = http.createServer(async (req, res) => {
  let raw = ''
  for await (const chunk of req) raw += chunk
  let parsed = {}
  // Testaufbau: Fehler absichtlich ignoriert
  try { parsed = JSON.parse(raw) } catch {}
  const messages = parsed.messages || []
  const system = String(messages.find((message) => message.role === 'system')?.content || '')
  const text = messages.map((message) => typeof message.content === 'string' ? message.content : '').join('\n')
  // Die Rolle steht kanonisch im Contract-Reminder (P0, `role="..."`), den
  // `contractReminder()` an jeden Systemprompt haengt. Der Satz im Rollenprofil
  // ist P1 und darf durch ein Prompt-Budget gekuerzt werden. Vorher riet der
  // Stub nur aus dem Profil-Satz und lieferte dann einen thinker-Contract an
  // einen orchestrator-Job: der Delegationsloop endete mit Exit 95 statt mit
  // dem erwarteten Deckel-Block. Gleiche Quelle wie `test/stub.mjs`.
  const roleMatches = [...system.matchAll(/role="([a-z0-9-]+)"/g)]
  const role = roleMatches.length
    ? roleMatches[roleMatches.length - 1][1]
    : /Du bist der Orchestrator/.test(system) ? 'orchestrator'
      : /Du bist der Abteilungsmanager/.test(system) ? 'department-manager'
        : /Du bist der Teamlead/.test(system) ? 'team-lead'
          : /Du bist der Editor/.test(system) ? 'editor' : 'thinker'
  const resumed = text.includes('DELEGATIONS-RUNDE')
  const corrected = text.includes('Delegiere jetzt per dispatch_job')
  const afterTool = messages.some((message) => message.role === 'tool')
  // Ein echter Neustart-Test braucht einen laufenden Kind-Job, der den
  // Prozessabbruch erlebt. Blocker und der erste Kind-Slice halten den
  // HTTP-Aufruf offen; der Abbruch schliesst die Verbindung und beendet das
  // Warten sofort, statt den Test 60 Sekunden haengen zu lassen.
  // Blocker halten einen Worker, bis der Test den Daemon abgeschossen hat.
  // 10 s reichen dafuer und lassen die Worker danach wieder frei, damit der
  // Delegationsdeckel-Test nicht an fehlender Kapazitaet scheitert.
  // Rollenblind war hier der Fehler: der Blocker-Text steht auch im
  // Session-Digest des Orchestrators (gemeinsame restartSession). Ohne die
  // Rollenpruefung hielt der Stub damit jeden Job auf, der den Marker nur
  // zitiert, und lieferte ihm anschliessend einen thinker-Contract.
  // Blocker und A halten 10 s. Gemessen: 15 s und 30 s machen den Restart
  // nicht gruener, sondern schlechter (der dritte Blocker startet unter Last
  // erst, wenn der erste fertig ist), und 120 s laufen ins Zeitlimit. Der
  // Rest-Race liegt an der Worker-Zuteilung, nicht an der Haltezeit.
  if ((role === 'thinker' && text.includes('LOOP-BLOCKER'))
    || (role === 'department-manager' && text.includes('LOOP-RESTART-A') && !afterTool)) {
    await hold(res, 10000)
  }
  // Genau der Fall, der frueher als invalid_contract endete: ein Manager
  // liefert erst einen Contract ohne Kind. Der Runtime-Fehler muss ihn im
  // selben Loop zur Delegation zwingen, nicht nach dem letzten Versuch.
  const missingChildFirst = text.includes('LOOP-NOCHILD') && !resumed && !corrected && !afterTool
  const failedChild = role === 'department-manager' && text.includes('LOOP-FAILED-CHILD') && !resumed && !afterTool
  const repairBad = role === 'department-manager' && text.includes('STUB-MODE=REPAIR-BAD') && !text.includes('STUB-MODE=REPAIR-GOOD') && !resumed && !afterTool
  const maskBad = role === 'department-manager' && text.includes('STUB-MODE=MASK-A') && !text.includes('STUB-MODE=MASK-B') && !resumed && !afterTool
  if (role === 'orchestrator' && resumed && text.includes('LOOP-REPAIR')) repairResumes += 1
  if (role === 'orchestrator' && resumed && !afterTool && text.includes('LOOP-LIMIT')) limitResumes += 1
  if (role === 'orchestrator' && resumed) resumeSawChild ||= text.includes('LOOP-RESULT') || text.includes('LOOP-CHILD-BLOCKED')
  stubRequests.push({ role, resumed, corrected, afterTool })

  let message
  if (role === 'thinker' && text.includes('LOOP-BLOCKER')) {
    message = {
      role: 'assistant',
      content: `Blocker beendet.\n\nCONTRACT:\n\`\`\`json\n${contractFor('thinker', 'LOOP-BLOCKER-OK')}\n\`\`\``,
    }
  } else if (role === 'orchestrator' && !resumed && !afterTool && text.includes('LOOP-RESTART')) {
    message = {
      role: 'assistant',
      content: null,
      tool_calls: [{
        id: `loop-restart-${Date.now()}`,
        type: 'function',
        function: {
          name: 'dispatch_jobs',
          arguments: JSON.stringify({
            jobs: [
              { role: 'department-manager', task: 'LOOP-RESTART-A: laeuft ueber den Neustart.', acceptance: 'A ist abgenommen, wenn der Job nach dem Neustart terminal ist.' },
              { role: 'department-manager', task: 'LOOP-RESTART-B: bleibt beim Neustart queued.', acceptance: 'B ist abgenommen, wenn er queued bleibt und spaeter laeuft.' },
            ],
            context: 'Neustart-Test: A laeuft, B wartet auf einen freien Worker.',
          }),
        },
      }],
    }
  } else if (role === 'orchestrator' && resumed && !afterTool && text.includes('LOOP-RESTART')) {
    restartResumes += 1
    if (restartResumes === 1) {
      const failedIds = [...text.matchAll(/\[department-manager\] (job-[a-z0-9-]+) · failed/g)].map((match) => match[1])
      if (failedIds.length) {
        message = {
          role: 'assistant',
          content: null,
          tool_calls: [{
            id: `loop-restart-repair-${Date.now()}`,
            type: 'function',
            function: {
              name: 'dispatch_jobs',
              arguments: JSON.stringify({
                jobs: failedIds.map((id, index) => ({
                  role: 'department-manager',
                  task: `LOOP-RESTART-C${index + 1}: repariere den abgebrochenen Slice.`,
                  acceptance: 'Reparatur ist abgenommen, wenn der Slice terminal gruen ist.',
                  context: 'Neustart-Test: den abgebrochenen Slice explizit ersetzen.',
                  replaces_job_id: id,
                })),
              }),
            },
          }],
        }
      } else {
        message = {
          role: 'assistant',
          content: `Neustart-Ergebnis.\n\nCONTRACT:\n\`\`\`json\n${contractFor(role, 'LOOP-RESTART-OK')}\n\`\`\``,
        }
      }
    } else {
      message = {
        role: 'assistant',
        content: `Neustart-Ergebnis.\n\nCONTRACT:\n\`\`\`json\n${contractFor(role, 'LOOP-RESTART-OK')}\n\`\`\``,
      }
    }
  } else if (role === 'orchestrator' && !resumed && !afterTool && text.includes('LOOP-LIMIT')) {
    message = {
      role: 'assistant',
      content: null,
      tool_calls: [{
        id: `loop-limit-${Date.now()}`,
        type: 'function',
        function: {
          name: 'dispatch_job',
          arguments: JSON.stringify({ role: 'department-manager', task: 'LOOP-LIMIT-A: erste Runde.', acceptance: 'Erste Runde ist abgenommen, wenn sie terminal endet.' }),
        },
      }],
    }
  } else if (role === 'orchestrator' && resumed && !afterTool && text.includes('LOOP-LIMIT')) {
    if (limitResumes <= 2) {
      const suffix = limitResumes === 1 ? 'B' : 'C'
      message = {
        role: 'assistant',
        content: null,
        tool_calls: [{
          id: `loop-limit-${suffix}-${Date.now()}`,
          type: 'function',
          function: {
            name: 'dispatch_job',
            arguments: JSON.stringify({ role: 'department-manager', task: `LOOP-LIMIT-${suffix}: Runde ${limitResumes + 1}.`, acceptance: 'Jede Runde ist abgenommen, wenn sie terminal endet.' }),
          },
        }],
      }
    } else {
      message = {
        role: 'assistant',
        content: `Limit-Test.\n\nCONTRACT:\n\`\`\`json\n${contractFor(role, 'LOOP-LIMIT-OK')}\n\`\`\``,
      }
    }
  } else if (role === 'orchestrator' && !resumed && !afterTool && text.includes('LOOP-MASK')) {
    message = {
      role: 'assistant',
      content: null,
      tool_calls: [{
        id: `loop-mask-${Date.now()}`,
        type: 'function',
        function: {
          name: 'dispatch_jobs',
          arguments: JSON.stringify({
            jobs: [
              { role: 'department-manager', task: 'LOOP-MASK-A: unabhaengiger Slice A.', acceptance: 'Slice A ist abgenommen, wenn er unabhaengig terminal ist.', context: 'STUB-MODE=MASK-A' },
              { role: 'department-manager', task: 'LOOP-MASK-B: unabhaengiger Slice B.', acceptance: 'Slice B ist abgenommen, wenn er unabhaengig terminal ist.', context: 'STUB-MODE=MASK-B' },
            ],
            context: 'Zwei unabhaengige Slices; keine Reparaturbindung.',
          }),
        },
      }],
    }
  } else if (role === 'orchestrator' && resumed && text.includes('LOOP-REPAIR') && repairResumes === 1) {
    const failedChildId = /\[department-manager\] (job-[a-z0-9-]+) · blocked/.exec(text)?.[1] || null
    message = {
      role: 'assistant',
      content: null,
      tool_calls: [{
        id: `loop-repair-${Date.now()}`,
        type: 'function',
        function: {
          name: 'dispatch_job',
          arguments: JSON.stringify({
            role: 'department-manager',
            task: 'LOOP-REPAIR-GOOD: repariere den negativen Pfad.',
            acceptance: 'Reparatur ist abgenommen, wenn der Pfad gruen endet.',
            context: 'STUB-MODE=REPAIR-GOOD; der erste Versuch ist blockiert.',
            replaces_job_id: failedChildId,
          }),
        },
      }],
    }
  } else if (repairBad || failedChild || maskBad) {
    message = {
      role: 'assistant',
      content: `Negativfall: Kind blockiert.\n\nCONTRACT:\n\`\`\`json\n${blockedContractFor(role, maskBad ? 'LOOP-MASK-A-BLOCKED' : repairBad ? 'LOOP-REPAIR-BAD-BLOCKED' : 'LOOP-CHILD-BLOCKED')}\n\`\`\``,
    }
  } else if (role === 'editor' || resumed || afterTool || missingChildFirst) {
    const summary = resumed && role === 'orchestrator' && text.includes('LOOP-REPAIR') && repairResumes >= 2
      ? 'LOOP-REPAIR-OK'
      : resumed ? `LOOP-RESUME-OK ${role}` : `LOOP-RESULT ${role}`
    message = {
      role: 'assistant',
      content: `Delegationsloop-Bericht ${role}.\n\nCONTRACT:\n\`\`\`json\n${contractFor(role, summary)}\n\`\`\``,
    }
  } else {
    const nextRole = role === 'orchestrator' ? 'department-manager'
      : role === 'department-manager' ? 'team-lead'
        : role === 'team-lead' ? 'editor' : null
    if (!nextRole) throw new Error(`Kein Kind fuer ${role}`)
    const marker = nextRole === 'department-manager' ? (text.includes('LOOP-REPAIR') ? 'LOOP-REPAIR-BAD: pruefe den negativen Pfad.' : text.includes('LOOP-FAILED') ? 'LOOP-FAILED-CHILD: pruefe den negativen Pfad.' : 'LOOP-CHILD: pruefe die Abteilung.')
      : nextRole === 'team-lead' ? 'LOOP-GRAND: pruefe das Team.'
        : 'LOOP-LEAF: pruefe die Datei.'
    message = {
      role: 'assistant',
      content: null,
      tool_calls: [{
        id: `loop-${role}-${Date.now()}`,
        type: 'function',
        function: {
          name: 'dispatch_job',
          arguments: JSON.stringify({
            role: nextRole,
            task: marker,
            // `acceptance` ist Pflicht; ohne sie lehnt dispatch_jobs ab und der
            // Stub liefert einen Contract ohne Kind. Der Test will die Kette,
            // nicht den Eingabefehler.
            acceptance: 'Das Kind ist abgenommen, wenn es terminal ist.',
            context: nextRole === 'department-manager' && text.includes('LOOP-REPAIR')
              ? 'STUB-MODE=REPAIR-BAD; Elternrolle orchestrator.'
              : `Elternrolle ${role}; Delegationsloop.`,
          }),
        },
      }],
    }
  }

  res.writeHead(200, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({
    id: `loop-stub-${Date.now()}`,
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

const json = async (url, options) => {
  const response = await fetch(url, options)
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(`${url} -> ${response.status} ${data.error || ''}`)
  return data
}
const post = (url, body) => json(url, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})
const waitFor = async (url) => {
  for (let i = 0; i < 120; i++) {
    // Testaufbau: Fehler absichtlich ignoriert
    try { if ((await fetch(url)).ok) return true } catch {}
    await sleep(100)
  }
  return false
}
const waitJob = async (id) => {
  let last = null
  // 70 s statt 35 s: ein gehaltener Kind-Slice (hold) plus Last im Pool
  // braucht laenger als das alte Fenster, ohne dass Recovery kaputt waere.
  for (let i = 0; i < 700; i++) {
    last = await json(`${BASE}/api/jobs/${id}`)
    if (!['running', 'queued', 'waiting'].includes(last.state)) return last
    await sleep(100)
  }
  return last
}

const env = {
  ...process.env,
  FACTORY_PORT: String(PORT),
  FACTORY_HOST: '127.0.0.1',
  FACTORY_DATA_DIR: path.relative(ROOT, E2E_DIR),
  FACTORY_DB: path.relative(ROOT, path.join(E2E_DIR, 'factory.db')),
  FACTORY_RUN_SOURCE: 'delegation-loop',
  FACTORY_PROVIDER: 'nvidia',
  FACTORY_MODEL: 'nvidia/nemotron-3.5-lightning-30b-a3b',
  // Vier, nicht fuenf: drei Blocker + Root belegen den Pool. Der Root gibt
  // beim Warten seinen Slot frei, dann startet A und B bleibt queued. Mit
  // fuenf Arbeitern passt nach dem Warten auch B noch in den Pool und der
  // Zustand "ein Kind laeuft, eines wartet" ist nicht herstellbar.
  // Die CPU-Heuristik aus `capacityWorkers` wuerde die Zahl auf diesem Host
  // (2 Kerne) je nach Nachbarlast auf 1-3 senken; dann startet nicht einmal
  // der dritte Blocker. Der Schalter pinnt nur die Lastkomponente, nicht die
  // Provider-Slots.
  FACTORY_WORKERS: '4',
  FACTORY_WORKER_LOAD_CAP: '0',
  FACTORY_HEARTBEAT_MS: '500',
  FACTORY_MAX_DELEGATION_ROUNDS: '2',
  FACTORY_DELEGATION_WAIT_TIMEOUT_MS: '0',
  // Diese Suite misst die Delegationsschleife, nicht den RPM-Deckel: die Kette
  // macht legitim mehr als 100 Modellaufrufe pro Minute. Bei 100 endete der
  // Deckel-Test mit "alle Schluessel gesperrt" statt mit "Delegationslimit".
  FACTORY_RPM_LIMIT: '1000',
  FACTORY_BASE_URL: stubBase,
  NVIDIA_API_KEY: 'nvapi-delegation-loop-123456',
  NVIDIA_NIM_API_KEY: '',
  NVIDIA_API_KEYS: '',
  FACTORY_API_KEY: '',
  AGENT_KEYS: '',
  AGENT_KEYS_FILE: '',
  AGNES_API_KEY: '',
  OPENROUTER_API_KEY: '',
  GROQ_API_KEY: '',
  // Alle uebrigen Key-Namen der Registry leer: ein nicht geleerter Name
  // faellt in der Key-Aufloesung auf die Projekt-.env zurueck und der
  // Stub-Daemon routet an echte Provider (gemessen: Agnes-Diagnosejobs).
  AGNES_API_KEY_2: '',
  GEMINI_API_KEY: '',
  GOOGLE_API_KEY: '',
  MISTRAL_API_KEY: '',
  CEREBRAS_API_KEY: '',
  TOGETHER_API_KEY: '',
  GITHUB_TOKEN: '',
  GH_TOKEN: '',
  OPENAI_API_KEY: '',
}
let daemon = null
let daemonLog = ''
function startDaemon() {
  daemon = spawn(process.execPath, [path.join(ROOT, 'factory', 'server.mjs')], {
    cwd: ROOT,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  daemon.stdout.on('data', (data) => (daemonLog += data))
  daemon.stderr.on('data', (data) => (daemonLog += data))
}
async function stopDaemon() {
  if (!daemon) return
  const child = daemon
  const exited = new Promise((resolve) => child.once('exit', resolve))
  child.kill('SIGKILL')
  await Promise.race([exited, sleep(3000)])
  daemon = null
}
// Der Port ist seit dem 13.12.2026 frei gewaehlt (siehe oben). Diese Pruefung
// bleibt als Wettlauf-Schutz: zwischen Wahl und Start koennte ihn ein anderer
// Prozess nehmen. Dann haette die Kette gegen einen unbekannten Daemon
// gemessen und jeder Job waere mit `Provider nicht erreichbar (netz)`
// gestorben, ohne dass der Stub einen einzigen Aufruf sieht.
const held = await portHold(PORT)
if (held) {
  console.log(`FAIL  loop.port — ${held}; die Suite startet keinen zweiten Daemon auf einem fremden Port.`)
  process.exit(1)
}
startDaemon()

try {
  if (!(await waitFor(`${BASE}/api/health`))) throw new Error(`Daemon nicht erreichbar:\n${daemonLog.slice(-3000)}`)
  // Die PID aus `/api/health` muss das gestartete Kind sein. Sonst lief die
  // Kette gegen einen fremden Daemon und der eigene Stub blieb stumm.
  const own = await assureOwnDaemon(BASE, daemon.pid)
  if (!own.ok) throw new Error(own.reason)

  // FACTORY_MODEL ist seit S1 Praeferenz, kein Pool-Eintrag. Ohne diesen Seed
  // routet kein Job und die Kette stirbt vor dem ersten Delegationsschritt
  // (Exit 99). Der Eintrag liegt in der DB und ueberlebt Daemon-Neustarts.
  const seeded = await post(`${BASE}/api/config/models`, {
    provider: 'nvidia',
    model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
    pool: true,
  })
  if (!seeded.saved) throw new Error(`Pool-Auswahl fehlgeschlagen: ${JSON.stringify(seeded).slice(0, 300)}`)
  const session = await post(`${BASE}/api/sessions`, { name: 'Delegationsloop', project: 'factory' })
  const started = await post(`${BASE}/api/sessions/${session.id}/swarm`, {
    goal: 'LOOP-ROOT: Delegiere die Kette bis zum Editor und pruefe das Ergebnis.',
    hierarchical: true,
  })
  ok('loop.api_start', started.jobs?.length === 1 && started.jobs[0]?.role === 'orchestrator', JSON.stringify(started.jobs?.map((job) => job.role)))

  const root = await waitJob(started.jobs[0].id)
  ok('loop.root_terminal', root.state === 'complete' && root.exit === 0, `${root.state}/${root.exit} ${root.contractError || root.error || ''}`)
  ok('loop.root_resumed', String(root.result || '').includes('LOOP-RESUME-OK'), String(root.result || '').slice(-120).replace(/\n/g, ' '))

  const trace = await json(`${BASE}/api/trace?limit=1000`)
  const events = trace.events || []
  const waitingEvents = events.filter((event) => event.type === 'job.waiting' && event.jobId === root.id)
  const wakeEvents = events.filter((event) => event.type === 'manager.wake' && event.jobId === root.id)
  const resumeEvents = events.filter((event) => event.type === 'job.resume_context' && event.jobId === root.id)
  ok('loop.root_waited_idle', waitingEvents.length === 1 && resumeEvents.length === 1, `waiting=${waitingEvents.length} resume=${resumeEvents.length}`)
  ok('loop.root_woken', wakeEvents.length === 1 && wakeEvents[0].agentId === root.agentId, JSON.stringify(wakeEvents[0] || null))

  const childEvent = events.find((event) => event.type === 'job.queued' && event.parentId === root.id)
  const child = childEvent ? await waitJob(childEvent.jobId) : null
  const grandEvent = events.find((event) => event.type === 'job.queued' && event.parentId === child?.id)
  const grand = grandEvent ? await waitJob(grandEvent.jobId) : null
  const leafEvent = events.find((event) => event.type === 'job.queued' && event.parentId === grand?.id)
  const leaf = leafEvent ? await waitJob(leafEvent.jobId) : null
  ok('loop.chain_roles', child?.role === 'department-manager' && grand?.role === 'team-lead' && leaf?.role === 'editor', JSON.stringify([child?.role, grand?.role, leaf?.role]))
  ok('loop.chain_complete', [child, grand, leaf].every((job) => job?.state === 'complete' && job?.exit === 0), [child, grand, leaf].map((job) => `${job?.role}:${job?.state}/${job?.exit}`).join(' · '))

  const status = await json(`${BASE}/api/status`)
  ok('loop.no_waiting_left', (status.waitingJobs || []).length === 0, String((status.waitingJobs || []).length))
  ok('loop.manager_heartbeat', Boolean(status.managerHeartbeat?.orchestrator), JSON.stringify(status.managerHeartbeat || null))
  ok('loop.no_invalid_contract', ![root, child, grand, leaf].some((job) => job?.status === 'invalid_contract'), 'kein invalid_contract in der Kette')
  ok('loop.resume_content', resumeSawChild, 'Kind-Ergebnis stand im Resume-Prompt')

  // Ohne Delegation darf der Manager nicht sofort als invalid_contract enden:
  // der Contract-Fehler wird im selben Loop korrigiert.
  const noChild = await post(`${BASE}/api/jobs`, {
    role: 'orchestrator',
    task: 'LOOP-NOCHILD: Liefere einen Contract, aber delegiere zuerst einen Kind-Job.',
    sessionId: session.id,
  })
  const noChildDone = await waitJob(noChild.id)
  const noChildTrace = await json(`${BASE}/api/trace?limit=1000`)
  const noChildEvents = noChildTrace.events || []
  const contractRejected = noChildEvents.some((event) => event.type === 'job.contract' && event.jobId === noChild.id && /keinen Kind-Job/.test(event.grund || ''))
  const noChildDispatched = noChildEvents.some((event) => event.type === 'job.queued' && event.parentId === noChild.id)
  ok('loop.manager_corrects_missing_child', noChildDone.state === 'complete' && noChildDone.exit === 0 && contractRejected && noChildDispatched, `${noChildDone.state}/${noChildDone.exit} rejected=${contractRejected} dispatched=${noChildDispatched}`)
  ok('loop.stub_used', stubRequests.length >= 8, `${stubRequests.length} Modellaufrufe`)

  // Negativfall: Ein blockiertes Kind darf nicht als complete durchgehen.
  const failed = await post(`${BASE}/api/jobs`, {
    role: 'orchestrator',
    task: 'LOOP-FAILED: Delegiere einen Job, dessen Kind blockiert endet.',
    sessionId: session.id,
  })
  const failedDone = await waitJob(failed.id)
  // Ein gescheitertes Kind ist kein ungueltiger Vertrag: `blocked`/96 mit dem
  // Kind als Grund, keine `invalid_contract`/95. Die Zuordnung steht in
  // `outcomeFor`; der Vertrag des Managers war in Ordnung.
  ok('loop.failed_child_blocked', failedDone.state === 'blocked' && failedDone.status === 'blocked' && failedDone.exit === 96 && !failedDone.contractError && /nicht erfolgreich/.test(failedDone.error || ''), `${failedDone.state}/${failedDone.status}/${failedDone.exit} ${failedDone.error || failedDone.contractError || ''}`)
  const failedAgents = await json(`${BASE}/api/agents`)
  const failedAgent = (failedAgents.agents || []).find((agent) => agent.id === failedDone.agentId)
  // Der Grund muss auch am Agenten stehen. Vorher kam der Modelltext durch und
  // der Agent stand auf `done`, obwohl der Job `blocked` war.
  ok('loop.failed_child_agent_blocked', failedAgent?.status?.state === 'blocked' && /nicht erfolgreich/.test(failedAgent?.status?.summary || ''), JSON.stringify({ state: failedAgent?.status?.state || null, summary: failedAgent?.status?.summary || null }))

  // Ohne explizite Reparaturbindung darf ein erfolgreicher gleicher Rollen-Job
  // einen unabhaengigen Fehlversuch nicht verdecken.
  const masked = await post(`${BASE}/api/jobs`, {
    role: 'orchestrator',
    task: 'LOOP-MASK: Zwei unabhaengige Slices, einer scheitert.',
    sessionId: session.id,
  })
  const maskedDone = await waitJob(masked.id)
  // Derselbe Ausgang wie oben: der unabhaengige Fehlversuch bleibt blockierend,
  // er heisst nur `blocked` mit Kind als Grund, nicht `invalid_contract`.
  ok('loop.no_silent_supersede_blocked', maskedDone.state === 'blocked' && maskedDone.status === 'blocked' && maskedDone.exit === 96 && /nicht erfolgreich/.test(maskedDone.error || ''), `${maskedDone.state}/${maskedDone.status}/${maskedDone.exit} ${maskedDone.error || maskedDone.contractError || ''}`)

  // Ein spaeterer erfolgreicher Job derselben Rolle ist die Reparatur des
  // Fehlversuchs. Der Manager muss danach wieder complete erreichen koennen.
  const repair = await post(`${BASE}/api/jobs`, {
    role: 'orchestrator',
    task: 'LOOP-REPAIR: Repariere den blockierten Pfad mit einem zweiten Kind.',
    sessionId: session.id,
  })
  const repairDone = await waitJob(repair.id)
  ok('loop.repair_complete', repairDone.state === 'complete' && repairDone.exit === 0 && String(repairDone.result || '').includes('LOOP-REPAIR-OK'), `${repairDone.state}/${repairDone.exit} ${repairDone.error || repairDone.contractError || repairDone.status}`)

  // ── Echter Prozessneustart mit einem laufenden und einem queued Kind ────────
  // Drei Blocker halten drei der vier Worker. Der Root belegt beim Start den
  // vierten, gibt ihn aber frei, sobald er auf seine Kinder wartet: dann startet
  // A und B bleibt deterministisch queued. Zwei Blocker reichten nicht — der
  // Root-Wartezustand gibt seinen Worker zurueck, B bekam den Slot und lief in
  // der Stichprobe schon durch.
  const restartSession = await post(`${BASE}/api/sessions`, { name: 'Neustart-Recovery', project: 'factory' })
  const blockers = await Promise.all([
    post(`${BASE}/api/jobs`, { role: 'thinker', task: 'LOOP-BLOCKER-A: halte einen Worker.', sessionId: restartSession.id }),
    post(`${BASE}/api/jobs`, { role: 'thinker', task: 'LOOP-BLOCKER-B: halte einen Worker.', sessionId: restartSession.id }),
    post(`${BASE}/api/jobs`, { role: 'thinker', task: 'LOOP-BLOCKER-C: halte einen Worker.', sessionId: restartSession.id }),
  ])
  // Deadline statt Iterationen: unter paralleler Last kostet ein Status-Call
  // mehr als die 100 ms Schlaf, deshalb mass ein fester Zaehler den Zufall.
  let blockersReady = false
  let blockerStates = 'kein Status gelesen'
  const blockersDeadline = Date.now() + 30000
  while (Date.now() < blockersDeadline) {
    const live = await json(`${BASE}/api/status`)
    const rows = (live.jobs || []).filter((job) => job.task.includes('LOOP-BLOCKER-'))
    blockerStates = rows.map((job) => `${job.id}:${job.state}`).join(',') || `${blockers.length} gepostet, 0 im Status`
    if (rows.length === 3 && rows.every((job) => job.state === 'running')) { blockersReady = true; break }
    await sleep(100)
  }
  // Die IDs allein sagen nichts: bei Rot muss der Zustand im Log stehen.
  ok('loop.restart_blockers_ready', blockersReady, blockerStates)

  const restart = await post(`${BASE}/api/jobs`, {
    role: 'orchestrator',
    task: 'LOOP-RESTART: Zwei Slices, ein harter Daemon-Neustart.',
    sessionId: restartSession.id,
  })
  let beforeRestart = null
  let restartA = null
  let restartB = null
  // Der Kill ist nur dann ein Recovery-Test, wenn der Root wirklich wartet.
  // Unter Last braucht der Dispatch bis zum Wait deutlich laenger als 15 s;
  // ein zu frueher Kill trifft einen "running"-Root und der Crash-Sweep macht
  // daraus failed/99 — gemessen wurde dann der Abbruch, nicht die Recovery.
  const beforeKillDeadline = Date.now() + 60000
  while (Date.now() < beforeKillDeadline) {
    const live = await json(`${BASE}/api/status`)
    beforeRestart = (live.jobs || []).find((job) => job.id === restart.id)
    restartA = (live.jobs || []).find((job) => job.task.includes('LOOP-RESTART-A'))
    restartB = (live.jobs || []).find((job) => job.task.includes('LOOP-RESTART-B'))
    if (beforeRestart?.state === 'waiting' && restartA?.state === 'running' && restartB?.state === 'queued') break
    await sleep(100)
  }
  const rootAgentId = beforeRestart?.agentId || null
  ok('loop.restart_state_before_kill', beforeRestart?.state === 'waiting' && restartA?.state === 'running' && restartB?.state === 'queued' && Boolean(rootAgentId), JSON.stringify({ root: beforeRestart?.state, a: restartA?.state, b: restartB?.state, agent: rootAgentId }))

  await stopDaemon()
  // Der Prozess ist tot; die Wartebeziehung muss jetzt in SQLite stehen, nicht
  // nur im Speicher des alten Daemons.
  const stoppedDb = new DatabaseSync(path.join(E2E_DIR, 'factory.db'))
  const persistedWait = stoppedDb.prepare('SELECT rounds, waiting_at FROM job_waits WHERE job_id = ?').get(restart.id)
  stoppedDb.close()
  ok('loop.restart_wait_persisted', Boolean(persistedWait?.waiting_at) && Number(persistedWait?.rounds) >= 1, JSON.stringify(persistedWait || null))
  startDaemon()
  if (!(await waitFor(`${BASE}/api/health`))) throw new Error(`Daemon nach Neustart nicht erreichbar:\n${daemonLog.slice(-3000)}`)
  // Auf den Zustandsuebergang warten statt 300 ms zu schlafen. Der Stub wird
  // unterschiedlich schnell fertig: je nach Lauf war der Agent nach dem
  // Neustart noch "working" (Kind gerade beendet), "idle" (wartet wieder) oder
  // schon "done" (Job fertig). Ein festes Zeitfenster misst Zufall, nicht
  // Recovery. Gueltig ist beides: idle oder done. Haengen ("working",
  // "waiting", "blocked" oder Agent weg) bleibt rot.
  const settleStart = Date.now()
  const settleDeadline = settleStart + 15000
  let afterRestart = await json(`${BASE}/api/jobs/${restart.id}`)
  let afterAgent = null
  let restState = null
  while (Date.now() < settleDeadline) {
    afterRestart = await json(`${BASE}/api/jobs/${restart.id}`)
    const afterAgents = await json(`${BASE}/api/agents`)
    afterAgent = (afterAgents.agents || []).find((agent) => agent.id === afterRestart.agentId) || null
    restState = afterAgent?.status?.state || null
    if (restState === 'idle' || restState === 'done') break
    await sleep(100)
  }
  ok('loop.restart_same_agent', ['waiting', 'queued', 'running', 'complete'].includes(afterRestart.state) && afterRestart.agentId === rootAgentId, JSON.stringify({ state: afterRestart.state, before: rootAgentId, after: afterRestart.agentId }))
  // Die Meldung nennt die tatsaechlich gewartete Zeit, nicht die Konstante:
  // eine verkuerzte Deadline darf nicht als 15000 ms im Log stehen, und ein
  // fehlender Agent ist etwas anderes als ein Agent in einem Nicht-Endzustand.
  ok('loop.restart_agent_idle', restState === 'idle' || restState === 'done',
    JSON.stringify({
      agent: afterRestart.agentId || null,
      state: restState,
      job: afterRestart.state,
      waitedMs: Date.now() - settleStart,
      deadlineMs: settleDeadline - settleStart,
      summary: afterAgent?.status?.summary || null,
      hinweis: afterAgent ? null : 'Agent nicht in /api/agents',
    }))

  const restartDone = await waitJob(restart.id)
  ok('loop.restart_complete', restartDone.state === 'complete' && restartDone.exit === 0 && String(restartDone.result || '').includes('LOOP-RESTART-OK'), `${restartDone.state}/${restartDone.exit} ${restartDone.error || restartDone.contractError || restartDone.status}`)
  const restartTrace = await json(`${BASE}/api/trace?limit=1500`)
  const restartWake = (restartTrace.events || []).filter((event) => event.type === 'manager.wake' && event.jobId === restart.id).at(-1)
  ok('loop.restart_wake', restartWake && restartWake.agentId === rootAgentId && ['event.job.end', 'event.manager.wait'].includes(restartWake.quelle), JSON.stringify(restartWake || null))

  // Nach dem Neustart laufen die Blocker erneut und halten wieder Worker. Erst
  // wenn sie terminal sind, hat der Deckel-Test die volle Kapazitaet; sonst
  // misst er Worker-Mangel statt Delegationsrunden.
  let blockersGone = false
  const blockersGoneDeadline = Date.now() + 40000
  while (Date.now() < blockersGoneDeadline) {
    const live = await json(`${BASE}/api/status`)
    const rows = (live.jobs || []).filter((job) => job.task.includes('LOOP-BLOCKER-'))
    if (rows.every((job) => !['running', 'queued', 'waiting'].includes(job.state))) { blockersGone = true; break }
    await sleep(100)
  }
  ok('loop.restart_blockers_released', blockersGone, 'Blocker terminal, Worker frei vor dem Deckel-Test')

  // ── Delegationsdeckel: drei Runden anfordern, bei Limit 2 blockieren ───────
  const limitSession = await post(`${BASE}/api/sessions`, { name: 'Delegationslimit', project: 'factory' })
  const limit = await post(`${BASE}/api/jobs`, {
    role: 'orchestrator',
    task: 'LOOP-LIMIT: Fordere mehr Runden an, als der Deckel erlaubt.',
    sessionId: limitSession.id,
  })
  const limitDone = await waitJob(limit.id)
  ok('loop.delegation_limit_blocked', limitDone.state === 'blocked' && limitDone.status === 'blocked' && limitDone.exit === 96 && /Delegationslimit/.test(limitDone.contractError || ''), `${limitDone.state}/${limitDone.status}/${limitDone.exit} ${limitDone.contractError || limitDone.error || ''}`)
  const limitAgents = await json(`${BASE}/api/agents`)
  const limitAgent = (limitAgents.agents || []).find((agent) => agent.id === limitDone.agentId)
  // Der Agent darf nicht irgendein "blocked" melden: der Grund muss der Deckel
  // sein. Vorher war diese Pruefung gruen, weil die Zusammenfassung einen
  // Referenzfehler ("attemptOutcomes is not defined") enthielt.
  ok('loop.delegation_limit_agent_blocked', limitAgent?.status?.state === 'blocked' && /Delegationslimit/.test(limitAgent?.status?.summary || ''), JSON.stringify({ state: limitAgent?.status?.state || null, summary: limitAgent?.status?.summary || null }))
} catch (error) {
  failed += 1
  console.error(`FAIL  loop.e2e — ${error.stack || error.message}`)
  if (daemonLog) console.error(daemonLog.slice(-4000))
} finally {
  await stopDaemon()
  await new Promise((resolve) => stub.close(resolve))
  for (let i = 0; i < 10; i++) {
    try { rmSync(E2E_DIR, { recursive: true, force: true }); break } catch { await sleep(150) }
  }
}

if (failed) {
  console.error(`${failed} Delegationsloop-Pruefung(en) rot`)
  process.exit(1)
}
console.log('Delegationsloop-Pruefungen gruen')
