// Der benutzte Browserstand ist Teil der Messung, nicht der Maschine.
//
// `npm run test:ui:install` holt Chromium, aber ohne Pinnung sind zwei Laeufe
// auf zwei Rechnern zwei verschiedene Messungen. `factory/test/browser-pin.json`
// nennt den Stand, den dieser Baum erwartet: Playwright-Version,
// Chromium-Revision und die gemeldete Browserversion. Die Datei wird von
// `npm run browser:pin` aus der Installation geschrieben, nicht getippt.
//
// Drei Ausgaenge, keiner still:
//   passt                -> PASS je Zeile
//   weicht ab            -> benannter FAIL mit beiden Zahlen
//   Binary fehlt         -> benannter FAIL, kein Skip (wie `uiBundleFresh`)
//
// Eigenstaendig: `node factory/test/browser-pin.mjs`.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { applyBrowserLibs } from '../tools/browser-libs.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
// Ohne die entpackten Systembibliotheken startet das Binary auf einer nackten
// Kiste nicht; das waere ein kaputter Pin, kein fehlender Browser.
applyBrowserLibs()
const PIN = path.join(ROOT, 'factory', 'test', 'browser-pin.json')
const PLAYWRIGHT = path.join(ROOT, 'node_modules', 'playwright-core', 'package.json')
const BROWSERS = path.join(ROOT, 'node_modules', 'playwright-core', 'browsers.json')

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

const readJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (error) {
    return { __error: error.message }
  }
}

const pin = readJson(PIN)
const pinOk = Boolean(
  pin && !pin.__error &&
  typeof pin.playwright === 'string' && pin.playwright &&
  typeof pin.chromiumRevision === 'string' && pin.chromiumRevision &&
  typeof pin.chromiumVersion === 'string' && pin.chromiumVersion,
)
ok('browserPin.pin_file', pinOk,
  pinOk
    ? `${path.relative(ROOT, PIN)} · playwright ${pin.playwright} · chromium ${pin.chromiumRevision} (${pin.chromiumVersion})`
    : `fehlt oder unvollstaendig (${pin?.__error || 'playwright/chromiumRevision/chromiumVersion'}) — npm run browser:pin`)

const playwrightPkg = readJson(PLAYWRIGHT)
const installedPlaywright = playwrightPkg?.version || 'fehlt'
ok('browserPin.playwright',
  pinOk && installedPlaywright === pin.playwright,
  `installiert ${installedPlaywright} · gepinnt ${pinOk ? pin.playwright : '—'}${installedPlaywright === 'fehlt' ? ' — npm ci' : ''}`)

const browsers = readJson(BROWSERS)
const chromiumEntry = Array.isArray(browsers?.browsers)
  ? browsers.browsers.find((entry) => entry.name === 'chromium')
  : null
const installedRevision = chromiumEntry ? String(chromiumEntry.revision) : 'fehlt'
ok('browserPin.revision',
  pinOk && installedRevision === pin.chromiumRevision,
  `installiert ${installedRevision} · gepinnt ${pinOk ? pin.chromiumRevision : '—'}`)

// Erst der Pfad, dann der Start: ein fehlendes Binary ist ein benannter FAIL
// und kein Grund, die uebrigen Zeilen zu ueberspringen.
let executable = ''
let launchError = ''
try {
  const { chromium } = await import('@playwright/test')
  executable = chromium.executablePath()
} catch (error) {
  launchError = error.message
}
const binaryOk = Boolean(executable) && fs.existsSync(executable)
ok('browserPin.binary', binaryOk,
  binaryOk ? executable : (launchError || `Binary fehlt (${executable || 'kein Pfad'}) — npm run test:ui:install`))

let browserVersion = ''
if (binaryOk) {
  try {
    const { chromium } = await import('@playwright/test')
    const browser = await chromium.launch()
    browserVersion = browser.version()
    await browser.close()
  } catch (error) {
    launchError = error.message
  }
}
ok('browserPin.browser_version',
  Boolean(browserVersion) && pinOk && browserVersion === pin.chromiumVersion,
  browserVersion
    ? `gestartet ${browserVersion} · gepinnt ${pinOk ? pin.chromiumVersion : '—'}`
    : `kein Start: ${launchError || 'Binary fehlt'}`)

if (failed) {
  console.log(`Browser-Pin rot: ${failed} FAIL`)
  process.exit(1)
}
console.log('Browser-Pin gruen')
