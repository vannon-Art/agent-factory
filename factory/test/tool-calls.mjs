// Werkzeugschicht: was das Modell als Tool-Nachricht zurueckbekommt.
//
// Zwei dokumentierte Defekte in `factory/lib/llm/tool-calls.mjs` (die Datei
// liegt unter `llm/`, nicht unter `lib/` — der Auftrag nannte den kuerzeren
// Pfad):
//   1. `catch { args = {} }` — unparsebares Argument-JSON wird still zu einem
//      leeren Objekt, das Werkzeug laeuft trotzdem. Das Modell bekommt dann
//      "EISDIR"/"Pfad ausserhalb" und korrigiert am falschen Ende.
//   2. `JSON.stringify(result).slice(0, 30000)` — bei Ueberschreitung erhaelt
//      das Modell abgeschnittenes, ungueltiges JSON in der Nachricht, die es
//      parsen soll.
//
// Der Fix haelt den Vertrag fuer kleine Ergebnisse byte-identisch (gleiche
// Nachricht wie vorher) und aendert nur die beiden Fehlerfaelle. Diese
// Verhaltensaenderung ist sichtbar: bei kaputten Argumenten wird das Werkzeug
// nicht mehr ausgefuehrt, und bei >30 kB kommt `{truncated,bytes,preview}`
// statt eines String-Schnitts.
import path from 'node:path'
import { mkdir, writeFile, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.tool-calls-data')
const WORK = path.join(ROOT, 'factory', 'test', 'tool-calls-tmp')


await rm(TMP, { recursive: true, force: true })
await rm(WORK, { recursive: true, force: true })
await mkdir(TMP, { recursive: true })
await mkdir(WORK, { recursive: true })
process.env.FACTORY_DATA_DIR = TMP
process.env.FACTORY_DB = path.join(TMP, 'factory.db')

// `read_file` kappt seinen Text selbst bei ~20 kB — damit laesst sich die
// 30-kB-Grenze der Tool-Nachricht nicht erreichen. `list_dir` liefert bis zu
// 300 Eintraege ungekuerzt; mit langen Dateinamen liegt das JSON-Ergebnis
// sicher ueber 30 kB und die Grenze wird real beruehrt.
const BIGDIR = path.join(WORK, 'bigdir')
await mkdir(BIGDIR, { recursive: true })
await Promise.all(Array.from({ length: 300 }, (_, i) =>
  writeFile(path.join(BIGDIR, `f${String(i).padStart(3, '0')}-${'n'.repeat(150)}.txt`), '', { flag: 'w' })))
const SMALL = path.join(WORK, 'small.txt')
await writeFile(SMALL, 'zeile eins\nzeile zwei', 'utf8')

const { runToolCalls, toolResultContent, utf8Slice, TOOL_RESULT_LIMIT } = await import('../lib/llm/tool-calls.mjs')
const { get, closeDb } = await import('../lib/db.mjs')

let checks = 0
let failed = 0
const ok = (name, cond, detail = '') => {
  checks += 1
  if (cond) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

const call = (id, name, args) => ({ id, type: 'function', function: { name, arguments: args } })
const run = async (calls) => {
  const messages = []
  await runToolCalls(calls, { messages, role: 'editor', workspaceRoot: ROOT })
  return messages
}
const parse = (message) => {
  try { return JSON.parse(message.content) } catch { return null }
}

// --- 1. Kaputtes Argument-JSON --------------------------------------------
const brokenRaw = `{"path":"${'x'.repeat(500)}`
const brokenMessages = await run([
  call('call-broken', 'list_dir', brokenRaw),
  call('call-broken-2', 'read_file', '{'),
])
const broken = parse(brokenMessages[0])
ok('tool_calls.broken_args_are_named_not_swallowed',
  broken !== null && broken.error === 'tool_arguments_not_json',
  broken === null ? 'content ist kein JSON' : `error=${broken.error ?? '-'}`)
ok('tool_calls.broken_args_not_executed',
  broken !== null && !('eintraege' in broken) && !('entries' in broken) && !('fehler' in broken),
  broken === null ? '-' : Object.keys(broken).join(','))
ok('tool_calls.broken_args_raw_is_capped',
  broken !== null && typeof broken.raw === 'string' && broken.raw.length <= 200 && broken.rawTruncated === true,
  broken === null ? '-' : `raw=${broken?.raw?.length ?? '-'} truncated=${broken?.rawTruncated}`)
ok('tool_calls.tool_call_id_preserved',
  brokenMessages.length === 2 &&
  brokenMessages[0].tool_call_id === 'call-broken' &&
  brokenMessages[1].tool_call_id === 'call-broken-2' &&
  brokenMessages.every((m) => m.role === 'tool'),
  brokenMessages.map((m) => m.tool_call_id).join(','))
ok('tool_calls.every_tool_message_is_json',
  brokenMessages.every((m) => parse(m) !== null),
  brokenMessages.map((m) => (parse(m) ? 'json' : 'MUELL')).join(','))
const deniedTraces = get(
  "SELECT count(*) AS n FROM events WHERE type = 'tool.call' AND data LIKE '%tool_arguments_not_json%'",
)?.n ?? 0
ok('tool_calls.broken_args_are_traced', Number(deniedTraces) === 2, `events=${deniedTraces}`)

// --- 2. Gueltige Argumente laufen weiter ----------------------------------
const validMessages = await run([call('call-valid', 'list_dir', JSON.stringify({ path: 'factory/lib' }))])
const valid = parse(validMessages[0])
ok('tool_calls.valid_args_still_execute',
  valid !== null && !('error' in valid) && valid.truncated !== true && Array.isArray(valid.eintraege ?? valid.entries ?? valid.items),
  valid === null ? 'kein JSON' : Object.keys(valid).join(','))
const smallMessages = await run([call('call-small', 'read_file', JSON.stringify({ path: path.relative(ROOT, SMALL).split(path.sep).join('/') }))])
const small = parse(smallMessages[0])
// Vertragstreue: ein kleines Ergebnis kommt unveraendert an. `truncated:false`
// ist additiv (die read_file-Kappung traegt das Flag) und kein Kappungsfall.
ok('tool_calls.small_result_unchanged',
  small !== null && small.text === 'zeile eins\nzeile zwei' && small.lines === 2 && small.truncated !== true,
  small === null ? 'kein JSON' : `lines=${small.lines} keys=${Object.keys(small).join(',')}`)

// --- 3. Ergebnis ueber 30 kB ----------------------------------------------
const bigMessages = await run([call('call-big', 'list_dir', JSON.stringify({ path: path.relative(ROOT, BIGDIR).split(path.sep).join('/') }))])
const big = parse(bigMessages[0])
ok('tool_calls.big_result_stays_valid_json',
  big !== null && !('entries' in big),
  big === null ? 'content ist abgeschnittenes JSON (slice)' : Object.keys(big).join(','))
ok('tool_calls.big_result_is_flagged',
  big !== null && big.truncated === true && Number(big.bytes) > 30000 && typeof big.preview === 'string' && big.preview.length > 0,
  big === null ? '-' : `bytes=${big?.bytes} preview=${big?.preview?.length}`)
ok('tool_calls.big_result_fits_the_limit',
  bigMessages[0].content.length <= 30000,
  `content=${bigMessages[0].content.length}`)

// --- 4. Grenze in Bytes, nicht in UTF-16-Zeichen ---------------------------
// Evil-Twin-Befund: `serialized.length` zaehlte Zeichen. 16000 x 'ä' sind
// 16002 Zeichen, aber 32002 Bytes — und gingen ungekappt an das Modell.
const umlautBig = toolResultContent({ s: 'ä'.repeat(16000) })
const umlautBigParsed = JSON.parse(umlautBig)
ok('tool_calls.byte_limit_truncates_multibyte',
  umlautBigParsed.truncated === true &&
  Number(umlautBigParsed.bytes) >= 32000 &&
  typeof umlautBigParsed.preview === 'string' &&
  umlautBigParsed.preview.length > 0,
  `bytes=${umlautBigParsed.bytes} chars=${umlautBigParsed.preview?.length ?? '-'} truncated=${umlautBigParsed.truncated}`)
ok('tool_calls.byte_limit_message_stays_under_limit',
  Buffer.byteLength(umlautBig, 'utf8') <= TOOL_RESULT_LIMIT,
  `contentBytes=${Buffer.byteLength(umlautBig, 'utf8')} limit=${TOOL_RESULT_LIMIT}`)

const umlautSmall = toolResultContent({ s: 'ä'.repeat(10001) })
ok('tool_calls.byte_limit_keeps_small_multibyte_untruncated',
  umlautSmall === JSON.stringify({ s: 'ä'.repeat(10001) }),
  `bytes=${Buffer.byteLength(umlautSmall, 'utf8')}`)

// Exakte Grenze: {"s":"…"} hat 8 Zeichen Geruest, also 29992 'x' = 30000 Bytes.
const exact = JSON.stringify({ s: 'x'.repeat(29992) })
ok('tool_calls.byte_limit_exact_boundary_is_inclusive',
  Buffer.byteLength(exact, 'utf8') === TOOL_RESULT_LIMIT && toolResultContent({ s: 'x'.repeat(29992) }) === exact,
  `bytes=${Buffer.byteLength(exact, 'utf8')}`)
const overParsed = JSON.parse(toolResultContent({ s: 'x'.repeat(29993) }))
ok('tool_calls.byte_limit_one_over_is_truncated',
  overParsed.truncated === true && Number(overParsed.bytes) === TOOL_RESULT_LIMIT + 1,
  `bytes=${overParsed.bytes}`)

ok('tool_calls.non_string_results_still_serialized',
  toolResultContent(42) === '42' && toolResultContent([1, 2]) === '[1,2]' && toolResultContent(null) === 'null',
  `${toolResultContent(42)}|${toolResultContent([1, 2])}|${toolResultContent(null)}`)

// Der Byte-Schnitt darf kein Surrogatpaar zerteilen (sonst Ersatzzeichen im
// JSON, das das Modell als Textfehler liest).
const sliced = utf8Slice('😀'.repeat(10), 11)
ok('tool_calls.preview_cut_keeps_utf8_valid',
  sliced === '😀😀' && !sliced.includes('\ufffd'),
  `len=${sliced.length} bytes=${Buffer.byteLength(sliced, 'utf8')}`)

// --- 3. Capability-Resolver: Auswahl, Phase, serverseitige Sperre ----------
const { resolveCapabilities, toolDefsFor } = await import('../lib/tools/defs.mjs')
const { execTool } = await import('../lib/tools.mjs')

const names = (role, options) => toolDefsFor(role, options).map((def) => def.function.name)
const editorDefs = names('editor')
const testerDefs = names('test-agent')
const managerDefs = names('team-lead')
ok('capabilities.editor_has_write_not_test',
  editorDefs.includes('write_file') && editorDefs.includes('shell') && !editorDefs.includes('run_test') && editorDefs.includes('read_file'),
  editorDefs.join(','))
ok('capabilities.roles_differ',
  testerDefs.includes('run_test') && !testerDefs.includes('write_file') &&
  managerDefs.includes('dispatch_jobs') && !managerDefs.includes('write_file'),
  `tester=${testerDefs.length} manager=${managerDefs.length}`)

const planCaps = resolveCapabilities({ role: 'editor', contract: { status: 'planned', version: 7 } })
const workCaps = resolveCapabilities({ role: 'editor', contract: { status: 'in_progress', version: 7 } })
const reviewCaps = resolveCapabilities({ role: 'editor', contract: { status: 'complete', version: 7 } })
ok('capabilities.phase_grants_and_revokes',
  planCaps.phase === 'plan' && !planCaps.tools.includes('write_file') && !planCaps.tools.includes('shell') &&
  workCaps.phase === 'work' && workCaps.tools.includes('write_file') && workCaps.tools.includes('shell') &&
  reviewCaps.phase === 'review' && !reviewCaps.tools.includes('write_file') && !reviewCaps.tools.includes('shell'),
  `${planCaps.phase}/${workCaps.phase}/${reviewCaps.phase}`)
ok('capabilities.contract_version_passes_through',
  planCaps.contractVersion === 7 && reviewCaps.contractVersion === 7,
  `plan=${planCaps.contractVersion} review=${reviewCaps.contractVersion}`)
const again = resolveCapabilities({ role: 'editor', contract: { status: 'in_progress', version: 7 } })
ok('capabilities.deterministic',
  JSON.stringify(again.tools) === JSON.stringify(workCaps.tools) &&
  JSON.stringify(again.capabilities) === JSON.stringify(workCaps.capabilities),
  again.tools.join(','))

// Ohne Job keine Phase: Rolle allein entscheidet, wie bisher.
let denied = null
try {
  await execTool('list_dir', {}, { role: 'editor', jobId: 'job-cap-review', workspaceRoot: ROOT })
} catch (error) { denied = error }
ok('capabilities.missing_job_defaults_to_work',
  denied !== null && denied.code !== 'capability_denied',
  denied ? denied.code || '-' : 'kein Fehler')

// Mit Job-Contract: `planned` ist Plan, Testen faellt aus der Menge.
const { run: runSql } = await import('../lib/db.mjs')
runSql("INSERT OR REPLACE INTO jobs(id, role, task, state, created_at, contract) VALUES ('job-cap-review', 'test-agent', 'Capability-Phase', 'running', ?, ?)",
  new Date().toISOString(), JSON.stringify({ status: 'planned', version: 4 }))
let phaseDenied = null
try {
  await execTool('run_test', { suite: 'node-check', path: 'factory/test/tool-calls.mjs' }, { role: 'test-agent', jobId: 'job-cap-review', workspaceRoot: ROOT })
} catch (error) { phaseDenied = error }
ok('capabilities.server_denies_by_phase',
  phaseDenied?.code === 'capability_denied' && /Phase plan/.test(phaseDenied.message),
  phaseDenied ? `${phaseDenied.code}: ${phaseDenied.message.slice(0, 60)}` : 'kein Fehler')

// Phasenwechsel am selben Job: in_progress gibt das Werkzeug wieder frei.
runSql("UPDATE jobs SET contract = ? WHERE id = 'job-cap-review'", JSON.stringify({ status: 'in_progress', version: 4 }))
let phaseAllowed = null
try {
  phaseAllowed = await execTool('run_test', { suite: 'node-check', path: 'factory/test/tool-calls.mjs' }, { role: 'test-agent', jobId: 'job-cap-review', workspaceRoot: ROOT })
} catch (error) { phaseAllowed = error }
ok('capabilities.phase_change_regrants_tool',
  phaseAllowed !== null && phaseAllowed.code !== 'capability_denied',
  phaseAllowed?.code || JSON.stringify(phaseAllowed)?.slice(0, 60))

const deniedEvents = Number(get(
  "SELECT count(*) AS n FROM events WHERE type = 'capability.denied' AND data LIKE '%job-cap-review%'",
)?.n ?? 0)
ok('capabilities.denial_is_a_runtime_event', deniedEvents >= 1, `events=${deniedEvents}`)

let allowedReached = null
try {
  await execTool('write_file', {}, { role: 'editor', workspaceRoot: ROOT, factoryWorktree: ROOT })
} catch (error) { allowedReached = error }
ok('capabilities.inside_set_reaches_handler',
  allowedReached !== null && allowedReached.code !== 'capability_denied',
  allowedReached ? allowedReached.code || allowedReached.message.slice(0, 40) : 'kein Fehler')



// --- 4. Stufen-Messung: Werkzeug-Stufe als echtes Runtime-Event ------------
const stageMessages = []
await runToolCalls([call('call-stage', 'list_dir', JSON.stringify({ path: 'factory/lib' }))], {
  messages: stageMessages, role: 'editor', jobId: 'job-stage-test', sessionId: 'session-stage-test', workspaceRoot: ROOT,
})
const stageRows = []
for (let i = 1; i <= 20; i += 1) {
  const row = get("SELECT data FROM events WHERE type = 'stage.timing' ORDER BY seq DESC LIMIT 1 OFFSET ?", i - 1)
  if (!row) break
  // Testaufbau: Fehler absichtlich ignoriert
  try { stageRows.push(JSON.parse(row.data)) } catch {}
}
const stageData = stageRows.find((row) => row.jobId === 'job-stage-test') || null
ok('stages.tool_stage_emitted',
  stageData?.stage === 'tool' && typeof stageData.ms === 'number' && stageData.ms >= 0 && stageData.tool === 'list_dir' && stageData.ok === true,
  stageData ? `${stageData.stage} ${stageData.ms}ms ${stageData.tool}` : 'kein Event')
ok('stages.correlated_to_job_and_session',
  stageData?.jobId === 'job-stage-test' && stageData?.sessionId === 'session-stage-test',
  `${stageData?.jobId}/${stageData?.sessionId}`)

// Die Stufe muss nicht nur in SQLite stehen, sondern im selben Live-Bus wie
// `trace` landen. Sonst sieht die UI sie erst als Replay und animiert nie.
const { emitStage } = await import('../lib/events/emit.mjs')
const { bus } = await import('../lib/events/bus.mjs')
const liveEvents = []
const onLive = (event) => liveEvents.push(event)
bus.on('event', onLive)
const liveStage = emitStage('validation', 1.5, { jobId: 'job-bus-test', sessionId: 'session-bus-test', role: 'editor' })
await new Promise((resolve) => setImmediate(resolve))
bus.off('event', onLive)
ok('stages.persisted_stage_is_live_bus_event',
  liveStage.stage === 'validation' &&
  liveEvents.length === 1 &&
  liveEvents[0].type === 'stage.timing' &&
  liveEvents[0].jobId === 'job-bus-test' &&
  liveEvents[0].sessionId === 'session-bus-test' &&
  liveEvents[0].ms === 1.5,
  `events=${liveEvents.length} type=${liveEvents[0]?.type}`)

// --- 5. Parallele Reads, Write-Barriere und Call-Reihenfolge ----------------
// Der Executor ist injizierbar, damit der Test Nebenlaeufigkeit messen kann,
// ohne echte Dateisystem-Latenz zu raten. Produktionspfad bleibt execTool.
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const parallelOrder = []
let activeReads = 0
let maxActiveReads = 0
const fakeExecute = async (name, args) => {
  if (name === 'read_file') {
    activeReads += 1
    maxActiveReads = Math.max(maxActiveReads, activeReads)
    parallelOrder.push(`read:start:${args.path}`)
    await sleep(args.path === 'a' ? 50 : args.path === 'b' ? 40 : 30)
    parallelOrder.push(`read:end:${args.path}`)
    activeReads -= 1
    if (args.path === 'boom') throw new Error('kaputt')
    return { text: args.path }
  }
  if (name === 'write_file') {
    if (activeReads !== 0) throw new Error(`write_started_with_${activeReads}_active_reads`)
    parallelOrder.push('write:start')
    await sleep(35)
    parallelOrder.push('write:end')
    return { ok: true }
  }
  throw new Error(`unerwartetes Werkzeug: ${name}`)
}

const parallelMessages = []
await runToolCalls([
  call('parallel-a', 'read_file', JSON.stringify({ path: 'a' })),
  call('parallel-b', 'read_file', JSON.stringify({ path: 'b' })),
  call('parallel-boom', 'read_file', JSON.stringify({ path: 'boom' })),
  call('parallel-write', 'write_file', JSON.stringify({ path: 'x', content: 'y' })),
  call('parallel-c', 'read_file', JSON.stringify({ path: 'c' })),
  call('parallel-d', 'read_file', JSON.stringify({ path: 'd' })),
], { messages: parallelMessages, role: 'editor', jobId: 'job-parallel', workspaceRoot: ROOT, executeTool: fakeExecute })

ok('tool_calls.reads_overlap', maxActiveReads >= 2, `maxActiveReads=${maxActiveReads}`)
ok('tool_calls.read_order_preserved',
  parallelMessages.map((message) => message.tool_call_id).join(',') ===
    'parallel-a,parallel-b,parallel-boom,parallel-write,parallel-c,parallel-d',
  parallelMessages.map((message) => message.tool_call_id).join(','))
const parallelPayloads = parallelMessages.map((message) => parse(message))
ok('tool_calls.read_error_keeps_others',
  parallelPayloads[0]?.text === 'a' && parallelPayloads[1]?.text === 'b' &&
  parallelPayloads[2]?.fehler === 'kaputt' &&
  parallelPayloads[4]?.text === 'c' && parallelPayloads[5]?.text === 'd' &&
  parallelPayloads[3]?.ok === true,
  JSON.stringify(parallelPayloads))
const writeStart = parallelOrder.indexOf('write:start')
const writeEnd = parallelOrder.indexOf('write:end')
const firstBatchEnds = parallelOrder
  .map((entry, index) => (entry.startsWith('read:end:') && ['a', 'b', 'boom'].includes(entry.split(':').pop()) ? index : -1))
  .filter((index) => index >= 0)
const secondBatchStarts = parallelOrder
  .map((entry, index) => (entry.startsWith('read:start:') && ['c', 'd'].includes(entry.split(':').pop()) ? index : -1))
  .filter((index) => index >= 0)
ok('tool_calls.write_is_a_barrier',
  writeStart > Math.max(...firstBatchEnds) && writeEnd < Math.min(...secondBatchStarts) && activeReads === 0,
  parallelOrder.join(' -> '))

// --- 6. Phase aus der tatsaechlichen Mission-Stage, nicht aus dem Contract --
const { phaseForJob, phaseForStage } = await import('../lib/tools/job-phase.mjs')
const { createSession } = await import('../lib/session-repo.mjs')
const phaseSession = createSession({ name: 'Phase-Test', project: 'factory' })
const phaseAt = new Date().toISOString()
runSql("INSERT INTO missions(id, session_id, goal, state, stage, created_at, updated_at) VALUES ('mission-phase-test', ?, 'x', 'running', 'implement', ?, ?)", phaseSession.id, phaseAt, phaseAt)
runSql("INSERT INTO jobs(id, role, task, state, created_at, mission_id, contract) VALUES ('job-mission-work', 'test-agent', 'x', 'running', ?, 'mission-phase-test', ?)", phaseAt, JSON.stringify({ status: 'complete', version: 1 }))
ok('phases.mission_stage_beats_contract',
  phaseForJob('job-mission-work') === 'work' &&
  resolveCapabilities({ role: 'editor', phase: phaseForJob('job-mission-work'), contract: { status: 'complete' } }).phase === 'work',
  `phase=${phaseForJob('job-mission-work')}`)
runSql("UPDATE missions SET stage = 'plan' WHERE id = 'mission-phase-test'")
ok('phases.plan_stage_wins',
  phaseForJob('job-mission-work') === 'plan' &&
  phaseForStage('adversarial-review') === 'review' && phaseForStage('harden') === 'work' && phaseForStage('push') === 'review',
  `phase=${phaseForJob('job-mission-work')}`)
let missionDenied = null
try {
  await execTool('run_test', { suite: 'node-check', path: 'factory/test/tool-calls.mjs' }, { role: 'test-agent', jobId: 'job-mission-work', workspaceRoot: ROOT })
} catch (error) { missionDenied = error }
ok('phases.server_denies_test_in_plan_stage',
  missionDenied?.code === 'capability_denied' && missionDenied.phase === 'plan',
  missionDenied ? `${missionDenied.code}: ${missionDenied.phase}` : 'kein Fehler')
runSql("UPDATE missions SET stage = 'implement' WHERE id = 'mission-phase-test'")
let missionAllowed = null
try {
  await execTool('run_test', { suite: 'node-check', path: 'factory/test/tool-calls.mjs' }, { role: 'test-agent', jobId: 'job-mission-work', workspaceRoot: ROOT })
} catch (error) { missionAllowed = error }
ok('phases.server_allows_test_in_work_stage',
  missionAllowed !== null && missionAllowed.code !== 'capability_denied',
  missionAllowed?.code || 'kein Fehler')

// --- 4. Verwaister Tool-Call: HTTP 400 ist kein Job-Tod --------------------
// Provider: "No function call found for function call output with call_id ..."
// Das ist ein Protokollfehler der Historie (Tool-Ergebnis ohne Aufruf), keine
// Ablehnung des Auftrags. Genau eine Bereinigung, dann ein neuer Versuch.
const { isOrphanToolCallError, repairOrphanToolMessages } = await import('../lib/llm/tool-repair.mjs')
const { handleHttpError } = await import('../lib/llm/http-error.mjs')
const { classifyStatus } = await import('../lib/llm/status.mjs')
const { exitForError } = await import('../lib/job-exit.mjs')
const ORPHAN_BODY = "No function call found for function call output with call_id 'call_ghost'"
ok('repair.error_detected', isOrphanToolCallError(400, ORPHAN_BODY) === true, '400 mit verwaistem call_id')
ok('repair.other_400_not_repair',
  isOrphanToolCallError(400, 'model not supported') === false && isOrphanToolCallError(401, ORPHAN_BODY) === false,
  'nur der Protokollfehler zaehlt')
const orphanList = [
  { role: 'user', content: 'Auftrag' },
  { role: 'assistant', content: '', tool_calls: [{ id: 'call_ok', type: 'function', function: { name: 'read_file', arguments: '{}' } }] },
  { role: 'tool', tool_call_id: 'call_ok', content: '{}' },
  { role: 'tool', tool_call_id: 'call_ghost', content: '{}' },
]
const repairedList = repairOrphanToolMessages(orphanList)
ok('repair.orphan_removed',
  repairedList.changed === true && repairedList.removed.join(',') === 'call_ghost' && orphanList.length === 3 &&
    orphanList.filter((m) => m.role === 'tool').length === 1,
  `${repairedList.removed.join(',')} | ${orphanList.map((m) => m.role).join(',')}`)
ok('repair.valid_tool_kept', orphanList.some((m) => m.tool_call_id === 'call_ok'), 'gueltiges Ergebnis bleibt')

// Der echte Weg: Stub antwortet 400, solange die Historie ein verwaistes
// Ergebnis enthaelt; nach der Bereinigung liefert derselbe Request 200.
const http = await import('node:http')
process.env.AGNES_API_KEY = process.env.AGNES_API_KEY || 'agnes-tool-repair-fixture-1234'
let stubRequests = 0
const stubServer = http.createServer((req, res) => {
  let body = ''
  req.on('data', (chunk) => { body += chunk })
  req.on('end', () => {
    stubRequests += 1
    let payload = {}
    // Testaufbau: Fehler absichtlich ignoriert — ein leerer Body genuegt.
    try { payload = JSON.parse(body || '{}') } catch {}
    const seen = new Set()
    let orphan = null
    for (const message of payload.messages || []) {
      if (message.role === 'assistant') for (const call of message.tool_calls || []) seen.add(call.id)
      if (message.role === 'tool' && !seen.has(message.tool_call_id)) orphan = message.tool_call_id
    }
    if (orphan) {
      res.writeHead(400, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: { message: ORPHAN_BODY.replace('call_ghost', orphan) } }))
      return
    }
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ id: 'stub', object: 'chat.completion', choices: [{ index: 0, message: { role: 'assistant', content: 'CONTRACT geliefert.' } }], usage: { prompt_tokens: 5, completion_tokens: 5 } }))
  })
})
await new Promise((resolve) => stubServer.listen(0, '127.0.0.1', resolve))
const stubUrl = `http://127.0.0.1:${stubServer.address().port}/v1/chat/completions`
const liveMessages = [
  { role: 'system', content: 'Du bist team-lead.' },
  { role: 'user', content: 'Pruefe den Baum.' },
  { role: 'assistant', content: '', tool_calls: [{ id: 'call_ok', type: 'function', function: { name: 'read_file', arguments: '{}' } }] },
  { role: 'tool', tool_call_id: 'call_ok', content: '{}' },
  { role: 'tool', tool_call_id: 'call_ghost', content: '{}' },
]
const sendRequest = async () => {
  const response = await fetch(stubUrl, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'agnes-2.5-flash', messages: liveMessages }),
  })
  return { status: response.status, body: await response.text() }
}
const firstAttempt = await sendRequest()
let repaired = null
let thrown = null
try {
  repaired = await handleHttpError({
    route: { providerId: 'agnes', model: { id: 'agnes-2.5-flash' } },
    status: firstAttempt.status,
    rawBody: firstAttempt.body,
    rule: classifyStatus(firstAttempt.status),
    started: Date.now(),
    limitRpm: 60,
    jobId: 'job-tool-repair',
    role: 'team-lead',
    routes: [{ providerId: 'agnes', model: { id: 'agnes-2.5-flash' } }],
    state: { routeIndex: 0, fallbacks: 0 },
    advance: async () => false,
    failedAttempt: () => {},
    noteTransportFailure: async () => {},
    sleep: async () => {},
    keyIndex: 0,
    messages: liveMessages,
  })
} catch (error) {
  thrown = error
}
ok('repair.400_does_not_throw_bad_request',
  thrown === null && repaired === 'repaired',
  thrown ? `${thrown.code}/${exitForError(thrown)}` : String(repaired))
const retryAttempt = await sendRequest()
ok('repair.retry_succeeds',
  retryAttempt.status === 200 && stubRequests === 2,
  `requests=${stubRequests} status=${retryAttempt.status}`)
const repairTrace = get("SELECT data FROM events WHERE type = 'llm.tool_call_repair' ORDER BY rowid DESC LIMIT 1")
ok('repair.traced',
  /call_ghost/.test(String(repairTrace?.data || '')) && /"entfernt":1/.test(String(repairTrace?.data || '')),
  String(repairTrace?.data || 'kein Trace').slice(0, 120))
stubServer.close()

console.log(`${failed ? 'FAIL' : 'PASS'}  toolCalls (${checks} Pruefungen, ${failed} Fehler)`)
closeDb()
await rm(TMP, { recursive: true, force: true })
await rm(WORK, { recursive: true, force: true })
process.exitCode = failed ? 1 : 0
