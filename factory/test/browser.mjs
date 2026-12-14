// Ein Browser, ein Ziel. Wer einen Browser startet, nimmt ihn hier.
//
// Das Problem davor: jede Suite startete ihren eigenen Chromium, zeigte auf
// ihre eigene Adresse und pruefte nichts davon. Ein 401 oder ein toter Port
// endete als leere Seite mit gruenem Haken. Dieser Helfer dreht die Reihenfolge
// um — erst beweisen, dass die Adresse ein lebender Daemon mit der L4-Buehne
// ist, dann erst ein Browser.
//
// Quellen fuer URL und Token, in dieser Reihenfolge, nie addiert:
//   1. `FACTORY_URL` (und `FACTORY_TOKEN`) — ausdrueckliche Vorgabe.
//   2. `FACTORY_PREVIEW_URL` — ausdrueckliche Dev-/Preview-Origin. Sie gilt nur,
//      wenn sie sich als vollstaendige Origin beweist (API + Buehne). Es gibt
//      keinen zweiten Pfad zur selben Seite: keine `/index.html`-Anhaengsel.
//   3. Laufender Daemon aus `pid.json` neben der DB — PID lebt und antwortet.
//   4. Eigener Testdaemon auf freiem Port mit eigenem Datenverzeichnis.
//
// Token: die UI sendet keinen, `EventSource` kann keinen Header tragen. Der
// Test schickt den Token per `extraHTTPHeaders` an `fetch`/XHR; der Live-Strom
// bleibt ohne Token. Ein erzwungener Token fuer den eigenen Testdaemon macht
// die Oberflaeche tot, nicht den Test gruen — deshalb startet der Helfer seinen
// Daemon loopback-only und ohne Tokenzwang.
import path from 'node:path'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { applyBrowserLibs, missingLibs } from '../tools/browser-libs.mjs'
import { freePort, startDaemon } from './daemon-fixture.mjs'

// Fehlende Systembibliotheken sind der Grund, warum dieser Start auf einer
// nackten Kiste mit `libglib-2.0.so.0: cannot open shared object file` stirbt.
// `npm run test:ui:libs` legt sie im Baum ab; hier werden sie eingebunden,
// bevor Chromium startet. Ist nichts eingerichtet, aendert sich nichts.
applyBrowserLibs()

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
// Der eine Einstieg. `/` liefert l4.html, `/klassik` ist nur ein Redirect.
const L4_ENTRY = '/ui/l4-boot.js'
const HEALTH_TIMEOUT_MS = 2000
const STATUS_TIMEOUT_MS = 3000
const CLOSE_TIMEOUT_MS = 10000
const WILDCARD_HOSTS = new Set(['0.0.0.0', '::', '[::]', ''])

export class TargetError extends Error {
  constructor(message) {
    super(message)
    this.name = 'TargetError'
  }
}

// Zaehler je Prozess. Ein Browser, der nach close() noch verbunden ist, und ein
// Daemon, der SIGKILL ueberlebt, sind Waisen und machen den Test rot.
const stats = {
  browsers: 0, closed: 0, forced: 0,
  daemons: 0, daemonsStopped: 0, daemonsForced: 0,
}
const open = new Set()

export const browserStats = () => ({ ...stats })

export const headedRequested = () => process.argv.includes('--headed') || process.env.FACTORY_TEST_HEADED === '1'

// Nur die Existenz wird hier geprueft. Ein `--version`-Aufruf ist auf Windows
// keine Laufprobe: `chrome.exe --version` oeffnet ein Fenster und liefert einen
// Fehlercode. Die echte Laufprobe ist der Start in `openBrowser`, und der
// meldet seinen Fehler mit Installationshinweis.
export function requireChromium() {
  let executable = ''
  try {
    executable = chromium.executablePath()
  } catch (error) {
    throw new TargetError(`Playwright-Chromium fehlt (${error.message}). Einmalig \`npm run test:ui:install\` ausfuehren.`)
  }
  if (!existsSync(executable)) {
    throw new TargetError(`Playwright-Chromium fehlt (${executable}). Einmalig \`npm run test:ui:install\` ausfuehren.`)
  }
  return executable
}

const originOf = (value) => {
  const url = new URL(String(value).trim())
  return { origin: `${url.protocol}//${url.host}`, host: url.hostname, port: url.port }
}

// Die Datenwurzel des Daemons: explizit gesetzt gewinnt, sonst `factory/data`.
function dataDirOf(explicit) {
  if (explicit) return path.resolve(ROOT, explicit)
  const fromEnv = String(process.env.FACTORY_DATA_DIR || '').trim()
  if (fromEnv) return path.resolve(ROOT, fromEnv)
  return path.join(ROOT, 'factory', 'data')
}

// Ein laufender Daemon ist auffindbar, ohne zu raten: er schreibt seine PID und
// seinen Port neben die DB. Beides muss stimmen, sonst ist es kein Ziel.
function liveDaemon(dataDir) {
  const file = path.join(dataDir, 'pid.json')
  if (!existsSync(file)) return null
  let info = null
  try {
    info = JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return null
  }
  const pid = Number(info?.pid)
  const port = Number(info?.port)
  if (!Number.isInteger(pid) || pid <= 0 || !Number.isInteger(port) || port <= 0) return null
  let alive = true
  try {
    process.kill(pid, 0)
  } catch (error) {
    alive = error.code === 'EPERM'
  }
  if (!alive) return null
  const host = WILDCARD_HOSTS.has(String(info?.host || '')) ? '127.0.0.1' : String(info.host || '127.0.0.1')
  const formatted = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host
  return { base: `http://${formatted}:${port}`, pid }
}

async function fetchHealth(apiUrl) {
  const started = Date.now()
  let response = null
  try {
    response = await fetch(`${apiUrl}/api/health`, { signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS) })
  } catch (error) {
    return { ok: false, reason: `${error.cause?.code || error.name || 'Netzfehler'}: keine Antwort von ${apiUrl}/api/health`, ms: Date.now() - started }
  }
  const body = await response.json().catch(() => null)
  if (response.status === 401 || response.status === 403) {
    return { ok: false, status: response.status, reason: `${apiUrl}/api/health antwortet HTTP ${response.status}: der Daemon verlangt einen Token (FACTORY_TOKEN). Ein Test ohne Token prueft dort nichts.` }
  }
  if (!response.ok || body?.ok !== true) {
    return { ok: false, status: response.status, reason: `${apiUrl}/api/health antwortet HTTP ${response.status} ohne ok:true`, ms: Date.now() - started }
  }
  return { ok: true, status: response.status, body, ms: Date.now() - started }
}

// Drei Beweise vor dem ersten Klick: lebender Daemon, passender Token, die L4-
// Buehne unter `/`. Jeder Fehlschlag bricht ab, bevor ein Browser startet.
export async function proveTarget({ uiUrl, apiUrl = uiUrl, token = '', suite = 'browser' } = {}) {
  const label = `[${suite}]`
  const health = await fetchHealth(apiUrl)
  if (!health.ok) {
    throw new TargetError(`${label} kein Ziel: ${health.reason}. Abbruch vor dem Browserstart — eine leere Seite ist kein Testfall.`)
  }
  const evidence = [`health ${health.status} in ${health.ms} ms`]

  if (token) {
    let response = null
    try {
      response = await fetch(`${apiUrl}/api/status`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(STATUS_TIMEOUT_MS),
      })
    } catch (error) {
      throw new TargetError(`${label} Token-Probe fehlgeschlagen: ${error.cause?.code || error.name}`)
    }
    if (response.status === 401 || response.status === 403) {
      throw new TargetError(`${label} Token passt nicht zu ${apiUrl}: /api/status antwortet HTTP ${response.status}. FACTORY_TOKEN pruefen.`)
    }
    if (!response.ok) {
      throw new TargetError(`${label} /api/status antwortet HTTP ${response.status} mit gesetztem Token.`)
    }
    evidence.push(`/api/status ${response.status} mit Token`)
  } else {
    evidence.push('Token leer')
  }

  let entry = ''
  try {
    const response = await fetch(`${uiUrl}/`, { redirect: 'follow', signal: AbortSignal.timeout(STATUS_TIMEOUT_MS) })
    entry = await response.text()
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
  } catch (error) {
    throw new TargetError(`${label} ${uiUrl}/ liefert keine Seite (${error.message}). Ohne Einstieg gibt es nichts zu pruefen.`)
  }
  if (!entry.includes(L4_ENTRY)) {
    throw new TargetError(`${label} ${uiUrl}/ ist nicht die L4-Buehne (kein ${L4_ENTRY}). Es gibt genau einen Einstieg; kein zweiter Pfad zur selben Seite.`)
  }
  evidence.push(`/ = ${L4_ENTRY}`)

  return { evidence, health: health.body }
}

// Bewusst EIN Weg zur Adresse. `preview` wird nur genommen, wenn es sich als
// vollstaendige Origin zeigt; sonst ist es ein zweiter Weg und damit verboten.
export async function resolveTarget({ suite = 'browser', dataDir = null, daemonEnv = {}, ownOnly = false } = {}) {
  const env = process.env
  const tokenEnv = String(env.FACTORY_TOKEN || '').trim()
  const dir = dataDirOf(dataDir)

  // Eine Suite mit eigenem Fixture (z.B. eine geseedete Release-Zeile) kann
  // nicht auf einen fremden Daemon zeigen: dann prueft sie eine andere DB. Sie
  // sagt das hier und bricht ab, statt die Adresse still zu uebernehmen.
  if (ownOnly && (env.FACTORY_URL || env.FACTORY_PREVIEW_URL)) {
    throw new TargetError(`[${suite}] eigene Fixture verlangt einen eigenen Daemon; FACTORY_URL und FACTORY_PREVIEW_URL werden hier nicht uebernommen. Beide Variablen entfernen.`)
  }

  const finish = async ({ uiUrl, apiUrl, token, source }) => {
    const proof = await proveTarget({ uiUrl, apiUrl, token, suite })
    const detail = `Ziel ${uiUrl} · Quelle ${source} · Token ${token ? 'gesetzt' : 'leer'} · ${proof.evidence.join(', ')}`
    console.log(`[${suite}] ${detail}`)
    return {
      uiUrl, apiUrl, token, source, detail, health: proof.health,
      stats: browserStats,
      async stop() {},
    }
  }

  if (env.FACTORY_URL) {
    const { origin } = originOf(env.FACTORY_URL)
    return finish({ uiUrl: origin, apiUrl: origin, token: tokenEnv, source: 'env:FACTORY_URL' })
  }

  if (env.FACTORY_PREVIEW_URL) {
    const { origin } = originOf(env.FACTORY_PREVIEW_URL)
    const apiOrigin = env.FACTORY_API_URL ? originOf(env.FACTORY_API_URL).origin : origin
    const health = await fetchHealth(apiOrigin)
    if (!health.ok) {
      throw new TargetError(`[${suite}] Preview ${origin} ist keine vollstaendige Origin: ${health.reason}. Eine Preview ohne API waere ein zweiter Weg zur selben Seite; der Test nimmt sie nicht.`)
    }
    return finish({ uiUrl: origin, apiUrl: apiOrigin, token: tokenEnv, source: 'env:FACTORY_PREVIEW_URL' })
  }

  const live = liveDaemon(dir)
  if (live) {
    try {
      const target = await finish({ uiUrl: live.base, apiUrl: live.base, token: tokenEnv, source: `daemon:pid ${live.pid}` })
      return target
    } catch (error) {
      // Ein gemeldeter, aber kaputter Daemon ist ein Befund, kein Grund still
      // einen zweiten zu starten. Er wird benannt, dann geht der Test weiter.
      console.log(`[${suite}] Daemon aus pid.json (PID ${live.pid}) nicht nutzbar: ${error.message}`)
    }
  }

  const port = await freePort()
  const spawnDir = dataDir ? path.resolve(ROOT, dataDir) : path.join(ROOT, 'factory', 'test', '.browser-target', suite)
  const daemon = await startDaemon({
    root: ROOT,
    dataDir: spawnDir,
    name: 'target',
    port,
    env: {
      FACTORY_WORKERS: '0',
      // Loopback plus Wegwerf-DB: kein Tokenzwang. Die UI kann keinen senden,
      // und ein toter Live-Strom ist kein gruener Test.
      FACTORY_TOKEN: '',
      FACTORY_TOKEN_REQUIRED: '',
      ...daemonEnv,
    },
  })
  stats.daemons += 1
  let stopped = false
  try {
    // `startDaemon` liefert den Lebenszyklus; das Warten auf Health ist ein
    // eigener Schritt und ohne ihn prueft man gegen einen leeren Port.
    await daemon.ready()
    const proof = await proveTarget({ uiUrl: daemon.base, apiUrl: daemon.base, token: '', suite })
    const detail = `Ziel ${daemon.base} · Quelle eigener Testdaemon (Port ${daemon.port}, ${path.relative(ROOT, daemon.dir)}) · Token leer · ${proof.evidence.join(', ')}`
    console.log(`[${suite}] ${detail}`)
    return {
      uiUrl: daemon.base, apiUrl: daemon.base, token: '', source: 'spawned', detail,
      health: proof.health,
      stats: browserStats,
      async stop() {
        if (stopped) return
        stopped = true
        try {
          await daemon.stop()
          stats.daemonsStopped += 1
        } catch (error) {
          stats.daemonsForced += 1
          throw new TargetError(`[${suite}] Testdaemon auf Port ${daemon.port} beendet nicht: ${error.message}`)
        }
      },
    }
  } catch (error) {
    // Der Daemonlog ist der einzige Zeuge, warum ein gerade gestarteter Daemon
    // nicht mehr antwortet. Ohne ihn raet der naechste Leser.
    const log = typeof daemon.log === 'function' ? daemon.log().slice(-800) : ''
    // Testaufbau: Fehler absichtlich ignoriert
    try { await daemon.stop() } catch {}
    throw new TargetError(`${error.message}${log ? ` · Daemonlog: ${log}` : ''}`)
  }
}

// Headless ist Standard. Sichtbar nur auf ausdrueckliche Option — und dann mit
// demselben bewiesenen Ziel und demselben Token.
export async function openBrowser({ uiUrl, apiUrl = uiUrl, token = '', headed = headedRequested(), suite = 'browser', proven = false } = {}) {
  if (!proven) await proveTarget({ uiUrl, apiUrl, token, suite })
  requireChromium()
  let browser = null
  try {
    browser = await chromium.launch({ headless: !headed })
  } catch (error) {
    // Fehlen Systembibliotheken, ist das ein roter Fehler mit Namen und
    // Befehl — kein Skip. Ein UI-Test, der wegen fehlender Umgebung mit 0
    // endet, behauptet eine Pruefung, die nie stattfand.
    const missing = missingLibs([chromium.executablePath()])
    if (missing.length > 0) {
      console.log(`FAIL  ${suite}.chromium — Chromium startet nicht: Systembibliotheken fehlen (${missing.slice(0, 3).join(', ')}${missing.length > 3 ? ', …' : ''}). Einmalig \`npm run test:ui:libs\` ausfuehren.`)
      process.exit(1)
    }
    throw new TargetError(`[${suite}] Chromium startet nicht: ${error.message.split('\n')[0]}. Fehlt der Browser: \`npm run test:ui:install\`; fehlen Bibliotheken: \`npm run test:ui:libs\`.`)
  }
  stats.browsers += 1
  const context = await browser.newContext({
    ...(token ? { extraHTTPHeaders: { Authorization: `Bearer ${token}` } } : {}),
  })
  const handle = {
    browser,
    context,
    uiUrl,
    suite,
    headed,
    closed: false,
    async newPage(viewport = null) {
      const page = await context.newPage()
      if (viewport?.width && viewport?.height) await page.setViewportSize({ width: viewport.width, height: viewport.height })
      return page
    },
    async close() {
      if (handle.closed) return
      handle.closed = true
      open.delete(handle)
      const bounded = (promise) => Promise.race([
        promise.catch(() => {}),
        new Promise((resolve) => setTimeout(resolve, CLOSE_TIMEOUT_MS)),
      ])
      await bounded(context.close())
      await bounded(browser.close())
      if (browser.isConnected()) {
        // Zweiter Versuch; bleibt er haengen, ist es eine Waise und der Test rot.
        stats.forced += 1
        // Testaufbau: Fehler absichtlich ignoriert
        try { await browser.close() } catch {}
      }
      if (browser.isConnected()) {
        throw new TargetError(`[${suite}] Browser bleibt nach close() verbunden — Waise statt Aufraeumen.`)
      }
      stats.closed += 1
    },
  }
  open.add(handle)
  console.log(`[${suite}] Browser: ${headed ? 'sichtbar (--headed)' : 'headless'} · ${uiUrl}`)
  return handle
}

// Notausgang fuer `finally`-Ketten, die mehrere Seiten und Browser fuehren.
export async function closeAll() {
  const failures = []
  for (const handle of [...open]) {
    try { await handle.close() } catch (error) { failures.push(error.message) }
  }
  return failures
}
