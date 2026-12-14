// Entwicklungs- und Produktionsmodus muessen im Code sichtbar sein, nicht in
// der Doku behauptet. Diese Suite startet echte Daemons in beiden Modi und
// haelt die Unterschiede fest: DB-Pfad, Fehlerausgabe, Bindung, CORS,
// Testhaken. Keine Konstante, kein Vergleich zweier Strings — jede Pruefung
// beobachtet einen laufenden Prozess oder seine Ausgabe.
import path from 'node:path'
import net from 'node:net'
import { spawn, spawnSync } from 'node:child_process'
import { rm, mkdir, readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.runtime-mode')
const PROBE = path.join(TMP, 'probe.mjs')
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

const call = async (url, options = {}) => {
  const response = await fetch(url, options)
  const body = await response.json().catch(() => ({}))
  return { status: response.status, body, headers: response.headers }
}

// Eine Umgebung ohne jede Modusangabe ist der Ausgangspunkt. Jeder Fall setzt
// nur, was er ausdruecklich braucht — sonst erbt der Test die Env der Suite.
const baseEnv = () => {
  const env = { ...process.env }
  for (const name of [
    'FACTORY_MODE', 'FACTORY_DB', 'FACTORY_DATA_DIR', 'FACTORY_HOST', 'FACTORY_PORT',
    'FACTORY_TOKEN', 'FACTORY_ALLOW_INSECURE_BIND', 'FACTORY_TEST_MODE',
    'FACTORY_RPM_WINDOW_MS', 'FACTORY_DEV_ORIGINS', 'NODE_ENV',
  ]) delete env[name]
  return env
}

const logs = new Map()
const startDaemon = (name, env) => {
  const daemon = spawn(process.execPath, [path.join(ROOT, 'factory', 'server.mjs')], {
    cwd: ROOT,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const state = { daemon, log: '', exited: null }
  daemon.stdout.on('data', (chunk) => (state.log += chunk))
  daemon.stderr.on('data', (chunk) => (state.log += chunk))
  daemon.on('exit', (code) => (state.exited = code))
  logs.set(name, state)
  return state
}

// Warten nach Zeit, nicht nach Versuchen. Die 150 x 100 ms waren eine Annahme
// ueber die Startgeschwindigkeit; auf diesem Host braucht ein kalter Start
// 13–22 s (gemessen 10.12.2026, OneDrive-Baum: Import+Schema 6,1 s, `init()`
// 12,6 s), also fiel der Test auf einem gesunden Daemon um. Der Daemon lauscht
// seit dem Fix sofort und antwortet bis `ready` mit 503; `200` heisst weiter
// "arbeitet", nur wartet der Test jetzt ehrlich lange genug. Dieselbe Grenze
// nutzt `daemon-fixture.mjs`.
const waitHealth = async (base, timeoutMs = 120000) => {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const { status } = await call(`${base}/api/health`)
      if (status === 200) return true
    // Testaufbau: Fehler absichtlich ignoriert
    } catch {}
    await sleep(100)
  }
  return false
}

const stopAll = () => {
  for (const state of logs.values()) if (state.exited === null) state.daemon.kill('SIGKILL')
}

// Ein Kindprozess fuer die reinen Ableitungen: Datenpfad und RPM-Fenster.
// Er oeffnet KEINE Datenbank, damit die Suite den echten Baum nicht anlegt.
const probe = (body, env) => spawnSync(process.execPath, ['--input-type=module', '-e', body], {
  cwd: ROOT, env, encoding: 'utf8', timeout: 60000,
})

await rm(TMP, { recursive: true, force: true })
await mkdir(TMP, { recursive: true })

// --- 1. Der Modus selbst ------------------------------------------------
const modeProbe = "const m = await import('./factory/shared/runtime-mode.mjs');process.stdout.write(JSON.stringify({ mode: m.MODE, prod: m.isProduction, paths: m.resolveDataPaths(process.env, m.MODE), hooks: m.testHooksEnabled(), bind: m.insecureBindAllowed() }))"
const devMode = probe(modeProbe, baseEnv())
let devOut = {}
// Testaufbau: Fehler absichtlich ignoriert
try { devOut = JSON.parse(devMode.stdout) } catch {}
ok('mode.default_is_development', devMode.status === 0 && devOut.mode === 'development',
  `${devOut.mode || devMode.stderr.slice(0, 80)}`)

const prodByNodeEnv = probe(modeProbe, { ...baseEnv(), NODE_ENV: 'production', FACTORY_DATA_DIR: TMP })
let prodEnvOut = {}
// Testaufbau: Fehler absichtlich ignoriert
try { prodEnvOut = JSON.parse(prodByNodeEnv.stdout) } catch {}
ok('mode.node_env_selects_production', prodByNodeEnv.status === 0 && prodEnvOut.mode === 'production',
  `${prodEnvOut.mode || prodByNodeEnv.stderr.slice(0, 80)}`)

const explicitWins = probe(modeProbe, { ...baseEnv(), NODE_ENV: 'production', FACTORY_MODE: 'development' })
let explicitOut = {}
// Testaufbau: Fehler absichtlich ignoriert
try { explicitOut = JSON.parse(explicitWins.stdout) } catch {}
ok('mode.explicit_flag_wins', explicitWins.status === 0 && explicitOut.mode === 'development',
  `${explicitOut.mode || 'kein Modus'}`)

const unknown = probe(modeProbe, { ...baseEnv(), FACTORY_MODE: 'staging' })
ok('mode.unknown_value_refused', unknown.status !== 0 && /FACTORY_MODE=staging/.test(unknown.stderr) &&
  /development, production/.test(unknown.stderr), `exit=${unknown.status}`)

// --- 2. Datenort --------------------------------------------------------
// Der Unterschied ist der Pfad, nicht die Behauptung: Entwicklung schreibt in
// den Baum, Produktion nur in ein ausdruecklich gesetztes Verzeichnis.
ok('paths.development_inside_tree',
  devOut.paths?.dbFile === path.join(ROOT, 'factory', 'data', 'factory.db'),
  String(devOut.paths?.dbFile || 'fehlt'))

const prodNoPath = probe(modeProbe, { ...baseEnv(), NODE_ENV: 'production' })
ok('paths.production_requires_explicit_dir', prodNoPath.status !== 0 && /FACTORY_DATA_DIR/.test(prodNoPath.stderr),
  `exit=${prodNoPath.status} · ${(prodNoPath.stderr.split('\n').find((line) => /FACTORY_DATA_DIR/.test(line)) || '').slice(0, 90)}`)

const prodPath = path.join(TMP, 'prod-data')
const prodWithPath = probe(modeProbe, { ...baseEnv(), FACTORY_MODE: 'production', FACTORY_DATA_DIR: prodPath })
let prodPathOut = {}
// Testaufbau: Fehler absichtlich ignoriert
try { prodPathOut = JSON.parse(prodWithPath.stdout) } catch {}
ok('paths.production_uses_given_dir',
  prodWithPath.status === 0 && prodPathOut.paths?.dbFile === path.join(prodPath, 'factory.db'),
  String(prodPathOut.paths?.dbFile || prodWithPath.stderr.slice(0, 80)))

// --- 3. Der Start verweigert statt zu raten -----------------------------
// Produktion ohne Datenverzeichnis: kein Default, kein stilles Anlegen.
const noData = startDaemon('prod-no-data', { ...baseEnv(), FACTORY_MODE: 'production' })
for (let i = 0; i < 100 && noData.exited === null; i++) await sleep(100)
ok('start.production_without_data_dir_refused', noData.exited !== null && noData.exited !== 0,
  `exit=${noData.exited}`)
ok('start.refusal_names_data_dir', /FACTORY_DATA_DIR/.test(noData.log),
  noData.log.trim().split('\n').pop()?.slice(0, 100) || 'keine Meldung')

// Exposition ohne Token ist in Produktion ein offener Schreibzugriff. Die
// Test-Ausnahme darf dort nicht greifen.
const exposedPort = await freePort()
const exposed = startDaemon('prod-exposed', {
  ...baseEnv(),
  FACTORY_MODE: 'production',
  FACTORY_DATA_DIR: path.join(TMP, 'prod-exposed'),
  FACTORY_HOST: '0.0.0.0',
  FACTORY_PORT: String(exposedPort),
  FACTORY_ALLOW_INSECURE_BIND: '1',
})
for (let i = 0; i < 100 && exposed.exited === null; i++) await sleep(100)
ok('start.production_ignores_insecure_bind_flag', exposed.exited !== null && exposed.exited !== 0,
  `exit=${exposed.exited}`)
ok('start.production_bind_message_names_token', /FACTORY_TOKEN/.test(exposed.log) &&
  !/ALLOW_INSECURE_BIND=1/.test(exposed.log), exposed.log.trim().split('\n').pop()?.slice(0, 100) || 'keine Meldung')

// Gegenprobe: in der Entwicklung ist dieselbe Ausnahme weiterhin erlaubt und
// laut. Das ist der bestehende Testkomfort, nicht ein neuer Weg.
const devPort = await freePort()
const devBase = `http://127.0.0.1:${devPort}`
const devDaemon = startDaemon('dev', {
  ...baseEnv(),
  FACTORY_DATA_DIR: path.join(TMP, 'dev-data'),
  FACTORY_HOST: '0.0.0.0',
  FACTORY_PORT: String(devPort),
  FACTORY_ALLOW_INSECURE_BIND: '1',
})
const devUp = await waitHealth(devBase)
ok('start.development_allows_insecure_bind', devUp && devDaemon.exited === null, `up=${devUp}`)
ok('start.development_warns_loudly', /WARNUNG/.test(devDaemon.log) && /nur fuer Tests/.test(devDaemon.log),
  devDaemon.log.includes('WARNUNG') ? 'Warnung im Log' : 'keine Warnung')

// --- 4. CORS ------------------------------------------------------------
// Entwicklung: der Vite-Server auf einem anderen Port braucht Preflight.
const devOrigin = `http://localhost:${devPort}`
const devPreflight = await call(`${devBase}/api/sessions`, {
  method: 'OPTIONS',
  headers: { Origin: devOrigin, 'Access-Control-Request-Method': 'POST' },
})
ok('cors.development_preflight_answers',
  devPreflight.status === 204 && devPreflight.headers.get('access-control-allow-origin') === devOrigin,
  `status=${devPreflight.status} acao=${devPreflight.headers.get('access-control-allow-origin')}`)
const devGet = await call(`${devBase}/api/health`, { headers: { Origin: devOrigin } })
ok('cors.development_get_carries_header',
  devGet.headers.get('access-control-allow-origin') === devOrigin,
  `acao=${devGet.headers.get('access-control-allow-origin')}`)
const devForeign = await call(`${devBase}/api/health`, { headers: { Origin: 'http://evil.example' } })
ok('cors.foreign_origin_never_echoed', !devForeign.headers.get('access-control-allow-origin'),
  `acao=${devForeign.headers.get('access-control-allow-origin')}`)

// --- 5. Produktion: eigenes Datenverzeichnis, kein CORS, kein Detail ----
const prodPort = await freePort()
const prodBase = `http://127.0.0.1:${prodPort}`
const prodData = path.join(TMP, 'prod-live')
const prodDaemon = startDaemon('prod', {
  ...baseEnv(),
  FACTORY_MODE: 'production',
  FACTORY_DATA_DIR: prodData,
  FACTORY_HOST: '127.0.0.1',
  FACTORY_PORT: String(prodPort),
})
const prodUp = await waitHealth(prodBase)
ok('start.production_serves_health', prodUp, `up=${prodUp}`)
ok('paths.production_db_created_in_given_dir', existsSync(path.join(prodData, 'factory.db')),
  `db=${existsSync(path.join(prodData, 'factory.db'))}`)
// Der laufende Prozess liest wirklich die konfigurierte Datei und nicht einen
// Default, den nur der Test kennt.
const prodHealth = await call(`${prodBase}/api/health`)
ok('paths.production_health_reports_given_db',
  prodHealth.body.db === path.relative(ROOT, path.join(prodData, 'factory.db')),
  `db=${prodHealth.body.db}`)

const prodPreflight = await call(`${prodBase}/api/sessions`, {
  method: 'OPTIONS',
  headers: { Origin: `http://localhost:${prodPort}`, 'Access-Control-Request-Method': 'POST' },
})
const prodGet = await call(`${prodBase}/api/health`, { headers: { Origin: `http://localhost:${prodPort}` } })
ok('cors.production_sends_none',
  !prodGet.headers.get('access-control-allow-origin') && !prodPreflight.headers.get('access-control-allow-origin'),
  `acao=${prodGet.headers.get('access-control-allow-origin')} preflight=${prodPreflight.status}`)

// Ein 4xx bleibt in beiden Modi ein lesbarer Vertrag.
const prodContract = await call(`${prodBase}/api/status?sessionId=gibt-es-nicht`)
ok('errors.production_keeps_4xx_contract',
  prodContract.status === 404 && prodContract.body.error === 'Session unbekannt',
  `status=${prodContract.status} error=${prodContract.body.error}`)

// Ein 5xx ist ein Defekt. Der Weg dahin ist echt und nicht simuliert: die
// Tabelle, die die Route liest, faellt weg. Beide Prozesse laufen mit eigener
// Datei, damit dieselbe Ursache in beiden Modi beobachtbar ist.
const { DatabaseSync } = await import('node:sqlite')
for (const [name, dir] of [['dev', path.join(TMP, 'dev-data')], ['prod', prodData]]) {
  const query = new DatabaseSync(path.join(dir, 'factory.db'))
  try { query.exec('PRAGMA busy_timeout = 5000'); query.exec('DROP TABLE sessions') } catch (error) {
    console.log(`Hinweis: ${name}: ${error.message}`)
  }
  query.close()
}

const devBroken = await call(`${devBase}/api/sessions`)
ok('errors.development_exposes_internal_text',
  devBroken.status === 500 && /no such table/i.test(String(devBroken.body.error)),
  `status=${devBroken.status} error=${String(devBroken.body.error).slice(0, 50)}`)

const prodBroken = await call(`${prodBase}/api/sessions`)
const prodBrokenText = JSON.stringify(prodBroken.body)
ok('errors.production_hides_internal_text',
  prodBroken.status === 500 && prodBroken.body.error === 'Interner Fehler' &&
  prodBroken.body.code === 'internal_error' && !/no such table/i.test(prodBrokenText),
  `status=${prodBroken.status} body=${prodBrokenText.slice(0, 80)}`)
ok('errors.production_logs_the_real_reason',
  /no such table/i.test(prodDaemon.log), prodDaemon.log.includes('no such table') ? 'Grund im Log' : 'Log ohne Grund')
ok('errors.development_keeps_log_quiet',
  !/no such table/i.test(devDaemon.log), /no such table/i.test(devDaemon.log) ? 'auch im Log' : 'nur im Body')

// --- 6. Testhaken --------------------------------------------------------
// `FACTORY_RPM_WINDOW_MS` kuerzt das RPM-Fenster nur im Testmodus. In
// Produktion ist der Haken stumm, sonst wuerde eine Env die Provider-Limits
// real verletzen.
const windowProbe = "const r = await import('./factory/lib/router.mjs');process.stdout.write(String(r.resolveWindowMs({ FACTORY_TEST_MODE: '1', FACTORY_RPM_WINDOW_MS: '1000' })))"
const devWindow = probe(windowProbe, { ...baseEnv(), FACTORY_DATA_DIR: path.join(TMP, 'dev-window') })
ok('hooks.development_honours_test_mode', devWindow.status === 0 && devWindow.stdout.trim() === '1000',
  `window=${devWindow.stdout.trim()}`)
const prodWindow = probe(windowProbe, {
  ...baseEnv(), FACTORY_MODE: 'production', FACTORY_DATA_DIR: path.join(TMP, 'prod-window'),
})
ok('hooks.production_ignores_test_mode', prodWindow.status === 0 && prodWindow.stdout.trim() === '60000',
  `window=${prodWindow.stdout.trim()}`)

// Die Startzeile nennt den Modus. Ohne sie ist der Modus im Betrieb nur eine
// Annahme ueber eine Env, die niemand nachliest.
const pidText = await readFile(path.join(prodData, 'pid.json'), 'utf8').catch(() => '')
ok('start.mode_in_pid_and_log',
  /production/.test(pidText) && /\[production\]/.test(prodDaemon.log),
  pidText.trim().slice(0, 80) || 'keine pid.json')

stopAll()
await sleep(200)
await rm(TMP, { recursive: true, force: true })

if (failed) {
  console.log(`Modus-Pruefungen rot: ${failed}`)
  process.exit(1)
}
console.log('Modus-Pruefungen gruen (Datenort, Fehlerform, CORS, Bindung und Testhaken getrennt)')
