// Lueckenprobe Delegation: die Faelle, die niemand geplant hat.
//
// Jede Erwartung steht VOR dem Lauf als Kommentar. Sie kommt aus dem Auftrag
// ("der Orchestrator muss delegieren koennen", "eine Stufe ist erst fertig,
// wenn der Kind-Baum terminal ist"), nicht aus dem, was die Funktion gerade
// zurueckgibt. Ein Test, der die Implementierung abschreibt, ist gruen und
// wertlos.
//
// Die Faelle:
//  1. Stufe 1 (Phase `plan`) bekommt Delegationswerkzeuge. "Kein Werkzeug" ist
//     genau der Zustand, der die Mission auf `partial` (Exit 96) festhaelt.
//  2. Stufe 1 schreibt nicht. Ein erteiltes Schreibrecht ist keine Erlaubnis
//     in der Planungsphase.
//  3. Ein Manager, der `complete` ohne Kind meldet, ist nicht fertig.
//  4. Ein erlaubter Rollenname legt ein Kind an.
//  5. Die Stufe wartet auf ihr Kind, statt sich abzuschliessen.
//  6. Eine fremde Rolle wird abgelehnt, nicht still verschluckt.
//  7. Ein Auftrag ohne Abnahme wird abgelehnt.
//  8. Derselbe Auftrag zweimal ergibt ein Kind, nicht zwei.
//  9. Ein Abbruch zwischen Setup und Exchange hinterlaesst keinen halben Job.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-gaps-orch-'))
process.env.FACTORY_DATA_DIR = DIR
process.env.FACTORY_DB = path.join(DIR, 'gaps-orch.db')
process.env.FACTORY_WORKERS = '1'
process.env.FACTORY_HEARTBEAT_MS = '600000'
process.env.FACTORY_RPM_LIMIT = '1000'
process.env.FACTORY_MODEL = 'nvidia/nemotron-3.5-super-vl-120b-a12b'
delete process.env.Agnes
delete process.env.Nvidia
process.env.NVIDIA_API_KEY = 'gaps-stub-key'
process.env.NVIDIA_API_KEYS = 'gaps-stub-key'
process.env.FACTORY_API_KEY = 'gaps-stub-key'

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// --- Provider-Stub: dieselbe Antwortform wie ein echter Chat-Provider -------
// `script` ist eine Warteschlange. Was der Stub tut, entscheidet der Test, nicht
// das Modell; der Pfad darunter ist der echte (`chat()`).
const requests = []
let script = []
globalThis.fetch = async (url, init = {}) => {
  const body = JSON.parse(init.body || '{}')
  requests.push(body)
  const isStagePrompt = String(JSON.stringify(body.messages || [])).includes('AUTONOME MISSION')
  // Preflight und andere Vorlaeufe sind nicht der Fall: sie bekommen eine
  // neutrale Antwort und verbrauchen das Skript nicht.
  const next = isStagePrompt ? (script.shift() || { content: 'kein Skript mehr' }) : { content: 'ok' }
  const message = next.tools
    ? { role: 'assistant', content: next.content || '', tool_calls: next.tools }
    : { role: 'assistant', content: next.content || '' }
  return new Response(JSON.stringify({
    id: 'gaps-stub',
    object: 'chat.completion',
    created: Math.floor(Date.now() / 1000),
    model: body.model || 'gaps-stub',
    choices: [{ index: 0, finish_reason: next.tools ? 'tool_calls' : 'stop', message }],
    usage: { prompt_tokens: 500, completion_tokens: 50, total_tokens: 550 },
  }), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

const contractBlock = (extra = {}) => {
  const contract = {
    role: 'orchestrator',
    status: 'complete',
    summary: 'Stufe 1 abgeschlossen',
    scope: 'Nur die Planung dieser Mission.',
    acceptance: 'Ein Plan mit belegten Schritten liegt vor.',
    evidence: [],
    // Der Contract ist ohne Board kein Contract: der Envelope-Check weist ihn
    // sonst als Formatfehler ab und der Fall prueft das Falsche.
    board: { state: 'done', summary: 'Stufe abgeschlossen', openTasks: [], knownIssues: [], checked: [], handoff: 'nichts offen' },
    ...extra,
  }
  return `Fertig.\n\nCONTRACT:\n\`\`\`json\n${JSON.stringify(contract)}\n\`\`\``
}

try {
  const { config } = await import('../lib/store.mjs')
  // Eine Contract-Runde, nicht drei. Der Fall misst den Wartezustand des
  // Parents, nicht die Geduld des Kindes: mit `contractRetries` aus der
  // Betreiberkonfiguration haengt die Laufzeit des Falls an einer Zahl, die
  // niemand fuer den Test setzt. Ein Versuch macht das Kind in Sekunden
  // terminal, ohne die Aussage zu aendern (es endet weiter ohne Contract).
  config.contractRetries = 0
  const { init, shutdown } = await import('../lib/orchestrator.mjs')
  const { createSession } = await import('../lib/session-repo.mjs')
  const { startMission } = await import('../lib/mission.mjs')
  const { get, all, run } = await import('../lib/db.mjs')
  const { execTool } = await import('../lib/tools.mjs')
  const { resolveCapabilities } = await import('../lib/tools/defs.mjs')
  const { failTurnStart } = await import('../lib/orchestrator/turn/setup.mjs')

  const now = new Date().toISOString()
  // Die Pool-Auswahl ist Betreiberentscheidung: genau eine Zeile, damit der
  // echte Router sie wie eine Nutzerauswahl behandelt.
  run(
    "INSERT OR REPLACE INTO provider_models(provider, model, source, context_window, max_output_tokens, free, weight, pool, enabled, stale, fetched_at) VALUES ('nvidia','nvidia/nemotron-3.5-super-vl-120b-a12b','gaps',131072,8192,0,1,1,1,0,?)",
    now,
  )
  const { syncCapabilityRegistry } = await import('../lib/capability-store.mjs')
  syncCapabilityRegistry({})
  // Erst nach der Pool-Zeile starten: die Routenwahl liest sie beim Init.
  await init()

  const terminal = new Set(['complete', 'failed', 'blocked', 'complete_with_errors', 'invalid_contract', 'cancelled', 'waiting'])
  const waitJob = async (id, timeoutMs = 90000) => {
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      const row = get('SELECT * FROM jobs WHERE id = ?', id)
      if (row && terminal.has(row.state)) return row
      await sleep(120)
    }
    return get('SELECT * FROM jobs WHERE id = ?', id) || null
  }
  // Auf ein Ereignis warten, nicht auf eine Dauer. Die Frist ist nur ein
  // Waechter gegen einen haengenden Lauf; sie behauptet nichts ueber Tempo.
  const waitForEvent = async (predicate, timeoutMs = 30000) => {
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      for (const row of all('SELECT type, data FROM events ORDER BY seq DESC LIMIT 400')) {
        let data = {}
        try { data = JSON.parse(row.data || '{}') } catch { data = {} }
        if (predicate({ type: row.type, data })) return { type: row.type, data }
      }
      await sleep(50)
    }
    return null
  }

  // --- 1./2. Werkzeugliste der Stufe 1 -------------------------------------
  // Erwartung: Phase `plan` gibt Lesen und Delegieren. Wer delegieren soll,
  // muss das Werkzeug sehen; wer nicht schreiben darf, darf es nicht sehen.
  const plan = resolveCapabilities({ role: 'orchestrator', phase: 'plan' })
  ok('tools.plan_delegates', plan.tools.includes('dispatch_job') && plan.tools.includes('dispatch_jobs'), plan.tools.join(','))
  ok('tools.plan_no_write', !plan.tools.includes('write_file') && !plan.tools.includes('replace_in_file'), plan.tools.join(','))
  // Recht vorhanden, Werkzeug nicht registriert: der Editor behaelt sein
  // Schreibrecht ausserhalb der Planungsphase.
  const editorPlan = resolveCapabilities({ role: 'editor', phase: 'plan' })
  const editorWork = resolveCapabilities({ role: 'editor', phase: 'work' })
  ok('tools.right_without_registration', editorWork.tools.includes('write_file') && !editorPlan.tools.includes('write_file'),
    `work=${editorWork.tools.includes('write_file')} plan=${editorPlan.tools.includes('write_file')}`)
  // Rolle ohne Delegationsrecht: kein Dispatch-Werkzeug, auch nicht in `work`.
  const editorDelegate = resolveCapabilities({ role: 'editor', phase: 'work' }).tools.some((tool) => tool.startsWith('dispatch'))
  ok('tools.role_without_delegation', editorDelegate === false, `dispatch=${editorDelegate}`)

  // --- 3. Manager ohne Kind delegiert nicht --------------------------------
  // Erwartung: Contract `complete` ohne Kind ist keine Abnahme. Der Job endet
  // als Fehler (95), nicht als gruene Stufe.
  const sessionA = createSession({ name: 'Gaps-Stufe-ohne-Kind', project: 'factory' })
  // Skript vor dem Enqueue: der Worker greift den Job sofort, ein spaeteres
  // Setzen kaeme zu spaet und der Fall pruefte den leeren Stub.
  // Vier Antworten: der Missionsstart verbraucht mehr als einen
  // Stage-Aufruf, bevor der Orchestrator-Turn den Contract bekommt. Diese
  // Suite setzt `contractRetries = 0` (siehe oben), der Contract wird also
  // genau einmal geprueft; der Vorrat deckt den Vorlauf, nicht Wiederholungen.
  script = Array.from({ length: 4 }, () => ({ content: contractBlock() }))
  const runA = await startMission({ goal: 'Gaps: Stufe 1 meldet complete ohne zu delegieren.', sessionId: sessionA.id })
  const afterA = await waitJob(runA.job.id)
  const requestA = requests.find((body) => String(JSON.stringify(body.messages || [])).includes(String(runA.mission.id)))
  const toolsA = (requestA?.tools || []).map((tool) => tool.function.name)
  ok('stage1.request_has_dispatch', toolsA.includes('dispatch_job'), toolsA.join(',') || 'keine Werkzeugliste im Request')
  ok('mission.no_child_rejected',
    afterA?.state === 'complete_with_errors' && Number(afterA?.exit) === 95 && /Kind-Job/.test(String(afterA?.contract_error || '')),
    JSON.stringify({ state: afterA?.state, exit: afterA?.exit, fehler: String(afterA?.contract_error || '').slice(0, 90) }))

  // --- 4./5. Erlaubter Rollenname legt ein Kind an, die Stufe wartet -------
  // Erwartung: der Delegationspfad der Stufe 1 funktioniert; die Stufe gibt
  // den Worker frei und steht auf `waiting`, bis das Kind terminal ist.
  const sessionB = createSession({ name: 'Gaps-Stufe-delegiert', project: 'factory' })
  script = [
    { tools: [{ id: 'gaps-call-1', type: 'function', function: { name: 'dispatch_job', arguments: JSON.stringify({ role: 'department-manager', task: 'Zerlege das Ziel in Arbeitspakete.', acceptance: 'Ein Plan mit zwei belegten Schritten.' }) } }] },
    { content: contractBlock() },
  ]
  const runB = await startMission({ goal: 'Gaps: Stufe 1 delegiert an einen Abteilungsmanager.', sessionId: sessionB.id })
  const afterB = await waitJob(runB.job.id)
  const childrenB = all('SELECT id, role, state FROM jobs WHERE parent_id = ?', runB.job.id)
  ok('dispatch.creates_child', childrenB.length === 1 && childrenB[0].role === 'department-manager', JSON.stringify(childrenB))
  ok('dispatch.stage_waits', afterB?.state === 'waiting', JSON.stringify({ state: afterB?.state, exit: afterB?.exit }))
  // Der Parent bleibt auch nach dem Kind-Ende parked. Das Kind endet ohne
  // Contract, sein Handoff ist leer; ein Weckruf mit leerer Hand gibt dem
  // Manager den naechsten 95. Der Fall wartet auf das belegte Ereignis
  // (`job.end` des Kindes, dann `manager.wake_deferred` des Parents) statt auf
  // eine Pause. Eine feste Frist war hier falsch: das Kind laeuft seine
  // Contract-Versuche aus `config.contractRetries` mit Backoff durch, und das
  // dauert laenger als jede kurze Wartezeit. Der Heartbeat steht im Test auf
  // 10 Minuten und ist kein zweiter Weckpfad.
  const childB = childrenB[0]?.id || null
  const childEnd = childB
    ? await waitForEvent((event) => event.type === 'job.end' && event.data.jobId === childB)
    : null
  const deferred = childB
    ? await waitForEvent((event) => event.type === 'manager.wake_deferred' && event.data.jobId === runB.job.id &&
        (event.data.ohneContract || []).includes(`department-manager:${childB}`))
    : null
  const childRow = childB ? get('SELECT state, exit FROM jobs WHERE id = ?', childB) : null
  const parentAfterChild = get('SELECT state, exit FROM jobs WHERE id = ?', runB.job.id)
  ok('dispatch.stage_waits_after_child_end',
    Boolean(childEnd) && Boolean(deferred) && Boolean(childRow) &&
      !['queued', 'running', 'waiting'].includes(String(childRow.state)) &&
      parentAfterChild?.state === 'waiting',
    JSON.stringify({
      kind: childRow?.state || null,
      exit: childRow?.exit ?? null,
      weckruf: deferred ? 'verzoegert' : 'nicht belegt',
      parent: parentAfterChild?.state || null,
    }))

  // --- 6./7./8./9. Einzelfaelle auf einem aktiven Parent --------------------
  // Fixture: die Stufe ist `running` (zwischen Setup und Exchange), damit die
  // Werkzeugpruefung nicht am Zustand scheitert, sondern an der Sache.
  const fixtureId = 'job_gaps_fixture_orchestrator'
  run(
    `INSERT OR REPLACE INTO jobs(id, role, task, state, created_at, session_id, mission_id)
     VALUES (?, 'orchestrator', 'Gaps-Fixture', 'running', ?, ?, ?)`,
    fixtureId, now, sessionB.id, runB.mission.id,
  )
  const context = { role: 'orchestrator', jobId: fixtureId, sessionId: sessionB.id, workspaceRoot: process.cwd(), approvals: [] }
  const caught = async (fn) => {
    try { await fn(); return null } catch (error) { return error }
  }
  // Erwartung: eine Rolle ausserhalb der Hierarchie wird abgelehnt und legt
  // nichts an — kein halber Auftrag, kein stiller Erfolg.
  const foreign = await caught(() => execTool('dispatch_job', { role: 'editor', task: 'Editiere etwas.', acceptance: 'Datei geaendert.' }, context))
  ok('dispatch.foreign_role_rejected', Boolean(foreign) && /darf nicht an editor delegieren/.test(foreign.message),
    foreign ? foreign.message.slice(0, 90) : 'kein Fehler — Kind angelegt!')
  // Erwartung: ohne pruefbare Abnahme kein Kind.
  const noAcceptance = await caught(() => execTool('dispatch_job', { role: 'department-manager', task: 'Ohne Abnahme.' }, context))
  ok('dispatch.acceptance_required', Boolean(noAcceptance) && /acceptance fehlt/.test(noAcceptance.message),
    noAcceptance ? noAcceptance.message.slice(0, 90) : 'kein Fehler — Kind ohne Abnahme!')
  // Erwartung: derselbe Auftrag zweimal ist derselbe Handoff. Dedupe statt
  // Doppelarbeit; zwei Kinder waeren zwei Wahrheiten fuer eine Aufgabe.
  const dispatchArgs = { role: 'department-manager', task: 'Reparatur desselben Handoffs.', acceptance: 'Ein Kind, nicht zwei.' }
  const first = await execTool('dispatch_job', dispatchArgs, context)
  const second = await execTool('dispatch_job', dispatchArgs, context)
  const fixtureChildren = all('SELECT id FROM jobs WHERE parent_id = ?', fixtureId)
  ok('dispatch.same_task_is_same_handoff',
    Boolean(first?.id) && first.id === second?.id && second?.deduped === true && fixtureChildren.length === 1,
    JSON.stringify({ erst: first?.id, zweit: second?.id, deduped: second?.deduped, kinder: fixtureChildren.length }))
  // Erwartung: ein Fehler vor dem Modellaufruf beendet den Job als 97 und
  // laesst weder Warteschlange noch Kind zurueck.
  const beforeAbort = all('SELECT id FROM jobs WHERE parent_id = ?', fixtureId).length
  const turn = { job: get('SELECT * FROM jobs WHERE id = ?', fixtureId) }
  await failTurnStart(turn, new Error('Gaps: Setup abgebrochen'))
  const afterAbort = get('SELECT state, exit, error FROM jobs WHERE id = ?', fixtureId)
  ok('turn.start_failure_visible',
    afterAbort?.state === 'failed' && Number(afterAbort?.exit) === 97 && /Setup abgebrochen/.test(String(afterAbort?.error || '')) &&
      !get('SELECT 1 AS x FROM job_waits WHERE job_id = ?', fixtureId) &&
      all('SELECT id FROM jobs WHERE parent_id = ?', fixtureId).length === beforeAbort,
    JSON.stringify({ state: afterAbort?.state, exit: afterAbort?.exit, fehler: String(afterAbort?.error || '').slice(0, 60) }))

  // --- 10./11. Werkzeugbedarf gegen Modelle ohne Werkzeuge -----------------
  // Erwartung: ein Manager-Turn braucht Werkzeuge. Kann keine Route sie
  // aufrufen, endet der Aufruf benannt (`tools_unsupported`) — kein Request
  // ohne `tools`, kein stilles `partial` (Exit 96).
  const { chat } = await import('../lib/llm.mjs')
  const stubRoute = (id, canUseTools) => ({
    providerId: 'stub',
    model: { id, baseUrl: 'http://stub.invalid/v1', auth: 'none', supportsTools: canUseTools, maxTokens: 512, contextWindow: 100000 },
  })
  const baseCall = {
    config: { maxSteps: 6, rpmLimit: 40, requestTimeoutMs: 5000 },
    messages: [{ role: 'user', content: 'AUFTRAG: delegiere.' }],
    model: 'stub', providerId: 'stub',
    maxSteps: 6, limitRpm: 40, role: 'orchestrator', jobId: null,
  }
  const beforeBlind = requests.length
  const blind = await caught(() => chat({ ...baseCall, routes: [stubRoute('stumm', false)] }))
  const blindEvents = all(`SELECT data FROM events WHERE type = 'routing.tools_required'`)
  ok('tools.route_without_tools_rejected',
    blind?.code === 'tools_unsupported' && requests.length === beforeBlind && blindEvents.length >= 1,
    JSON.stringify({ code: blind?.code || null, requests: requests.length - beforeBlind, events: blindEvents.length }))
  // Erwartung: mit einer brauchbaren Route laeuft der Turn dort, die
  // verworfene steht im Trace. Kein stiller Wechsel, keine stille Auslassung.
  const mixed = await caught(() => chat({ ...baseCall, routes: [stubRoute('stumm', false), stubRoute('sprachig', true)] }))
  const sentTo = requests.slice(beforeBlind).map((body) => body.model)
  const filtered = all(`SELECT data FROM events WHERE type = 'routing.tools_filtered'`)
  ok('tools.mixed_routes_skip_tool_less',
    !mixed && sentTo.includes('sprachig') && !sentTo.includes('stumm') && filtered.length >= 1,
    JSON.stringify({ modelle: sentTo, filtern: filtered.length }))
  await shutdown?.()
} catch (error) {
  failed += 1
  console.log(`FAIL  gaps.orchestrator_crash — ${error?.stack || error}`)
} finally {
  try { fs.rmSync(DIR, { recursive: true, force: true }) } catch {} // Aufraeumen: Temp-Baum ist Wegwerfware
}

console.log(failed ? `${failed} Delegations-Luecke(n) rot` : 'Delegations-Luecken gruen')
process.exit(failed ? 1 : 0)
