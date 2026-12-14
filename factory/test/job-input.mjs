// Job-Eingaben: Ein Auftrag mit leerem Task, 5-MB-Text, unbekannter Session
// oder einem Array als context darf nicht erst in der Queue landen und dort
// sterben. Geprueft wird die Ablehnung an der Tuer (400/404 mit `feld`) und
// dass abgelehnte Requests keine Job-Zeile hinterlassen.
import path from 'node:path'
import net from 'node:net'
import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { removeTree } from './lib/tmp-cleanup.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.job-input')
const DB = `${TMP}/factory.db`
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

async function freePort() {
  const probe = net.createServer()
  await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve))
  const port = probe.address().port
  await new Promise((resolve) => probe.close(resolve))
  return port
}

const json = async (url, options = {}) => {
  const response = await fetch(url, options)
  const body = await response.json().catch(() => ({}))
  return { status: response.status, body }
}

const postJob = (base, payload) => json(`${base}/api/jobs`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(payload),
})

const jobCount = async () => {
  const { DatabaseSync } = await import('node:sqlite')
  const db = new DatabaseSync(DB)
  db.exec('PRAGMA busy_timeout = 5000')
  const row = db.prepare('SELECT COUNT(*) AS n FROM jobs').get()
  db.close()
  return Number(row.n)
}

await removeTree(TMP)
await mkdir(TMP, { recursive: true })

const env = {
  ...process.env,
  FACTORY_PORT: '',
  FACTORY_DB: DB,
  FACTORY_DATA_DIR: TMP,
  FACTORY_PROVIDER: 'agnes',
  FACTORY_RPM_LIMIT: '100',
  FACTORY_WORKERS: '1',
  AGENT_KEYS: '',
  AGENT_KEYS_FILE: '',
  AGNES_API_KEY: '',
  AGNES_API_KEYS: '',
}
delete env.FACTORY_MODEL
delete env.FACTORY_BASE_URL
delete env.FACTORY_API_KEY
delete env.FACTORY_ROUTE_STRATEGY

const PORT = await freePort()
env.FACTORY_PORT = String(PORT)
const base = `http://127.0.0.1:${PORT}`

let log = ''
const daemon = spawn(process.execPath, [path.join(ROOT, 'factory', 'server.mjs')], {
  cwd: ROOT,
  env,
  stdio: ['ignore', 'pipe', 'pipe'],
})
daemon.stdout.on('data', (chunk) => (log += chunk))
daemon.stderr.on('data', (chunk) => (log += chunk))

const waitFor = async (url, ms = 20000) => {
  const until = Date.now() + ms
  while (Date.now() < until) {
    try {
      const response = await fetch(url)
      if (response.ok) return true
    // Testaufbau: Fehler absichtlich ignoriert
    } catch {}
    await sleep(100)
  }
  return false
}

try {
  const healthy = await waitFor(`${base}/api/health`)
  ok('input.daemon_health', healthy, `port ${PORT}`)
  if (!healthy) throw new Error(`Daemon startet nicht:\n${log.slice(-1200)}`)

  const before = await jobCount()

  const emptyTask = await postJob(base, { role: 'thinker', task: '   ' })
  ok(
    'input.empty_task',
    emptyTask.status === 400 && emptyTask.body.feld === 'task' && /task/.test(String(emptyTask.body.error || '')),
    `${emptyTask.status} ${JSON.stringify(emptyTask.body).slice(0, 120)}`,
  )

  const longTask = await postJob(base, { role: 'thinker', task: 'x'.repeat(100_001) })
  ok(
    'input.long_task',
    longTask.status === 400 && longTask.body.feld === 'task' && /zu lang/.test(String(longTask.body.error || '')),
    `${longTask.status} ${JSON.stringify(longTask.body).slice(0, 120)}`,
  )

  const badRole = await postJob(base, { role: 'gibtsnicht', task: 'Rolle, die es nicht gibt.' })
  ok(
    'input.unknown_role',
    badRole.status === 400 && /Rolle unbekannt/.test(String(badRole.body.error || '')),
    `${badRole.status} ${JSON.stringify(badRole.body).slice(0, 120)}`,
  )

  // Die Ablehnung kommt aus dem Orchestrator; der Feldname muss trotzdem ankommen,
  // damit ein Client nicht raten muss, welcher Teil seines Bodys falsch war.
  ok(
    'input.unknown_role_feld',
    badRole.status === 400 && badRole.body.feld === 'role',
    `${badRole.status} ${JSON.stringify(badRole.body).slice(0, 120)}`,
  )

  const badSession = await postJob(base, { role: 'thinker', task: 'Fremde Session.', sessionId: 'sess-gibtsnicht' })
  ok(
    'input.unknown_session',
    badSession.status === 404 && badSession.body.feld === 'sessionId' && /Session unbekannt/.test(String(badSession.body.error || '')),
    `${badSession.status} ${JSON.stringify(badSession.body).slice(0, 120)}`,
  )

  const arrayContext = await postJob(base, { role: 'thinker', task: 'Array als Kontext.', context: ['a', 'b'] })
  ok(
    'input.context_array',
    arrayContext.status === 400 && arrayContext.body.feld === 'context',
    `${arrayContext.status} ${JSON.stringify(arrayContext.body).slice(0, 120)}`,
  )

  const hugeContext = await postJob(base, { role: 'thinker', task: 'Zu grosser Kontext.', context: 'y'.repeat(20_001) })
  ok(
    'input.context_too_large',
    hugeContext.status === 400 && hugeContext.body.feld === 'context' && /zu gross/.test(String(hugeContext.body.error || '')),
    `${hugeContext.status} ${JSON.stringify(hugeContext.body).slice(0, 120)}`,
  )

  const missingRole = await postJob(base, { task: 'Ohne Rolle.' })
  ok(
    'input.missing_role',
    missingRole.status === 400 && missingRole.body.feld === 'role',
    `${missingRole.status} ${JSON.stringify(missingRole.body).slice(0, 120)}`,
  )

  const afterRejects = await jobCount()
  ok(
    'input.rejects_not_persisted',
    afterRejects === before,
    `${before} -> ${afterRejects} Zeilen`,
  )

  const good = await postJob(base, { role: 'thinker', task: 'Gueltiger Job: Eingabe ist sauber.', context: 'nur factory/ betrachten.' })
  ok(
    'input.valid_job',
    good.status === 202 && typeof good.body.id === 'string' && good.body.state === 'queued',
    `${good.status} ${JSON.stringify(good.body).slice(0, 120)}`,
  )

  // Erfolgsantworten tragen kein `feld` — das Feld markiert nur Ablehnungen.
  ok(
    'input.valid_job_no_feld',
    !('feld' in good.body) && good.body.code === undefined,
    JSON.stringify(good.body).slice(0, 120),
  )

  const fetched = await json(`${base}/api/jobs/${good.body.id}`)
  ok(
    'input.valid_job_listed',
    fetched.status === 200 && fetched.body.task === 'Gueltiger Job: Eingabe ist sauber.' && fetched.body.context === 'nur factory/ betrachten.',
    `${fetched.status} ${JSON.stringify(fetched.body).slice(0, 120)}`,
  )

  const objectContext = await postJob(base, { role: 'thinker', task: 'Objekt als Kontext.', context: { hinweis: 'ok' } })
  ok(
    'input.context_object_serialized',
    objectContext.status === 202 && typeof objectContext.body.context === 'string' && objectContext.body.context.includes('hinweis'),
    `${objectContext.status} ${JSON.stringify(objectContext.body.context || objectContext.body).slice(0, 120)}`,
  )

  const finalCount = await jobCount()
  ok(
    'input.only_valid_persisted',
    finalCount === before + 2,
    `${before} -> ${finalCount} (erwartet +2)`,
  )

  // Die interne Tuer: Mission, Manager und Schwarm rufen enqueueBatch direkt
  // und liefen bisher an den Caps der HTTP-Tuer vorbei. Der Helfer laeuft in
  // einem eigenen Prozess, damit dieselbe DB, aber eine frische Modulinstanz
  // geprueft wird.
  const helper = path.join(TMP, 'internal-enqueue.mjs')
  await writeFile(helper, [
    "import { enqueueBatch } from '../../lib/orchestrator.mjs'",
    'const cases = []',
    'const attempt = async (name, input) => {',
    '  try { await enqueueBatch([input]); cases.push({ name, ok: true }) }',
    '  catch (error) { cases.push({ name, ok: false, code: error.code || null, feld: error.feld || null, text: error.message }) }',
    '}',
    "await attempt('long_task', { role: 'thinker', task: 'x'.repeat(100_001) })",
    "await attempt('array_context', { role: 'thinker', task: 'Array als Kontext intern.', context: ['a'] })",
    "await attempt('valid', { role: 'thinker', task: 'Interner gueltiger Job.' })",
    'console.log(JSON.stringify(cases))',
    'process.exit(0)',
  ].join('\n'))

  const internalBefore = await jobCount()
  const child = spawn(process.execPath, [helper], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] })
  let childOut = ''
  child.stdout.on('data', (chunk) => (childOut += chunk))
  child.stderr.on('data', (chunk) => (childOut += chunk))
  const childExit = await new Promise((resolve) => child.on('exit', resolve))
  let internal = []
  // Testaufbau: Fehler absichtlich ignoriert
  try { internal = JSON.parse(childOut.trim().split('\n').pop()) } catch {}
  const internalCase = (name) => internal.find((entry) => entry.name === name) || {}
  const internalAfter = await jobCount()

  ok(
    'input.internal_long_task',
    childExit === 0 && internalCase('long_task').ok === false && internalCase('long_task').feld === 'task' && internalCase('long_task').code === 'bad_request',
    `exit ${childExit} ${JSON.stringify(internalCase('long_task'))}`,
  )
  ok(
    'input.internal_context_array',
    internalCase('array_context').ok === false && internalCase('array_context').feld === 'context',
    JSON.stringify(internalCase('array_context')),
  )
  ok(
    'input.internal_valid',
    internalCase('valid').ok === true && internalAfter === internalBefore + 1,
    `${internalBefore} -> ${internalAfter} ${JSON.stringify(internalCase('valid'))}`,
  )
} catch (error) {
  failed += 1
  console.log(`FAIL  input.setup — ${error.message}`)
} finally {
  daemon.kill('SIGTERM')
  await sleep(300)
  if (!daemon.killed) daemon.kill('SIGKILL')
  await removeTree(TMP)
}

if (failed) {
  console.log(`${failed} Pruefung(en) rot`)
  process.exit(1)
}
console.log('Job-Input-Pruefungen gruen (Ablehnung an der Tuer, keine toten Zeilen)')
