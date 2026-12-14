// Z.ai und Inpherio sind echte Provider: Template, Base-URL aus der Umgebung,
// Key aus dem Pool, Routing gegen einen lokalen Stub. Kein echtes Netz, keine
// Ambient-Keys, keine Abhaengigkeit von Provider-Erreichbarkeit.
//
// Geprueft wird:
//   a) die Host-Freigabe fuer Credentials (Template-Host, Loopback, fremder Host),
//   b) je Provider ein Job, der ueber den Stub laeuft und mit Exit 0 endet,
//   c) beide Provider erscheinen in /api/providers mit Key und Stub-Base-URL,
//   d) die Fehlerpfade sind unterscheidbar: nicht erreichbar (90) und
//      Schluessel abgelehnt (91), beide terminal.
import http from 'node:http'
import net from 'node:net'
import os from 'node:os'
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { rmWithRetry } from './cleanup.mjs'
import { stripProviderKeys } from './provider-env.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-external-'))
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

// --- a) Host-Freigabe ohne Daemon -----------------------------------------
const { credentialTargetAllowed } = await import('../lib/provider-trust.mjs')
ok('trust.zai_template_host', credentialTargetAllowed('zai', 'https://api.z.ai/api/paas/v4') === true)
ok('trust.inpherio_template_host', credentialTargetAllowed('inpherio', 'https://inpherio.co.uk/v1') === true)
ok('trust.loopback_allowed', credentialTargetAllowed('zai', 'http://127.0.0.1:9/v1') === true)
ok('trust.foreign_host_refused', credentialTargetAllowed('zai', 'https://evil.example/v1') === false)
process.env.ZAI_ALLOWED_HOSTS = 'stub.example'
ok('trust.explicit_allowlist', credentialTargetAllowed('zai', 'https://stub.example/v1') === true)
delete process.env.ZAI_ALLOWED_HOSTS
process.env.INPHERIO_ALLOWED_HOSTS = 'proxy.example'
ok('trust.per_provider_allowlist', credentialTargetAllowed('inpherio', 'https://proxy.example/v1') === true
  && credentialTargetAllowed('zai', 'https://proxy.example/v1') === false)
delete process.env.INPHERIO_ALLOWED_HOSTS

// --- Stub ------------------------------------------------------------------
let mode = 'ok'
const seen = []
const contract = (role) => `Bericht.\n\nCONTRACT:\n\`\`\`json\n${JSON.stringify({
  version: 1,
  role,
  status: 'complete',
  summary: 'Stub-Antwort.',
  evidence: ['factory/config.json:1'],
  scope: 'Externer Provider.',
  acceptance: 'Stub antwortet.',
  board: { state: 'idle', summary: 'Stub.', openTasks: [], knownIssues: [], checked: ['orchestrator'], handoff: 'keine' },
})}\n\`\`\``

const stub = http.createServer(async (req, res) => {
  const url = String(req.url || '')
  if (url.endsWith('/models')) {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ data: [{ id: 'stub-model' }] }))
    return
  }
  let raw = ''
  for await (const chunk of req) raw += chunk
  const parsed = (() => { try { return JSON.parse(raw) } catch { return {} } })()
  seen.push({ url, model: parsed.model || null, auth: Boolean(req.headers.authorization) })
  if (mode === '401') {
    res.writeHead(401, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: { message: 'invalid api key', type: 'auth_error' } }))
    return
  }
  res.writeHead(200, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({
    id: 'external-stub',
    choices: [{ index: 0, message: { role: 'assistant', content: contract(parsed.messages ? 'thinker' : 'thinker') }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 4, completion_tokens: 4 },
  }))
})
await new Promise((resolve) => stub.listen(0, '127.0.0.1', resolve))
const stubBase = `http://127.0.0.1:${stub.address().port}/v1`

const freePort = async () => {
  const probe = net.createServer()
  await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve))
  const port = probe.address().port
  await new Promise((resolve) => probe.close(resolve))
  return port
}

const json = async (url) => {
  const response = await fetch(url)
  return response.json().catch(() => ({}))
}
const post = async (url, body) => {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  return response.json().catch(() => ({}))
}
const waitFor = async (url, ms = 20000) => {
  const until = Date.now() + ms
  while (Date.now() < until) {
    // Ein noch nicht lauschender Port ist der erwartete Zwischenstand.
    try { if ((await fetch(url)).ok) return true } catch { /* Daemon startet noch */ }
    await sleep(100)
  }
  return false
}

// --- b/c/d) Daemon je Szenario --------------------------------------------
const runJob = async ({ provider, model, baseUrl, stubMode = 'ok' }) => {
  mode = stubMode
  const port = await freePort()
  const base = `http://127.0.0.1:${port}`
  const dataDir = fs.mkdtempSync(path.join(TMP, `d-${provider}-${stubMode}-`))
  const prefix = provider.toUpperCase()
  const env = {
    ...stripProviderKeys(process.env),
    FACTORY_PORT: String(port),
    FACTORY_HOST: '127.0.0.1',
    FACTORY_DATA_DIR: path.relative(ROOT, dataDir),
    FACTORY_DB: path.relative(ROOT, path.join(dataDir, 'factory.db')),
    FACTORY_PROVIDER: provider,
    FACTORY_MODEL: model,
    FACTORY_WORKERS: '1',
    FACTORY_RPM_LIMIT: '100',
    [`${prefix}_BASE_URL`]: baseUrl,
    [`${prefix}_API_KEY`]: `${provider}-fixture-${stubMode}-123456`,
  }
  let log = ''
  const daemon = spawn(process.execPath, [path.join(ROOT, 'factory', 'server.mjs')], {
    cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'],
  })
  daemon.stdout.on('data', (chunk) => (log += chunk))
  daemon.stderr.on('data', (chunk) => (log += chunk))
  try {
    if (!(await waitFor(`${base}/api/health`))) throw new Error(`Daemon startet nicht:\n${log.slice(-800)}`)
    const seeded = await post(`${base}/api/config/models`, { provider, model, pool: true })
    if (!seeded.saved) throw new Error(`Modell nicht gespeichert: ${JSON.stringify(seeded).slice(0, 160)}`)
    const created = await post(`${base}/api/jobs`, {
      role: 'thinker',
      task: 'externe-provider: Antworte mit einem gueltigen CONTRACT.',
    })
    if (!created.id) throw new Error(`Job nicht angelegt: ${JSON.stringify(created).slice(0, 160)}`)
    let job = created
    const until = Date.now() + 25000
    while (Date.now() < until && !['failed', 'blocked', 'complete', 'complete_with_errors', 'invalid_contract', 'cancelled'].includes(job.state)) {
      await sleep(120)
      job = await json(`${base}/api/jobs/${created.id}`)
    }
    const trace = await json(`${base}/api/trace?limit=400`)
    const events = (trace.events || []).filter((event) => event.jobId === created.id)
    const providers = (await json(`${base}/api/providers`)).providers || []
    return { job, events, providers }
  } finally {
    daemon.kill('SIGTERM')
    await Promise.race([new Promise((resolve) => daemon.once('exit', resolve)), sleep(3000)])
    daemon.kill('SIGKILL')
  }
}

try {
  // Erfolg: Z.ai
  const zai = await runJob({ provider: 'zai', model: 'zai-stub-test', baseUrl: stubBase })
  const zaiEntry = zai.providers.find((entry) => entry.id === 'zai')
  ok('zai.job_complete', zai.job.state === 'complete' && Number(zai.job.exit) === 0,
    `${zai.job.state}/${zai.job.exit} · ${String(zai.job.error || '').slice(0, 100)}`)
  ok('zai.stub_saw_model', seen.some((hit) => hit.model === 'zai-stub-test' && hit.auth === true),
    JSON.stringify(seen.at(-1) || null).slice(0, 160))
  ok('zai.in_provider_list', Boolean(zaiEntry) && zaiEntry.keyCount >= 1 && zaiEntry.available === true,
    JSON.stringify(zaiEntry ? { id: zaiEntry.id, keyCount: zaiEntry.keyCount, availability: zaiEntry.availability } : null))
  ok('zai.base_url_from_env', zaiEntry?.baseUrl === stubBase, String(zaiEntry?.baseUrl || ''))
  ok('zai.trace_uses_provider', zai.events.some((event) => event.provider === 'zai'),
    zai.events.filter((event) => event.provider).slice(-2).map((event) => event.type).join(','))

  // Erfolg: Inpherio
  const inph = await runJob({ provider: 'inpherio', model: 'inpherio-stub-test', baseUrl: stubBase })
  const inphEntry = inph.providers.find((entry) => entry.id === 'inpherio')
  ok('inpherio.job_complete', inph.job.state === 'complete' && Number(inph.job.exit) === 0,
    `${inph.job.state}/${inph.job.exit} · ${String(inph.job.error || '').slice(0, 100)}`)
  ok('inpherio.stub_saw_model', seen.some((hit) => hit.model === 'inpherio-stub-test' && hit.auth === true))
  ok('inpherio.in_provider_list', Boolean(inphEntry) && inphEntry.keyCount >= 1 && inphEntry.available === true,
    JSON.stringify(inphEntry ? { id: inphEntry.id, keyCount: inphEntry.keyCount, availability: inphEntry.availability } : null))
  ok('inpherio.base_url_from_env', inphEntry?.baseUrl === stubBase, String(inphEntry?.baseUrl || ''))

  // Fehlerpfad 1: Host nicht erreichbar.
  const deadPort = await freePort()
  const down = await runJob({ provider: 'zai', model: 'zai-stub-test', baseUrl: `http://127.0.0.1:${deadPort}/v1` })
  ok('error.unreachable_terminal', ['failed', 'blocked'].includes(down.job.state), `${down.job.state}/${down.job.exit}`)
  ok('error.unreachable_exit_90', Number(down.job.exit) === 90, String(down.job.exit))
  ok('error.unreachable_names_cause', /nicht erreichbar|Provider/i.test(String(down.job.error || '')),
    String(down.job.error || '').slice(0, 120))

  // Fehlerpfad 2: Auth abgelehnt.
  const denied = await runJob({ provider: 'zai', model: 'zai-stub-test', baseUrl: stubBase, stubMode: '401' })
  ok('error.auth_terminal', ['failed', 'blocked'].includes(denied.job.state), `${denied.job.state}/${denied.job.exit}`)
  ok('error.auth_exit_91', Number(denied.job.exit) === 91, String(denied.job.exit))
  ok('error.auth_names_cause', /abgelehnt|401/i.test(String(denied.job.error || '')),
    String(denied.job.error || '').slice(0, 120))
  ok('error.paths_distinct', Number(down.job.exit) !== Number(denied.job.exit),
    `${down.job.exit} gegen ${denied.job.exit}`)
} catch (error) {
  failed += 1
  console.log(`FAIL  external.setup — ${error.message}`)
} finally {
  await new Promise((resolve) => stub.close(resolve))
  await rmWithRetry(TMP)
}

if (failed) {
  console.log(`${failed} Pruefung(en) rot`)
  process.exit(1)
}
console.log('Externe Provider gruen (Z.ai und Inpherio routen, Fehlerpfade 90/91 getrennt)')
