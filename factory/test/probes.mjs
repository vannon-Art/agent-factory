// Sonden fuer Werkzeuge, die ein Host haben kann oder nicht. Eine fehlende
// Umgebung ist ein SKIP mit Beleg, kein FAIL und kein stiller gruener Haken.
//
// Jede Sonde liefert `{ ok, command, detail }`:
//   ok       das Werkzeug ist da UND arbeitet (nicht nur: es existiert)
//   command  was ausgefuehrt wurde, im Klartext
//   detail   das tatsaechliche Ergebnis (Version, Fehlermeldung, fehlende Libs)
//
// Kein Skip ohne Sonde: `verify.mjs` fragt diese Funktionen, bevor es eine Suite
// als uebersprungen zaehlt. Fehlt das Werkzeug nicht, wird auch nichts
// uebersprungen — dann laeuft die Suite und darf rot werden.
import fs from 'node:fs'
import { spawnSync } from 'node:child_process'
import { missingLibs } from '../tools/browser-libs.mjs'

/** `gh` wird aufgerufen, nicht gesucht. */
export function probeGh() {
  const result = spawnSync('gh', ['--version'], { encoding: 'utf8', timeout: 15000 })
  const first = String(result.stdout || '').trim().split('\n')[0] || ''
  if (result.status === 0 && first) return { ok: true, missing: false, command: 'gh --version', detail: first }
  // Nicht startbar heisst: nicht installiert. Ein `gh`, das laeuft und einen
  // Fehler meldet, ist dagegen da und kaputt — das ist kein Skip.
  const notInstalled = Boolean(result.error) || result.signal === 'ENOENT'
  return {
    ok: false,
    missing: notInstalled,
    command: 'gh --version',
    detail: result.error ? `nicht startbar: ${result.error.message}` : `Exit ${result.status}`,
  }
}

/**
 * Chromium wird gestartet, nicht befragt. `chromium --version` antwortet auch
 * dann noch, wenn der Browser wegen fehlender Shared Libraries keinen Kontext
 * aufmacht — die alte Sonde log deshalb und liess den Tiefenlauf hart rot werden.
 *
 * Ausgaenge des Kindprozesses:
 *   0 gestartet, leerer Kontext, geschlossen      -> ok
 *   3 Binary fehlt                                -> fehlt, kein Umgebungsskip
 *   4 Start scheitert, nur Libs fehlen            -> fehlt, Grund benannt
 *   5 Start scheitert aus einem anderen Grund     -> fehlt, aber ein Fehler
 */
export function probeChromium() {
  const script = [
    "import fs from 'node:fs'",
    "import { chromium } from '@playwright/test'",
    "let exe = ''",
    "try { exe = chromium.executablePath() } catch { process.exit(3) }",
    "if (!exe || !fs.existsSync(exe)) process.exit(3)",
    'try {',
    '  const browser = await chromium.launch()',
    '  const page = await browser.newPage()',
    "  await page.setContent('<!doctype html><title>probe</title>')",
    '  await browser.close()',
    '  process.exit(0)',
    '} catch (error) {',
    '  console.log(exe)',
    "  console.error(String((error && error.message) || error).slice(0, 300))",
    '  process.exit(4)',
    '}',
  ].join('\n')
  const probe = spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8', timeout: 60000 })
  if (probe.status === 0) return { ok: true, missing: false, command: 'playwright chromium.launch() + leerer Kontext', detail: 'gestartet' }
  if (probe.status === 3) {
    return { ok: false, missing: true, command: 'playwright chromium.executablePath()', detail: 'Binary fehlt (kein `npm run test:ui:install`)' }
  }
  if (probe.status === 1 && /Cannot find (module|package)/.test(String(probe.stderr || ''))) {
    return { ok: false, missing: true, command: 'import @playwright/test', detail: 'Playwright ist nicht installiert (`npm ci`)' }
  }
  if (probe.status !== 4) {
    // Binary und Modul sind da, der Start scheitert trotzdem: kein Umgebungsfall.
    return { ok: false, missing: false, command: 'playwright chromium.launch()', detail: `Start scheiterte mit Exit ${probe.status}: ${String(probe.stderr || '').trim().split('\n')[0].slice(0, 160)}` }
  }
  // Der Start ist gescheitert. Jetzt zaehlt `ldd`, welche Sonames der Loader
  // nicht aufloest — nicht die Existenz des Binary und nicht die Fehlermeldung
  // von Playwright, die nur "browser has been closed" sagt.
  const exe = String(probe.stdout || '').trim().split('\n').filter(Boolean).pop() || ''
  const missing = exe && fs.existsSync(exe) ? missingLibs([exe]) : []
  const message = String(probe.stderr || '').trim().split('\n')[0] || 'Start fehlgeschlagen'
  return {
    ok: false,
    // Fehlende Systembibliotheken sind eine fehlende Installation, kein
    // kaputter Browser: `npm run test:ui:libs` schliesst die Luecke.
    missing: missing.length > 0,
    command: 'playwright chromium.launch() + leerer Kontext',
    detail: missing.length
      ? `Systembibliotheken fehlen: ${missing.slice(0, 3).join(', ')}${missing.length > 3 ? ', ...' : ''}`
      : `Start fehlgeschlagen: ${message}`,
  }
}

/** POSIX-Signale: die Plattform ist der Beleg, nicht ein Testfehler. */
export function probePosix() {
  const posix = process.platform !== 'win32'
  return { ok: posix, missing: !posix, command: 'process.platform', detail: process.platform }
}

/**
 * Alle Sonden, die eine Suite verlangen kann. `requires` in `suites.mjs` nennt
 * genau einen dieser Schluessel.
 */
export function probes() {
  return {
    gh: probeGh(),
    chromium: probeChromium(),
    posix: probePosix(),
  }
}
