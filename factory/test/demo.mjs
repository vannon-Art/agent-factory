// Kein Runner-Fall: Demo-Seeder ohne PASS/FAIL-Vertrag. Er startet eine
// Wegwerf-Instanz und schreibt `factory/test/.tmp/demo.db`; bewusst nicht in
// `factory/test/suites.mjs`.
// Seedet eine Demo-Instanz auf Port 7718 gegen den persistenten Stub (7810).
import path from 'node:path'
import { spawn } from 'node:child_process'
import { rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const PORT = 7718
const TMP = 'factory/test/.tmp'
const DB = `${TMP}/demo.db`

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const api = async (path, options) => {
  const res = await fetch(`http://127.0.0.1:${PORT}${path}`, options)
  return res.json()
}

await rm(path.join(ROOT, TMP), { recursive: true, force: true })

const STUB_PORT = 7810
let stubLaeuft = false
try {
  const res = await fetch(`http://127.0.0.1:${STUB_PORT}/v1/models`)
  stubLaeuft = res.status < 500
// Testaufbau: Fehler absichtlich ignoriert
} catch {}
if (!stubLaeuft) {
  const stub = spawn(process.execPath, [path.join(ROOT, 'factory', 'test', 'stub.mjs')], {
    cwd: ROOT,
    detached: true,
    stdio: 'ignore',
  })
  stub.unref()
  for (let i = 0; i < 40; i++) {
    try {
      await fetch(`http://127.0.0.1:${STUB_PORT}/v1/models`)
      break
    // Testaufbau: Fehler absichtlich ignoriert
    } catch {}
    await sleep(150)
  }
}

const daemon = spawn(process.execPath, [path.join(ROOT, 'factory', 'server.mjs')], {
  cwd: ROOT,
  detached: true,
  stdio: 'ignore',
  env: {
    ...process.env,
    FACTORY_PORT: String(PORT),
    FACTORY_DB: DB,
    FACTORY_DATA_DIR: TMP,
    FACTORY_BASE_URL: `http://127.0.0.1:${STUB_PORT}/v1`,
    FACTORY_API_KEY: 'demo-key-123456789',
    FACTORY_MODEL: 'demo-model',
    AGENT_KEYS: '',
    AGENT_KEYS_FILE: '',
    NVIDIA_API_KEY: '',
    NVIDIA_API_KEYS: '',
    NVIDIA_NIM_API_KEY: '',
  },
})
daemon.unref()

for (let i = 0; i < 60; i++) {
  try {
    const health = await api('/api/health')
    if (health.ok) break
  // Testaufbau: Fehler absichtlich ignoriert
  } catch {}
  await sleep(200)
}

const jobs = [
  { role: 'thinker', task: 'Prüfe, ob der Kontextrahmen für einen Handoff reicht.', context: 'Nur factory/ betrachten.' },
  { role: 'harvest', task: 'Sammle die bindenden Verträge für den Daemon.', context: 'Rollen, Skills, Contract.' },
  { role: 'crosscheck', task: 'Prüfe den Daemon-Entwurf adversarial.', context: 'Fokus: Routing und Board.' },
]
for (const job of jobs) {
  await api('/api/jobs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(job) })
  await sleep(400)
}

const thread = await api('/api/board', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    author: 'harvest',
    role: 'harvest',
    title: 'Reicht ein fester Kontextrahmen pro Rolle?',
    body: 'Offener Punkt: Der Kontext ist typisiert, aber nicht versioniert. Wer trägt die Version?',
    mentions: ['crosscheck', 'editor'],
  }),
})
await api(`/api/board/${thread.id}/comments`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ author: 'crosscheck', body: 'Reicht für den MVP: context + task sind unveränderlich im job.json.' }),
})

await sleep(9000)
const status = await api('/api/status')
console.log(JSON.stringify({ url: `http://127.0.0.1:${PORT}`, jobs: status.jobs.length, board: status.board }, null, 2))
