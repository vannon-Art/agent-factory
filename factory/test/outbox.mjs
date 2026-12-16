// Outbox: die `events`-Tabelle als zustellbare Queue.
//
// Der Test faehrt eine echte temporaere SQLite-Datei. Geprueft wird genau
// das, was ein Log nicht kann: Zustellung genau einmal, Wiederaufnahme nach
// einem Absturz zwischen Claim und Erfolg, Dedupe, und ein Cursor, der keine
// Board-Pings verschluckt.
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = mkdtempSync(path.join(tmpdir(), 'factory-outbox-'))
process.env.FACTORY_DATA_DIR = dir
process.env.FACTORY_DB = path.join(dir, 'test.db')

const { run, get, all, closeDb } = await import('../lib/db.mjs')
const { dispatchPending, registerHandler, resetHandlers } = await import('../lib/events/dispatcher.mjs')
const { drainBoardWakes, pendingBoardWakes, recentManagerActivity } = await import('../lib/orchestrator/manager.mjs')
const { pruneEvents, trace } = await import('../lib/trace.mjs')
const { dedupeKeyFor, correlationFor } = await import('../lib/events/emit.mjs')
const { boardPostIn, commentOnThread } = await import('../lib/board-repo.mjs')

const results = []
const check = (name, faults, detail = '') => results.push({ name, ok: faults.length === 0, faults, detail })

let seq = 0
function emit(type, data = {}, extra = {}) {
  const info = run(
    `INSERT INTO events(at, type, data, status, attempts, next_at, dedupe_key)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    new Date().toISOString(),
    type,
    JSON.stringify(data),
    extra.status || 'new',
    extra.attempts || 0,
    extra.next_at ?? null,
    extra.dedupe || null,
  )
  return Number(info.lastInsertRowid)
}
const statusOf = (id) => get('SELECT status, attempts, handler, next_at FROM events WHERE seq = ?', id)

resetHandlers()

// 1) Zustellung genau einmal
{
  let calls = 0
  registerHandler('test.once', async () => { calls += 1 })
  const id = emit('test.once', { x: 1 })
  const first = await dispatchPending({ limit: 50 })
  const second = await dispatchPending({ limit: 50 })
  check('outbox.delivers_once', [
    ...(calls === 1 ? [] : [`handler ${calls}x`]),
    ...(statusOf(id).status === 'done' ? [] : [`status=${statusOf(id).status}`]),
    ...(statusOf(id).handler === 'test.once' ? [] : [`handler=${statusOf(id).handler}`]),
    ...(second.done === 0 ? [] : ['zweiter Lauf hat erneut zugestellt']),
  ], `claimed=${first.claimed}`)
}

// 2) Typ ohne Handler wird ignored, nicht ewig new
{
  const id = emit('test.unhandled', {})
  await dispatchPending({ limit: 50 })
  check('outbox.unhandled_ignored', statusOf(id).status === 'ignored' ? [] : [`status=${statusOf(id).status}`])
}

// 3) Retry mit Backoff und spaetere Zustellung
{
  let calls = 0
  registerHandler('test.flaky', async () => {
    calls += 1
    if (calls === 1) throw new Error('erster Versuch kaputt')
  })
  const id = emit('test.flaky', {})
  const first = await dispatchPending({ limit: 50 })
  const afterFail = statusOf(id)
  // next_at ist Zukunft; fuer den zweiten Versuch auf jetzt ziehen.
  run('UPDATE events SET next_at = 0 WHERE seq = ?', id)
  const second = await dispatchPending({ limit: 50 })
  check('outbox.retry_then_done', [
    ...(first.retry === 1 ? [] : [`retry=${first.retry}`]),
    ...(afterFail.status === 'retry' ? [] : [`status=${afterFail.status}`]),
    ...(Number(afterFail.next_at) > Date.now() ? [] : ['kein Backoff gesetzt']),
    ...(statusOf(id).status === 'done' ? [] : [`endstatus=${statusOf(id).status}`]),
    ...(calls === 2 ? [] : [`calls=${calls}`]),
  ])
}

// 4) Nach MAX_ATTEMPTS endet die Zustellung als failed, mit Trace
{
  registerHandler('test.poison', async () => { throw new Error('dauerhaft kaputt') })
  const id = emit('test.poison', {})
  for (let i = 0; i < 5; i += 1) {
    run('UPDATE events SET next_at = 0 WHERE seq = ?', id)
    await dispatchPending({ limit: 50 })
  }
  const after = statusOf(id)
  const failedTrace = get(`SELECT seq FROM events WHERE type = 'event.failed' AND json_extract(data, '$.seq') = ?`, id)
  check('outbox.poison_failed', [
    ...(after.status === 'failed' ? [] : [`status=${after.status}`]),
    ...(Number(after.attempts) === 5 ? [] : [`attempts=${after.attempts}`]),
    ...(failedTrace ? [] : ['kein event.failed-Trace']),
  ])
}

// 5) Abgestuerzter Prozess: abgelaufene Lease wird wieder aufgenommen
{
  let calls = 0
  registerHandler('test.lease', async () => { calls += 1 })
  const id = emit('test.lease', {}, { status: 'processing', attempts: 1, next_at: Date.now() - 1000 })
  await dispatchPending({ limit: 50 })
  check('outbox.lease_recovered', [
    ...(statusOf(id).status === 'done' ? [] : [`status=${statusOf(id).status}`]),
    ...(Number(statusOf(id).attempts) === 2 ? [] : [`attempts=${statusOf(id).attempts}`]),
    ...(calls === 1 ? [] : [`calls=${calls}`]),
  ])
}

// 6) Doppelzustellung mit gleicher dedupe_key: eine Wirkung
{
  let calls = 0
  registerHandler('test.dedupe', async () => { calls += 1 })
  const firstId = emit('test.dedupe', {}, { dedupe: 'same-work' })
  const secondId = emit('test.dedupe', {}, { dedupe: 'same-work' })
  await dispatchPending({ limit: 50 })
  check('outbox.dedupe_one_effect', [
    ...(calls === 1 ? [] : [`handler ${calls}x`]),
    ...(statusOf(firstId).status === 'done' ? [] : [`erste=${statusOf(firstId).status}`]),
    ...(statusOf(secondId).status === 'ignored' ? [] : [`zweite=${statusOf(secondId).status}`]),
  ])
}

// 7) Board-Drain: 81 Pings, keiner verloren
{
  for (let i = 0; i < 81; i += 1) {
    emit('board.comment', { threadId: 't-heartbeat', author: 'nutzer', mentions: ['orchestrator'] })
  }
  const deliveredSeqs = []
  const deliver = async (item) => { deliveredSeqs.push(item.seq); return true }
  const first = await drainBoardWakes(recentManagerActivity(), deliver)
  const second = await drainBoardWakes(recentManagerActivity(), deliver)
  check('outbox.board_81_no_loss', [
    ...(first.delivered === 80 ? [] : [`erster Tick=${first.delivered}`]),
    ...(second.delivered === 1 ? [] : [`zweiter Tick=${second.delivered}`]),
    ...(deliveredSeqs.length === 81 ? [] : [`gesamt=${deliveredSeqs.length}`]),
    ...(new Set(deliveredSeqs).size === 81 ? [] : ['Duplikat zugestellt']),
    ...(pendingBoardWakes().length === 0 ? [] : [`pending=${pendingBoardWakes().length}`]),
  ], `cursor=${second.cursor}`)
}

// 8) Nicht zustellbarer Ping bleibt als Pending erhalten — nicht verloren
{
  emit('board.comment', { threadId: 't-pending', author: 'nutzer', mentions: ['orchestrator'] })
  const delivered = []
  const failing = async () => false
  const first = await drainBoardWakes(recentManagerActivity(), failing)
  const parked = pendingBoardWakes().length
  const second = await drainBoardWakes(recentManagerActivity(), async (item) => { delivered.push(item.seq); return true })
  check('outbox.pending_retained', [
    ...(first.delivered === 0 ? [] : ['failing deliver hat gezaehlt']),
    ...(parked >= 1 ? [] : ['nichts geparkt']),
    ...(second.delivered >= 1 && delivered.length === second.delivered ? [] : [`nachgeholt=${second.delivered}`]),
    ...(pendingBoardWakes().length === 0 ? [] : ['Pending nicht geleert']),
  ], `parked=${parked}`)
}

// 9) Retention loescht keine offene Zustellung
{
  const openId = emit('test.open', {})
  const doneId = emit('test.done', {}, { status: 'done' })
  const ignoredId = emit('test.ignored', {}, { status: 'ignored' })
  const retryId = emit('test.retryrow', {}, { status: 'retry', next_at: Date.now() + 60_000 })
  pruneEvents(ignoredId)
  const alive = (id) => Boolean(get('SELECT seq FROM events WHERE seq = ?', id))
  check('outbox.retention_keeps_open', [
    ...(alive(openId) ? [] : ['new geloescht']),
    ...(alive(retryId) ? [] : ['retry geloescht']),
    ...(!alive(doneId) ? [] : ['done nicht geloescht']),
    ...(!alive(ignoredId) ? [] : ['ignored nicht geloescht']),
  ])
}

// 10) Dispatcher-Trace nennt den Lauf, ohne den Handler zu wiederholen
{
  const seqBefore = Number(get('SELECT MAX(seq) AS n FROM events')?.n || 0)
  registerHandler('test.traced', async () => {})
  emit('test.traced', {})
  await dispatchPending({ limit: 50 })
  const dispatchTrace = get(`SELECT seq FROM events WHERE type = 'event.dispatch' AND seq > ?`, seqBefore)
  check('outbox.dispatch_traced', dispatchTrace ? [] : ['kein event.dispatch'])
}

// 11) Schluessel ist fachliche Identitaet, nicht Zeitstempel
{
  const a = dedupeKeyFor('board.comment', { threadId: 't1', author: 'a', body: 'gleich' })
  const b = dedupeKeyFor('board.comment', { threadId: 't1', author: 'a', body: 'gleich' })
  const c = dedupeKeyFor('board.comment', { threadId: 't1', author: 'a', body: 'anders' })
  const d = dedupeKeyFor('board.comment', { threadId: 't2', author: 'a', body: 'gleich' })
  check('emitter.key_is_identity', [
    ...(a === b ? [] : [`Replay anderer Schluessel: ${a} / ${b}`]),
    ...(a !== c ? [] : ['zwei Kommentare kollabieren']),
    ...(a !== d ? [] : ['zwei Threads kollabieren']),
  ])
}

// 12) Fehlende Identitaet ist ein Fehler, kein stiller Systemschluessel
{
  let error = null
  try { dedupeKeyFor('x.ohne.entitaet', {}) } catch (caught) { error = caught }
  check('emitter.identity_required', [
    ...(error ? [] : ['ohne Identitaet wurde ein Schluessel gebaut']),
    ...(error?.code === 'event_identity_missing' ? [] : [`code=${error?.code}`]),
  ])
}

// 13) Kette Mission -> Job -> Event
{
  check('emitter.correlation_chain', [
    // Beides gehoert in die Kette: nur `mission:` verliert den Job.
    ...(correlationFor({ missionId: 'm1', jobId: 'j1' }) === 'mission:m1/job:j1' ? [] : ['Kette nicht komponiert']),
    ...(correlationFor({ jobId: 'j1' }) === 'job:j1' ? [] : ['Job-Kette fehlt']),
    ...(correlationFor({}) === 'system' ? [] : ['System-Fallback fehlt']),
  ])
}

// 14) Echte Producer schreiben beide Spalten; ein Rohschreiber faellt auf
{
  // Nur Zeilen ab hier: die Board-Ping-Fixtures weiter oben sind absichtlich roh.
  const seqBefore = Number(get('SELECT MAX(seq) AS n FROM events')?.n || 0)
  const thread = await boardPostIn({ author: 'agent', role: 'editor', title: 'Emitter', body: 'Erster Beitrag' }, async () => {})
  await commentOnThread(thread.id, 'editor', 'Zweiter Beitrag')
  await commentOnThread(thread.id, 'editor', 'Dritter Beitrag')
  const rows = all(
    `SELECT dedupe_key, correlation_id FROM events WHERE type = 'board.comment' AND seq > ? ORDER BY seq`,
    seqBefore,
  )
  check('emitter.producer_fields', [
    ...(rows.length === 2 ? [] : [`Kommentar-Events=${rows.length}`]),
    ...(rows.every((row) => row.dedupe_key) ? [] : ['dedupe_key fehlt']),
    ...(rows.every((row) => row.correlation_id) ? [] : ['correlation_id fehlt']),
    ...(rows.every((row) => String(row.correlation_id).startsWith('thread:')) ? [] : ['correlation nicht thread:']),
    ...(new Set(rows.map((row) => row.dedupe_key)).size === 2 ? [] : ['Kommentare kollabieren']),
  ])

  const lib = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'lib')
  const offenders = readdirSync(lib, { recursive: true })
    .filter((file) => String(file).endsWith('.mjs'))
    .map((file) => String(file).split(path.sep).join('/'))
    .filter((file) => file !== 'events/emit.mjs')
    .filter((file) => readFileSync(path.join(lib, file), 'utf8').includes('INSERT INTO events'))
  check('emitter.single_writer', offenders.length === 0
    ? []
    : [`direkter INSERT in: ${offenders.join(', ')}`])
}

let failed = 0
for (const result of results) {
  if (result.ok) console.log(`PASS  ${result.name}${result.detail ? ` — ${result.detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${result.name}`)
    for (const fault of result.faults) console.log(`      ${fault}`)
  }
}
console.log(`\nOutbox: ${results.length - failed}/${results.length} PASS`)
closeDb()
// Testaufbau: Fehler absichtlich ignoriert
try { rmSync(dir, { recursive: true, force: true }) } catch {}
process.exit(failed === 0 ? 0 : 1)
