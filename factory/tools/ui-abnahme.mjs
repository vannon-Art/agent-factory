#!/usr/bin/env node
// Kritische Abnahme der Oberflaeche, mit Protokoll statt Erinnerung.
//
// Zwei Laeufe, ein Werkzeug:
//   --block-api   Erste Sicht ohne API. Jeder `/api/**`-Aufruf wird vor dem
//                 Netz abgebrochen; die Menues muessen trotzdem bedienbar sein.
//   ohne Flag     Live-Sicht gegen den laufenden Daemon.
//
// Jeder Schritt schreibt eine Zeile nach `<out>/abnahme.jsonl` (Debug-Log) und
// einen Screenshot nach `<out>/screens/`. Der Bericht `<out>/bericht.json`
// nennt den Arbeitsbaum der Factory als Pfad und als file:-Link, damit der
// Endbericht nicht auf ein blosses „lief“ zeigt.
//
// Aufruf:
//   node factory/tools/ui-abnahme.mjs --block-api
//   node factory/tools/ui-abnahme.mjs --url http://127.0.0.1:7717
//   node factory/tools/ui-abnahme.mjs --headed --out artifacts/abnahme-live
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from '@playwright/test'
import { applyBrowserLibs } from './browser-libs.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const args = process.argv.slice(2)
const option = (name, fallback) => {
  const index = args.indexOf(name)
  return index > -1 && args[index + 1] ? args[index + 1] : fallback
}
const flag = (name) => args.includes(name)

const URL_BASE = option('--url', 'http://127.0.0.1:7717')
const STAMP = new Date().toISOString().replace(/[:.]/g, '-')
const OUT = path.resolve(ROOT, option('--out', path.join('artifacts', 'abnahme-' + STAMP)))
const BLOCK_API = flag('--block-api')
const HEADED = flag('--headed')
const VIEWPORT = { width: 1440, height: 900 }
const TABS = ['Chat', 'Quests', 'Figuren', 'Fusion', 'Forum']

fs.mkdirSync(path.join(OUT, 'screens'), { recursive: true })
const LOG_FILE = path.join(OUT, 'abnahme.jsonl')
const log = (type, data = {}) => {
  fs.appendFileSync(LOG_FILE, JSON.stringify({ at: new Date().toISOString(), type, ...data }) + '\n')
}
const fail = (message) => {
  log('fatal', { message })
  console.error('[ui-abnahme] ' + message)
  process.exit(1)
}

// Der Arbeitsbaum, in dem dieser Prozess laeuft. Kein geratener Pfad.
let factoryWorktree = ROOT
try {
  factoryWorktree = execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: ROOT, encoding: 'utf8' }).trim()
} catch {
  // Kein Git-Baum: ROOT bleibt der belegte Pfad.
}

// Der Baum, aus dem der laufende Daemon gestartet wurde (Linux: /proc).
function daemonInfo() {
  try {
    const pidFile = path.join(factoryWorktree, 'factory', 'data', 'pid.json')
    if (!fs.existsSync(pidFile)) return null
    const pid = JSON.parse(fs.readFileSync(pidFile, 'utf8'))
    let cwd = null
    try { cwd = fs.readlinkSync(`/proc/${pid.pid}/cwd`) } catch { /* Windows/kein proc: Pfad unbekannt */ }
    return { ...pid, cwd }
  } catch {
    return null
  }
}

const report = {
  startedAt: new Date().toISOString(),
  url: URL_BASE,
  mode: BLOCK_API ? 'ohne-api' : 'live',
  viewport: VIEWPORT,
  factoryWorktree,
  factoryWorktreeLink: pathToFileURL(factoryWorktree).href,
  daemon: daemonInfo(),
  log: LOG_FILE,
  steps: [],
  api: { attempted: 0, completed: 0, blocked: 0, failed: 0, rows: [] },
  consoleErrors: [],
  pageErrors: [],
  screenshots: [],
  ok: false,
}

applyBrowserLibs()

let browser
try {
  browser = await chromium.launch({ headless: !HEADED })
} catch (error) {
  fail('Chromium startet nicht: ' + String(error.message).split('\n')[0] + ' — `npm run test:ui:install` und `npm run test:ui:libs` pruefen.')
}
const context = await browser.newContext({ viewport: VIEWPORT, reducedMotion: 'no-preference' })
// Kein Service-Worker-Cache: jede Sicht soll den aktuellen Stand zeigen.
await context.addInitScript(() => { try { localStorage.clear() } catch { /* privater Modus */ } })
const page = await context.newPage()

// Jeder API-Aufruf wird protokolliert. Im No-API-Lauf bricht die Route ihn ab,
// bevor ein Paket das Netz erreicht.
await page.route('**/api/**', async (route) => {
  const entry = { url: route.request().url(), method: route.request().method(), at: new Date().toISOString() }
  report.api.attempted += 1
  if (BLOCK_API) {
    entry.blocked = true
    report.api.blocked += 1
    report.api.rows.push(entry)
    log('api.blocked', entry)
    await route.abort('blockedbyclient')
    return
  }
  try {
    const response = await route.fetch()
    entry.status = response.status()
    report.api.completed += 1
    if (response.status() >= 400) report.api.failed += 1
    report.api.rows.push(entry)
    log('api.response', entry)
    await route.fulfill({ response })
  } catch (error) {
    entry.error = String(error.message).slice(0, 200)
    report.api.failed += 1
    report.api.rows.push(entry)
    log('api.error', entry)
    await route.abort('failed')
  }
})

page.on('console', (message) => {
  if (message.type() !== 'error') return
  const text = message.text()
  // Im No-API-Lauf sind abgebrochene Fetches erwartet und stehen schon im
  // API-Protokoll. Alles andere ist ein Befund.
  const expected = BLOCK_API && /Failed to load resource|ERR_FAILED|ERR_BLOCKED_BY_CLIENT/i.test(text)
  const row = { text: text.slice(0, 500), expected }
  report.consoleErrors.push(row)
  log('console.error', row)
})
page.on('pageerror', (error) => {
  report.pageErrors.push({ message: String(error.message).slice(0, 500) })
  log('page.error', { message: String(error.message).slice(0, 500) })
})

async function shot(name) {
  const file = path.join(OUT, 'screens', name + '.png')
  await page.screenshot({ path: file, fullPage: true })
  const relative = path.relative(ROOT, file)
  report.screenshots.push(relative)
  log('screenshot', { name, file: relative })
  return relative
}

async function step(name, action) {
  const started = Date.now()
  const row = { name, ok: false, ms: 0, screenshot: null, note: '' }
  try {
    const note = await action()
    row.ok = true
    if (note) row.note = String(note)
  } catch (error) {
    row.note = String(error.message).split('\n')[0].slice(0, 300)
    log('step.error', { name, note: row.note })
  }
  row.ms = Date.now() - started
  row.screenshot = await shot(String(report.steps.length + 1).padStart(2, '0') + '-' + name).catch(() => null)
  report.steps.push(row)
  log('step', row)
  return row
}

const visibleCount = async (selector) => page.locator(selector).count()

// 1. Erste Sicht: die Seite muss ohne API antworten und die Marke zeigen.
await step('seite-laden', async () => {
  const response = await page.goto(URL_BASE + '/', { waitUntil: 'domcontentloaded', timeout: 20000 })
  if (!response || !response.ok()) throw new Error('HTTP ' + (response ? response.status() : 'keine Antwort'))
  await page.waitForSelector('.n-app', { timeout: 15000 })
  const brand = await page.locator('.n-mark').first().textContent()
  return 'HTTP ' + response.status() + ' · Marke ' + String(brand || '').trim()
})

// 2. Jede Ansicht einmal oeffnen. Ein leerer Hauptbereich ist ein Befund.
for (const label of TABS) {
  await step('tab-' + label.toLowerCase(), async () => {
    const tab = page.locator('.n-nav .n-tab', { hasText: label }).first()
    if (await tab.count() === 0) throw new Error('Tab ' + label + ' fehlt')
    await tab.click()
    await page.waitForTimeout(450)
    const main = page.locator('main.n-main')
    const box = await main.boundingBox()
    if (!box || box.height < 120) throw new Error('Hauptbereich zu klein: ' + JSON.stringify(box))
    const text = (await main.innerText()).trim()
    if (!text) throw new Error('Hauptbereich leer')
    return text.split('\n').slice(0, 3).join(' / ').slice(0, 160)
  })
}

// 3. Technik-Schrank: Treffer pruefen, oeffnen, schliessen. Der Knopf muss an
// seiner Mitte auch wirklich der Knopf sein — nicht ein Chip darueber.
await step('technik', async () => {
  const toggle = page.locator('.n-tech-toggle').first()
  const hit = await toggle.evaluate((node) => {
    const box = node.getBoundingClientRect()
    const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
    return { self: top === node || node.contains(top), width: Math.round(box.width), tag: top?.tagName, cls: String(top?.className || '') }
  })
  if (!hit.self) throw new Error('Technik-Knopf verdeckt von ' + hit.tag + '.' + hit.cls + ' (' + hit.width + ' px breit)')
  await toggle.click({ timeout: 5000 })
  await page.waitForSelector('.n-tech', { timeout: 3000 })
  // Der Beleg muss den offenen Schrank zeigen, nicht die Ansicht danach.
  await shot('technik-offen')
  await page.locator('.n-tech-head button').click({ timeout: 5000 })
  await page.waitForSelector('.n-tech', { state: 'detached', timeout: 3000 })
  return 'treffbar (' + hit.width + ' px), geoeffnet und geschlossen'
})

// 4. Chat bleibt der Eingang: ein Eingabefeld, ein Sendeknopf.
await step('chat-eingang', async () => {
  const chatTab = page.locator('.n-nav .n-tab', { hasText: 'Chat' }).first()
  await chatTab.click()
  await page.waitForTimeout(350)
  const fields = await visibleCount('.n-panel-col textarea, .n-panel-col input[type="text"]')
  if (!fields) throw new Error('Kein Eingabefeld im Chat')
  return fields + ' Eingabefeld(er)'
})

// 5. Kein waagerechter Ueberlauf bei 1440 px.
await step('layout-ohne-ueberlauf', async () => {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  if (overflow > 1) throw new Error('Waagerechter Ueberlauf: ' + overflow + ' px')
  return 'kein Ueberlauf'
})

report.finishedAt = new Date().toISOString()
const failedSteps = report.steps.filter((row) => !row.ok)
const unexpectedConsole = report.consoleErrors.filter((row) => !row.expected)
report.ok = failedSteps.length === 0 && report.pageErrors.length === 0 && unexpectedConsole.length === 0
report.summary = {
  steps: report.steps.length,
  failed: failedSteps.length,
  pageErrors: report.pageErrors.length,
  consoleErrors: report.consoleErrors.length,
  unexpectedConsole: unexpectedConsole.length,
  apiAttempted: report.api.attempted,
  apiCompleted: report.api.completed,
  screenshots: report.screenshots.length,
}

fs.writeFileSync(path.join(OUT, 'bericht.json'), JSON.stringify(report, null, 2) + '\n')
log('bericht', { ok: report.ok, summary: report.summary, out: OUT })

await context.close()
await browser.close()

console.log(JSON.stringify({
  ok: report.ok,
  mode: report.mode,
  out: path.relative(ROOT, OUT),
  factoryWorktree,
  summary: report.summary,
  failed: failedSteps.map((row) => row.name + ': ' + row.note),
  unexpectedConsole: unexpectedConsole.map((row) => row.text).slice(0, 5),
}, null, 2))
process.exit(report.ok ? 0 : 1)
