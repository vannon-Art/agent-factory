// HTTP-Abnahme der atomaren Patch-Schnittstelle: echter Daemon, echter
// Temp-Checkout, kein gemockter Handler. Ein Plan ohne Fingerabdruck darf
// nichts schreiben, ein veralteter Fingerabdruck erst recht nicht.
import path from 'node:path'
import net from 'node:net'
import { spawn } from 'node:child_process'
import { mkdir, rm, writeFile, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.tmp', 'patch-api')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.unref()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })
}

function startDaemon(env) {
  const child = spawn(process.execPath, [path.join(ROOT, 'factory', 'server.mjs')], {
    cwd: ROOT,
    env: { ...process.env, FACTORY_WORKERS: '0', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const log = { err: '' }
  child.stderr.on('data', (chunk) => { log.err += chunk.toString() })
  child.stdout.on('data', (chunk) => { log.err += chunk.toString() })
  return { child, log }
}

async function waitHealthy(base, timeoutMs = 10000) {
  const until = Date.now() + timeoutMs
  while (Date.now() < until) {
    try {
      if ((await fetch(`${base}/api/health`)).ok) return true
    // Testaufbau: Fehler absichtlich ignoriert
    } catch {}
    await sleep(100)
  }
  return false
}

async function stop(child) {
  if (!child || child.exitCode !== null) return
  child.kill('SIGTERM')
  for (let i = 0; i < 30; i += 1) {
    if (child.exitCode !== null) return
    await sleep(100)
  }
  child.kill('SIGKILL')
  await sleep(200)
}

const post = (base, route, body, headers = {}) => fetch(`${base}${route}`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...headers },
  body: JSON.stringify(body),
})

await rm(TMP, { recursive: true, force: true })
await mkdir(path.join(TMP, 'patchroot', 'factory', 'patches'), { recursive: true })
await mkdir(path.join(TMP, 'data-off'), { recursive: true })
await mkdir(path.join(TMP, 'data-on'), { recursive: true })
const target = path.join(TMP, 'patchroot', 'app.txt')
await writeFile(target, 'hello\n', 'utf8')
await writeFile(
  path.join(TMP, 'patchroot', 'factory', 'patches', '001-demo.json'),
  `${JSON.stringify({
    id: '001-demo',
    title: 'Demo-Patch',
    reason: 'Testfall fuer die API',
    files: [{ path: 'app.txt', edits: [{ find: 'hello', replace: 'hello patched' }] }],
  }, null, 2)}\n`,
  'utf8',
)

const portOn = await freePort()
const portOff = await freePort()
const baseOn = `http://127.0.0.1:${portOn}`
const baseOff = `http://127.0.0.1:${portOff}`
// Zwei Daemonen nacheinander: paralleles Booten zweier Instanzen auf OneDrive
// macht einen Startfehler unlesbar und den Test zufaellig langsam.
const daemonOn = startDaemon({
  FACTORY_PORT: String(portOn),
  FACTORY_DATA_DIR: path.join(TMP, 'data-on'),
  FACTORY_DB: path.join(TMP, 'data-on', 'factory.db'),
  FACTORY_PATCH_ROOT: path.join(TMP, 'patchroot'),
})
let daemonOff = null
const bootDetail = (daemon) => daemon.log.err.slice(-400) ||
  `kein Output (exit=${daemon.child.exitCode}, signal=${daemon.child.signalCode})`

try {
  const healthOn = await waitHealthy(baseOn, 20000)
  ok('patch.api.daemon_on', healthOn, healthOn ? `port ${portOn}` : bootDetail(daemonOn))
  if (!healthOn) throw new Error('Daemon (konfiguriert) nicht erreichbar')

  const list = await (await fetch(`${baseOn}/api/patches`)).json()
  ok('patch.api.list_configured', list.configured === true, JSON.stringify(list.reasonCode || ''))
  ok('patch.api.list_bundle', (list.bundles || []).some((bundle) => bundle.id === '001-demo'), `${(list.bundles || []).length} Bundle(s)`)
  ok('patch.api.list_no_root_path', JSON.stringify(list).includes(TMP) === false, 'kein Host-Pfad in der Antwort')

  const planResponse = await post(baseOn, '/api/patches/plan', { id: '001-demo' })
  const plan = await planResponse.json()
  ok('patch.api.plan_status', planResponse.status === 200 && plan.status === 'clean', `${planResponse.status}/${plan.status}`)
  ok('patch.api.plan_fingerprint', /^[0-9a-f]{64}$/.test(String(plan.fingerprint || '')), String(plan.fingerprint || '').slice(0, 12))
  ok('patch.api.plan_relative_paths', (plan.files || []).every((file) => file.path === 'app.txt'), (plan.files || []).map((file) => file.path).join(','))

  const stale = await post(baseOn, '/api/patches/apply', { id: '001-demo', plan: 'deadbeef' })
  const staleBody = await stale.json()
  ok('patch.api.stale_rejected', stale.status === 409 && staleBody.code === 'stale_plan', `${stale.status}/${staleBody.code}`)
  ok('patch.api.stale_untouched', (await readFile(target, 'utf8')) === 'hello\n', 'Datei unveraendert')

  const applied = await post(baseOn, '/api/patches/apply', { id: '001-demo', plan: plan.fingerprint })
  const appliedBody = await applied.json()
  ok('patch.api.apply_status', applied.status === 200 && appliedBody.status === 'applied', `${applied.status}/${appliedBody.status}`)
  ok('patch.api.apply_content', (await readFile(target, 'utf8')) === 'hello patched\n', await readFile(target, 'utf8'))
  ok('patch.api.apply_journal', typeof appliedBody.journalId === 'string' && !String(appliedBody.journalId).includes(path.sep), appliedBody.journalId || 'kein Journal')

  const rePlan = await (await post(baseOn, '/api/patches/plan', { id: '001-demo' })).json()
  ok('patch.api.replan_applied', rePlan.status === 'applied', rePlan.status)

  const again = await post(baseOn, '/api/patches/apply', { id: '001-demo', plan: rePlan.fingerprint })
  const againBody = await again.json()
  ok('patch.api.apply_idempotent', again.status === 200 && againBody.status === 'already' && (await readFile(target, 'utf8')) === 'hello patched\n', againBody.status)

  const journals = await (await fetch(`${baseOn}/api/patches`)).json()
  ok('patch.api.journals', (journals.journals || []).some((journal) => journal.state === 'applied'), (journals.journals || []).map((entry) => entry.state).join(','))

  const unknown = await post(baseOn, '/api/patches/plan', { id: 'gibt-es-nicht' })
  const unknownBody = await unknown.json()
  ok('patch.api.unknown_id', unknown.status === 404 && unknownBody.code === 'not_found', `${unknown.status}/${unknownBody.code}`)

  const noPlan = await post(baseOn, '/api/patches/apply', { id: '001-demo' })
  const noPlanBody = await noPlan.json()
  ok('patch.api.plan_required', noPlan.status === 400 && noPlanBody.code === 'bad_request', `${noPlan.status}/${noPlanBody.code}`)
  ok('patch.api.plan_required_untouched', (await readFile(target, 'utf8')) === 'hello patched\n', 'kein Schreibzugriff')

  const foreign = await post(baseOn, '/api/patches/plan', { id: '001-demo' }, { Origin: 'http://evil.example' })
  const foreignBody = await foreign.json()
  ok('patch.api.foreign_origin', foreign.status === 403 && foreignBody.code === 'forbidden', `${foreign.status}/${foreignBody.code}`)

  daemonOff = startDaemon({
    FACTORY_PORT: String(portOff),
    FACTORY_DATA_DIR: path.join(TMP, 'data-off'),
    FACTORY_DB: path.join(TMP, 'data-off', 'factory.db'),
  })
  const healthOff = await waitHealthy(baseOff, 20000)
  ok('patch.api.daemon_off', healthOff, healthOff ? `port ${portOff}` : bootDetail(daemonOff))
  if (healthOff) {
    const offList = await (await fetch(`${baseOff}/api/patches`)).json()
    ok('patch.api.disabled_list', offList.configured === false && offList.reasonCode === 'keine_konfiguration', `${offList.configured}/${offList.reasonCode}`)
    const offPlan = await post(baseOff, '/api/patches/plan', { id: '001-demo' })
    const offPlanBody = await offPlan.json()
    ok('patch.api.disabled_plan', offPlan.status === 409 && offPlanBody.code === 'patch_disabled', `${offPlan.status}/${offPlanBody.code}`)
  }
} catch (error) {
  failed += 1
  console.log(`FAIL  patch.api.run — ${error.message}`)
} finally {
  await stop(daemonOn.child)
  if (daemonOff) await stop(daemonOff.child)
  await rm(TMP, { recursive: true, force: true }).catch(() => {})
}

process.exitCode = failed ? 1 : 0
