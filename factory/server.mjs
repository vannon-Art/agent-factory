// Daemon: HTTP-API, Live-Stream und Web-Oberflaeche. Der Modus kommt aus
// shared/runtime-mode.mjs; hier stehen nur Bootstrap, Auth-Gates, CORS,
// Fehlerform und die Reihenfolge der Routengruppen. Der Router liegt in
// server/: shared.mjs (Bindung, Token, Same-Origin), static.mjs (Assets)
// und routes/{system,agents,flow,github}.mjs.
import http from 'node:http'
import { writeFile, unlink } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { ROOT } from './lib/store.mjs'
import { init, shutdown, enqueue, job } from './lib/orchestrator.mjs'
import { trace, bus } from './lib/trace.mjs'
import { syncCapabilityRegistry } from './lib/capability-store.mjs'
import { purgeExpiredSessions, listSessions } from './lib/session-repo.mjs'
import { json, statusFor } from './lib/http.mjs'
import {
  corsFor, errorPayload, isInternalPayload, isProduction, MODE, bindHint,
} from './shared/runtime-mode.mjs'
import {
  PORT, PORT_SOURCE, HOST, TOKEN, EXPOSED_BIND, ALLOW_INSECURE_BIND,
  pidFile, dbLabel, requireToken, requireSameOrigin, requireTrustedHost,
} from './server/shared.mjs'
import { serveStatic } from './server/static.mjs'
import { systemRoutes } from './server/routes/system.mjs'
import { agentRoutes } from './server/routes/agents.mjs'
import { flowRoutes } from './server/routes/flow.mjs'
import { githubRoutes } from './server/routes/github.mjs'
import { isDebugEnabled, buildDebugReport } from './lib/debug-status.mjs'
import { createDebugRecorder } from './lib/debug/recorder.mjs'
import { readDebugConfig } from './lib/debug/config.mjs'
import { createDebugHandler } from './server/routes/debug.mjs'
import { createBenchmarkRunner } from './lib/debug/benchmark.mjs'
import { DEBUG_PAGE } from './server/debug-page.mjs'
import { providerStatus } from './lib/providers.mjs'

// --debug-ui ist die Startalternative zu FACTORY_DEBUG=1 in der Umgebung:
// dieselbe Developer-Option, nur am Kommando gesetzt. Die Gates lesen die
// Umgebung erst zur Laufzeit (isDebugEnabled/readDebugConfig), deshalb
// steht das Setzen hier oben und nicht in den Importen.
if (process.argv.includes('--debug-ui')) process.env.FACTORY_DEBUG = '1'

// Der Heartbeat läuft nur, solange ein Manager arbeitet. Ein Daemon ohne Job
// würde abgelaufene Archive sonst bis zum nächsten Neustart behalten. Der
// stündliche Sweep ist die unabhängige Lebenszyklus-Uhr; der Start räumt
// zusätzlich sofort auf. Lesen der Session-Liste bleibt ohne Nebenwirkung.
const ARCHIVE_SWEEP_MS = 60 * 60 * 1000
let archiveSweep = null
let debugHandler = null
let debugRecorder = null

async function sweepArchives(reason) {
  try {
    return purgeExpiredSessions()
  } catch (error) {
    await trace('session.purge_error', { error: error.message, reason }).catch(() => {})
    return []
  }
}

async function handle(req, res) {
  const url = new URL(req.url, `http://${HOST}:${PORT}`)
  const route = url.pathname

  // Eine Wand, keine Liste. Auf einer exponierten Bindung gilt der Token fuer
  // JEDE /api-Route. Vorher schuetzte eine Aufzaehlung einzelner Leserouten;
  // zwoelf Tueren standen offen (status, missions, releases, patches,
  // providers, workspaces, board, routing, model-scores, capabilities, agents,
  // runs). Eine Liste, die man ergaenzen muss, ist eine Liste, die man
  // vergisst. Lesen ist nicht harmlos: Missionen tragen Ziele, Releases Diff
  // und Evidenz, Workspaces Dateisystem-Wurzeln.
  // Zwei Ausnahmen: /api/health (Healthcheck, Start-Warten) und der
  // GitHub-OAuth-Callback (Browser-Redirect, kann keinen Header setzen; auf
  // Loopback ohnehin frei). `requireToken` ist auf Loopback ein No-op.
  const mutating = req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS'
  const publicApi = route === '/api/health' || route === '/api/github/oauth/callback'
  if (route.startsWith('/api/') && !publicApi) {
    // Zuerst der Name, dann der Ausweis: ein fremder Host-Header ist auch mit
    // gueltigem Token kein Grund, Daten zu lesen (Missionsziele,
    // Release-Diff, Workspace-Wurzeln).
    requireTrustedHost(req)
    requireToken(req)
    // Der Origin-Guard bleibt als zweite Wand fuer alles, was schreibt.
    if (mutating) requireSameOrigin(req)
  }

  const ctx = { req, res, url, route }
  if (await serveStatic(ctx)) return
  // Debug-Seite + Debug-API auf dem Daemon-Port: kein zweiter Listener.
  // Die Seite gibt es nur mit aktiver Debug-Option; die API-Routen gatet
  // der Handler selbst (FACTORY_DEBUG) — und beide stehen hinter der
  // Token-Wand oben. Exponierte Bindung ohne Token bekommt die Seite nicht.
  if (route === '/debug' && req.method === 'GET' && isDebugEnabled() && !(EXPOSED_BIND && !TOKEN)) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(DEBUG_PAGE)
    return
  }
  if (debugHandler && await debugHandler(ctx)) return
  if (await systemRoutes(ctx)) return
  if (await agentRoutes(ctx)) return
  if (await flowRoutes(ctx)) return
  if (await githubRoutes(ctx)) return

  json(res, 404, { error: 'Route unbekannt', code: 'not_found', route, nextAction: 'Route pruefen' })
}

async function healthy() {
  try {
    const res = await fetch(`http://${HOST}:${PORT}/api/health`, { signal: AbortSignal.timeout(800) })
    return res.ok
  } catch {
    return false
  }
}

async function ensure() {
  if (await healthy()) {
    console.log(`DAEMON laeuft bereits auf http://${HOST}:${PORT}`)
    return 0
  }
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), '--daemon'], {
    detached: true,
    stdio: 'ignore',
    env: { ...process.env },
    cwd: ROOT,
  })
  child.unref()
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 250))
    if (await healthy()) {
      console.log(`DAEMON gestartet auf http://${HOST}:${PORT} (pid ${child.pid})`)
      return 0
    }
  }
  console.error('DAEMON startet nicht. Vordergrund starten: node factory/server.mjs')
  return 1
}

if (process.argv.includes('--ensure')) {
  process.exit(await ensure())
}

// Fail-closed, und zwar vor der Arbeit: die Bindungsentscheidung haengt an
// zwei Umgebungsvariablen, nicht an der Datenbank. Vorher stand sie nach
// `init()` — ein falsch exponiertes System legte erst die DB an, las Rollen und
// setzte Agenten, bevor es sich verweigerte (kalt gemessen: 13–22 s auf einem
// OneDrive-Baum). Ein Guard, der spaeter greift als die Arbeit, die er
// verhindern soll, ist keiner.
if (EXPOSED_BIND && !TOKEN && !ALLOW_INSECURE_BIND) {
  console.error(
    `factory: Bindung ${HOST}:${PORT} ist nicht Loopback und FACTORY_TOKEN fehlt — Start verweigert. `
    + `Setze FACTORY_TOKEN (Bearer/x-factory-token) ${bindHint()}`,
  )
  process.exit(1)
}
if (EXPOSED_BIND && !TOKEN && ALLOW_INSECURE_BIND) {
  console.warn(`factory: WARNUNG ${HOST}:${PORT} ohne Token (FACTORY_ALLOW_INSECURE_BIND=1) — nur fuer Tests.`)
}

// Der Daemon lauscht, bevor er warm wird. Vorher war der Port 13–22 s lang
// geschlossen (Modulimport, Schema, Migration, `init()` auf langsamem
// Dateisystem) — von aussen sah das aus wie "legt die DB an und lauscht nicht".
// Bis `ready` gilt: `/api/health` antwortet 503 mit `state: booting`, jede
// andere Route 503 `booting`. Erst danach laeuft `handle()` unveraendert.
// Letzte Wand gegen einen Daemon-Tod aus dem Nichts: eine unbehandelte
// Ablehnung ausserhalb eines Jobs (Timer, Welle, Stream) darf den Prozess
// nicht beenden. Sie wird sichtbar geloggt (stderr landet im Daemon-Log der
// Tests und im Service-Log) UND als Trace-Ereignis (`daemon.unhandled_rejection`):
// stderr allein war fuer die Buehne unsichtbar (Audit). Der betroffene Pfad
// meldet seinen Fehler selbst im Trace. Job-Fehler laufen ueber
// `recoverOrFail` und sind davon unberuehrt.
process.on('unhandledRejection', (error) => {
  console.error('factory: unhandledRejection (Daemon bleibt am Leben):', error?.stack || error)
  void trace('daemon.unhandled_rejection', {
    fehler: String(error?.message || error).slice(0, 500),
  }).catch(() => {})
})

let ready = false
const boot = (async () => {
  await init()
  // Die Archivfrist ist persistiert; dieser Lauf setzt sie beim Start durch, nicht
  // erst beim Oeffnen der Liste. Ein Fehler blockiert den Daemon nicht.
  await sweepArchives('startup')
  archiveSweep = setInterval(() => { void sweepArchives('interval') }, ARCHIVE_SWEEP_MS)
  archiveSweep.unref?.()
  // Bootstrap gehoert in die Startkette (Audit): eine frische DB bekommt
  // Katalog, Cast, Gilde und Team beim ersten Start, statt leer zu bleiben,
  // bis jemand `npm run bootstrap` findet. Idempotent; Fehler blockieren nicht.
  try {
    const { ensureBootstrap } = await import('./tools/bootstrap.mjs')
    const seeded = ensureBootstrap()
    if (seeded.skipped) await trace('bootstrap.skipped', { grund: seeded.skipped })
    else if (seeded.catalogCreated?.length || !seeded.ok) {
      await trace('bootstrap.done', {
        katalogNeu: seeded.catalogCreated?.length || 0,
        personas: seeded.cast?.personas || 0,
        gildeAktiv: seeded.guild?.active || 0,
        team: seeded.guild?.team || 0,
        vollstaendig: seeded.ok,
      })
    }
  } catch (error) {
    await trace('bootstrap.error', { fehler: error.message })
  }
  // Der persistente Capability-Snapshot wird beim Start aus den versionierten
  // Provider-Profilen aktualisiert. Fehler blockieren den Daemon nicht: die
  // Laufzeitaufloesung in providers.mjs hat ohnehin konservative Defaults.
  try {
    const capabilities = syncCapabilityRegistry()
    await trace('capabilities.sync', { rows: capabilities.length })
  } catch (error) {
    await trace('capabilities.sync_error', { error: error.message })
  }
  ready = true
})()
boot.catch(async (error) => {
  // Ein gescheiterter Start ist ein Exit, kein halber Daemon: sonst bleibt der
  // Port offen, jede Anfrage antwortet 503, und niemand sieht die Ursache.
  await trace('daemon.boot_error', { error: error.message }).catch(() => {})
  console.error(`factory: Start fehlgeschlagen: ${error.message}`)
  process.exit(1)
})

const server = http.createServer((req, res) => {
  // CORS nur in Entwicklung (runtime-mode.mjs); Produktion antwortet hier nicht.
  const cors = corsFor(req.headers.origin)
  if (cors) for (const [name, value] of Object.entries(cors)) res.setHeader(name, value)
  if (cors && req.method === 'OPTIONS') { res.writeHead(204).end(); return }
  if (!ready) {
    // Der Port ist offen, die Arbeit nicht. Der Statuscode sagt genau das:
    // 503 heisst "noch nicht", nicht "kaputt" — jeder Wartende fragt weiter.
    const bootingRoute = new URL(req.url, 'http://localhost').pathname
    if (bootingRoute === '/api/health') { json(res, 503, { ok: false, state: 'booting' }); return }
    json(res, 503, { error: 'Daemon startet noch', code: 'booting', route: bootingRoute })
    return
  }
  handle(req, res).catch((error) => {
    const code = statusFor(error)
    // 4xx ist Vertrag und bleibt lesbar; 5xx verliert in Produktion den Text.
    const payload = errorPayload(error, code)
    if (!isInternalPayload(payload) && error.feld) payload.feld = error.feld
    // Additiv: kennt der Fehler die naechste Aktion, reist sie mit; nichts wird umbenannt.
    const nextAction = error.nextAction || (error.feld ? `Feld "${error.feld}" korrigieren` : error.code === 'not_found' ? 'ID oder Route pruefen' : null)
    if (nextAction && !isInternalPayload(payload)) payload.nextAction = nextAction
    // Produktion: der echte Grund steht im Log, nicht in der Antwort.
    if (isInternalPayload(payload)) console.error(`factory: ${req.method} ${req.url} -> 500 ${error.message}`)
    json(res, code, payload)
  })
})

// Node schliesst eine ungenutzte Keep-Alive-Verbindung nach 5 s. Jeder Client,
// der laenger als 5 s zwischen zwei Aufrufen wartet (langsamer Host, langer
// Job), greift dann auf einen Socket, den der Server schon abgebaut hat, und
// bekommt `fetch failed`/ECONNRESET statt einer Antwort. 65 s ist der Wert, den
// Node fuer hinter Proxies empfiehlt; die Verbindung lebt laenger als jedes
// plausible Client-Intervall und der Server baut sie geordnet ab.
server.keepAliveTimeout = 65000
server.headersTimeout = 66000
server.listen(PORT, HOST, async () => {
  await writeFile(pidFile(), `${JSON.stringify({ pid: process.pid, port: PORT, host: HOST, mode: MODE, seit: new Date().toISOString() })}\n`, 'utf8')
  await trace('http.listen', { host: HOST, port: PORT, portSource: PORT_SOURCE, mode: MODE, db: dbLabel() })
  console.log(`factory daemon [${MODE}]: http://${HOST}:${PORT}  db=${dbLabel()}${isProduction ? '' : '  (Entwicklung)'}`)
  if (isDebugEnabled()) {
    try {
      const recorder = createDebugRecorder({ config: readDebugConfig() })
      debugRecorder = recorder
      recorder.attach(bus)
      // Debug auf dem Daemon-Host selbst: Handler haengt im Haupt-Router
      // (siehe handle), kein zweiter Listener daneben. Ein Port, eine
      // Token-Wand, keine Doppelinstanz.
      const benchmarkRunner = createBenchmarkRunner({
        // Debug-Benchmark ohne vorregistrierten Lauf: echtes Issue rein,
        // Factory-Job raus — die Factory hat keine vorgegebene Aufgabe.
        startIssueJob: (issue) => enqueue({
          role: 'editor',
          repo: `${issue.owner}/${issue.repo}`,
          task: `GitHub-Issue ${issue.url} (${issue.key}) im Repo ${issue.owner}/${issue.repo} loesen: Lies das Issue zuerst mit dem Werkzeug github_issue, lies dann die betroffenen Dateien im Klon, setze die Aenderung nach den Konventionen des Repos um, ergaenze Tests und fuehre die Tests des Repos aus. Ergebnis ist der Diff auf dem Factory-Branch des Klons; keine Veroeffentlichung, kein Push.`,
        }),
        loadJob: async (id) => job(id),
      })
      debugHandler = createDebugHandler({
        recorder,
        token: TOKEN,
        benchmarkRunner,
        getSnapshot: () => buildDebugReport({
          providers: providerStatus(),
          counts: { sessions: listSessions().length },
        }),
      })
      await trace('debug.listen', { port: PORT, host: HOST, via: 'daemon-port' })
      console.log(`factory debug: http://${HOST}:${PORT}/debug (FACTORY_DEBUG)`)
    } catch (error) {
      console.error(`factory debug startet nicht: ${error.message}`)
      await trace('debug.listen_error', { error: error.message }).catch(() => {})
    }
  }
})

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, async () => {
    // Harter Deckel unabhaengig von offenen SSE-Verbindungen: ein haengender
    // Debug-Listener darf den Daemon-Shutdown nicht blockieren.
    setTimeout(() => process.exit(0), 1500).unref()
    if (archiveSweep) clearInterval(archiveSweep)
    await unlink(pidFile()).catch(() => {})
    try { debugRecorder?.detach() } catch { /* Shutdown darf nicht haengen */ }
    await shutdown().catch(() => {})
    // SSE-Streams halten server.close() sonst offen.
    server.closeAllConnections?.()
    server.close(() => process.exit(0))
  })
}
