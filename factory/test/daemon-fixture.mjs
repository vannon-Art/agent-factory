// Gemeinsamer Lebenszyklus fuer echte Daemon-Rotationsfaelle: freier Port,
// eigenes Datenverzeichnis, Log-Capture, Health-Polling und sicheres Beenden.
// Kein Mock des Servers; die Faelle sprechen weiterhin HTTP mit dem echten
// factory/server.mjs.
import net from 'node:net'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'

export function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer()
    probe.once('error', reject)
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address()
      probe.close(() => resolve(port))
    })
  })
}

// Hermetik: Fixture-Daemons erben keine Live-Keys aus der Shell. Ein
// bewusst leerer Prozesswert blockiert in der Key-Aufloesung auch die
// Projekt-.env. Suites mit echtem Key-Bedarf (Dice, Live) reichen ihn
// explizit ueber den `env`-Parameter durch — der Aufrufer gewinnt.
const BLANK_KEYS = {
  NVIDIA_API_KEY: '', NVIDIA_API_KEYS: '', NVIDIA_NIM_API_KEY: '', FACTORY_API_KEY: '', AGENT_KEYS: '',
  AGNES_API_KEY: '', AGNES_API_KEY_2: '', OPENROUTER_API_KEY: '', GROQ_API_KEY: '', MISTRAL_API_KEY: '',
  GEMINI_API_KEY: '', GOOGLE_API_KEY: '', CEREBRAS_API_KEY: '', TOGETHER_API_KEY: '', GITHUB_TOKEN: '', GH_TOKEN: '', OPENAI_API_KEY: '',
}

export async function startDaemon({ root, dataDir, name = 'daemon', env = {}, attempts = 80, port = null } = {}) {
  const daemonPort = port || await freePort()
  const dir = path.join(dataDir, name)
  mkdirSync(dir, { recursive: true })
  const child = spawn(process.execPath, [path.join(root, 'factory', 'server.mjs')], {
    cwd: root,
    env: {
      ...process.env,
      ...BLANK_KEYS,
      ...env,
      FACTORY_PORT: String(daemonPort),
      FACTORY_HOST: '127.0.0.1',
      FACTORY_DATA_DIR: dir,
      FACTORY_DB: path.join(dir, 'factory.db'),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let log = ''
  child.stdout.on('data', (chunk) => { log += chunk })
  child.stderr.on('data', (chunk) => { log += chunk })
  const base = `http://127.0.0.1:${daemonPort}`
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

  // Bereitschaft nach Zeit, nicht nach Versuchen: `attempts` war ein Zaehler
  // (80 x ~500 ms = 40 s) und damit eine Annahme ueber die Startgeschwindigkeit.
  // Auf einem langsamen Dateisystem (OneDrive) braucht ein Kind mehr als 40 s
  // bis zum ersten Health-Antwort; der Zaehler war dann der Fehler, nicht der
  // Daemon. `attempts` bleibt als Parametername erhalten und wirkt als Deckel.
  async function ready({ timeoutMs = 120000 } = {}) {
    const deadline = Date.now() + timeoutMs
    for (let attempt = 0; attempt < attempts || Date.now() < deadline; attempt += 1) {
      if (child.exitCode !== null || child.signalCode !== null) break
      try {
        const response = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(2000) })
        if (response.ok) return true
      // Testaufbau: Fehler absichtlich ignoriert
      } catch {}
      if (Date.now() >= deadline) break
      await sleep(100)
    }
    // Ohne Exit-Code ist ein leerer Log nicht zu deuten: `Daemon nicht bereit`
    // hiess bisher nur, dass 80 Health-Abrufe scheiterten — nicht, ob das Kind
    // abstuerzte oder nie antwortete.
    throw new Error(`Daemon ${name} nicht bereit: exit=${child.exitCode} signal=${child.signalCode} log=${JSON.stringify(log.slice(-800))}`)
  }

  async function stop() {
    const alive = () => child.exitCode === null && child.signalCode === null
    if (alive()) child.kill('SIGTERM')
    await new Promise((resolve) => {
      if (!alive()) resolve()
      else {
        child.once('exit', resolve)
        setTimeout(resolve, 2000)
      }
    })
    if (alive()) {
      child.kill('SIGKILL')
      await new Promise((resolve) => {
        child.once('exit', resolve)
        setTimeout(resolve, 1000)
      })
    }
    if (alive()) throw new Error(`Daemon ${name} beendet nicht: ${log.slice(-300)}`)
  }

  return { child, port: daemonPort, base, dir, ready, stop, log: () => log }
}
