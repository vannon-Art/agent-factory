// Den benutzten Browserstand aus der Installation schreiben, nicht behaupten.
//
// Quelle ist `node_modules/playwright-core`: die installierte Playwright-Version,
// die Chromium-Revision aus `browsers.json` und die dazu gemeldete
// Browserversion. Der Start beweist, dass die Revision wirklich da ist; ohne
// Binary wird nichts geschrieben (ein Pin auf einen fehlenden Browser waere
// eine Behauptung).
//
// Aufruf: `npm run browser:pin`.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { applyBrowserLibs } from './browser-libs.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
applyBrowserLibs()
const PIN = path.join(ROOT, 'factory', 'test', 'browser-pin.json')
const PLAYWRIGHT = path.join(ROOT, 'node_modules', 'playwright-core', 'package.json')
const BROWSERS = path.join(ROOT, 'node_modules', 'playwright-core', 'browsers.json')

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))

let playwright = ''
let revision = ''
let browserVersion = ''
let started = ''
try {
  playwright = readJson(PLAYWRIGHT).version
  const entry = readJson(BROWSERS).browsers.find((item) => item.name === 'chromium')
  if (!entry) throw new Error('chromium fehlt in browsers.json')
  revision = String(entry.revision)
  browserVersion = String(entry.browserVersion || '')
  const { chromium } = await import('@playwright/test')
  const executable = chromium.executablePath()
  if (!executable || !fs.existsSync(executable)) throw new Error(`Binary fehlt: ${executable || 'kein Pfad'} — npm run test:ui:install`)
  const browser = await chromium.launch()
  started = browser.version()
  await browser.close()
} catch (error) {
  console.error(`browser:pin — nichts geschrieben: ${error.message}`)
  process.exit(1)
}

if (started !== browserVersion) {
  console.error(`browser:pin — nichts geschrieben: browsers.json nennt ${browserVersion}, gestartet ist ${started}`)
  process.exit(1)
}

const now = new Date()
const stamp = `${String(now.getDate()).padStart(2, '0')}.${String(now.getMonth() + 1).padStart(2, '0')}.${now.getFullYear()}`
const pin = {
  playwright,
  chromiumRevision: revision,
  chromiumVersion: started,
  recordedAt: now.toISOString().slice(0, 10),
  source: `node_modules/playwright-core ${playwright} + npm run test:ui:install, Startprobe am ${stamp}`,
}
fs.writeFileSync(PIN, `${JSON.stringify(pin, null, 2)}\n`)
console.log(`WRITE factory/test/browser-pin.json — playwright ${playwright}, chromium ${revision} (${started})`)
