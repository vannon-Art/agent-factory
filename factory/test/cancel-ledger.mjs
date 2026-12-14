// Abbruch: Ein queued/waiting Job wird von cancelJob sofort terminal. Vorher
// endete er mit cancelled/98, ohne dass irgendein Ledger-Schreiber ihn sah:
// das Gate zaehlt ihn als Baumfehler, die Scores kannten ihn nicht. Geprueft
// wird: terminal, Trace, Ledger-Eintrag vorhanden, aber KEIN Modellwert allein
// aus einem Abbruch (der Nutzer hat abgebrochen, nicht das Modell versagt).
import http from 'node:http'
import path from 'node:path'
import net from 'node:net'
import { spawn } from 'node:child_process'
import { rm, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.cancel-ledger')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

await rm(TMP, { recursive: true, force: true })
await mkdir(TMP, { recursive: true })

// Der Blocker haelt den einzigen Worker, damit der zweite Job wirklich queued
// ist. Ohne ihn wuerde der Test einen laufenden Job abbrechen und den
// cancel_requested-Pfad messen, nicht cancelJob.
let blockSleep = 0
const stub = http.createServer(async (req, res) => {
  let raw = ''
  for await (const chunk of req) raw += chunk
  const parsed = (() => { try { return JSON.parse(raw) } catch { return {} } })()
  const text = (parsed.messages || []).map((message) => typeof message.content === 'string' ? message.content : '').join('\n')
  if (text.includes('CANCEL-BLOCK') && blockSleep) await sleep(blockSleep)
  const role = [...text.matchAll(/role="([a-z0-9-]+)"/g)].at(-1)?.[1] || 'thinker'
  const contract = {
    version: 1,
    role,
    status: 'complete',
    summary: 'Stub.',
    evidence: ['factory/config.json:1'],
    scope: 'Cancel-Pfad.',
    acceptance: 'Job terminal.',
    board: {
      state: 'idle',
      summary: 'Stub.',
      openTasks: [],
      knownIssues: [],
      checked: ['orchestrator'],
      handoff: 'keine',
    },
  }
  res.writeHead(200, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({
    id: 'cancel-stub',
    choices: [{ index: 0, message: { role: 'assistant', content: `Bericht.\n\nCONTRACT:\n\`\`\`json\n${JSON.stringify(contract)}\n\`\`\`` }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 4, completion_tokens: 6 },
  }))
})
await new Promise((resolve) => stub.listen(0, '127.0.0.1', resolve))
const stubBase = `http://127.0.0.1:${stub.address().port}/v1`

const probe = net.createServer()
await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve))
const PORT = probe.address().port
await new Promise((resolve) => probe.close(resolve))
const base = `http://127.0.0.1:${PORT}`

const env = {
  ...process.env,
  FACTORY_PORT: String(PORT),
  FACTORY_HOST: '127.0.0.1',
  FACTORY_DATA_DIR: path.relative(ROOT, TMP),
  FACTORY_DB: path.relative(ROOT, path.join(TMP, 'factory.db')),
  FACTORY_PROVIDER: 'agnes',
  FACTORY_MODEL: '',
  FACTORY_WORKERS: '1',
  FACTORY_RPM_LIMIT: '100',
  AGNES_BASE_URL: stubBase,
  AGNES_API_KEY: 'agnes-cancel-ledger-123456',
  AGNES_MODEL: '',
  NVIDIA_API_KEY: '',
  OPENROUTER_API_KEY: '',
  FACTORY_API_KEY: '',
  AGENT_KEYS: '',
  AGENT_KEYS_FILE: '',
}

const json = async (url, options = {}) => {
  const response = await fetch(url, options)
  return response.json().catch(() => ({}))
}
const post = (url, body) => json(url, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})
const waitFor = async (url, ms = 20000) => {
  const until = Date.now() + ms
  while (Date.now() < until) {
    // Testaufbau: Fehler absichtlich ignoriert
    try { if ((await fetch(url)).ok) return true } catch {}
    await sleep(100)
  }
  return false
}

let log = ''
const daemon = spawn(process.execPath, [path.join(ROOT, 'factory', 'server.mjs')], {
  cwd: ROOT,
  env,
  stdio: ['ignore', 'pipe', 'pipe'],
})
daemon.stdout.on('data', (chunk) => (log += chunk))
daemon.stderr.on('data', (chunk) => (log += chunk))

try {
  const healthy = await waitFor(`${base}/api/health`)
  ok('cancel.daemon_health', healthy, `port ${PORT}`)
  if (!healthy) throw new Error(`Daemon startet nicht:\n${log.slice(-1200)}`)

  const seeded = await post(`${base}/api/config/models`, { provider: 'agnes', model: 'agnes-2.5-flash', pool: true })
  ok('cancel.pool', Boolean(seeded.saved), JSON.stringify(seeded).slice(0, 120))

  // Blocker belegt den einzigen Worker, der Zieljob bleibt queued.
  blockSleep = 4000
  await post(`${base}/api/jobs`, { role: 'thinker', task: 'CANCEL-BLOCK: Worker belegen, bis der Zieljob gecancelt ist.' })
  await sleep(250)
  const target = await post(`${base}/api/jobs`, { role: 'thinker', task: 'cancel-ledger: dieser Job wird im Zustand queued abgebrochen.' })
  await sleep(200)
  const before = await json(`${base}/api/jobs/${target.id}`)

  const cancelled = await post(`${base}/api/jobs/${target.id}/cancel`, { reason: 'Test: Abbruch im Zustand queued' })
  ok('cancel.pre_state', ['queued', 'waiting'].includes(before.state), `${before.state}/${before.exit}`)
  ok('cancel.terminal', cancelled.state === 'cancelled' && cancelled.exit === 98, `${cancelled.state}/${cancelled.exit}`)

  const trace = await json(`${base}/api/trace?limit=400`)
  const events = trace.events || []
  const cancelEvent = events.find((event) => event.type === 'job.cancel' && event.jobId === target.id)
  ok('cancel.trace', Boolean(cancelEvent) && cancelEvent.vorher === before.state, JSON.stringify(cancelEvent || null).slice(0, 160))

  const ledgerEvent = events.find((event) => event.type === 'ledger.cancel' && event.jobId === target.id)
  ok('cancel.ledger_hook', Boolean(ledgerEvent), JSON.stringify(ledgerEvent || null).slice(0, 160))

  const scores = await json(`${base}/api/model-scores`)
  const modelRows = (scores.scores || []).filter((row) => row.provider === 'agnes' && row.model === 'agnes-2.5-flash')
  const rejectedOnly = modelRows.every((row) => Number(row.contractRejects || 0) === 0)
  ok('cancel.no_contract_reject', rejectedOnly, JSON.stringify(modelRows.map((row) => ({ attempts: row.attempts, rejects: row.contractRejects }))).slice(0, 160))

  const noScoreRow = modelRows.length === 0
  ok('cancel.not_a_model_judgement', noScoreRow, noScoreRow ? 'kein Modellwert allein aus Abbruch' : JSON.stringify(modelRows.map((row) => row.attempts)))
} catch (error) {
  failed += 1
  console.log(`FAIL  cancel.setup — ${error.message}`)
} finally {
  // Auf das echte Ende warten, nicht auf `daemon.killed`: das Flag ist schon
  // nach dem Senden des Signals true. Der Daemon schreibt beim Herunterfahren
  // noch seine Identitaets-CSV; wer vorher raeumt, hinterlaesst genau diesen
  // Rest (`agent-identities.csv`) im Baum.
  const exited = new Promise((resolve) => daemon.once('exit', resolve))
  daemon.kill('SIGTERM')
  const graceful = await Promise.race([exited.then(() => true), sleep(5000).then(() => false)])
  if (!graceful) {
    daemon.kill('SIGKILL')
    await Promise.race([exited.then(() => true), sleep(2000).then(() => false)])
  }
  stub.close()
  await rm(TMP, { recursive: true, force: true })
}

if (failed) {
  console.log(`${failed} Pruefung(en) rot`)
  process.exit(1)
}
console.log('Cancel-Ledger-Pruefungen gruen (terminal, Trace, Ledger-Hook, kein Modellurteil)')
