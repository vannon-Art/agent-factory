// Beweis am laufenden Spiel: echte Chromium-Instanz, zwei Breiten, Konsole.
//
// Aufruf: `node factory/test/dice-shots.mjs --file <index.html> --out <dir>`
//
// Der Screenshot ist der Beleg, nicht die Zusammenfassung: fehlt er, ist der
// Lauf nicht passiert. Ein Seitenfehler (pageerror) macht den Lauf rot, weil
// eine leere oder kaputte Seite kein bestandener Test ist.
import path from 'node:path'
import { mkdir, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { existsSync } from 'node:fs'
import { chromium } from 'playwright'

const args = process.argv.slice(2)
const argOf = (name, fallback) => {
  const at = args.indexOf(name)
  return at >= 0 && args[at + 1] ? args[at + 1] : fallback
}
const FILE = path.resolve(argOf('--file', 'factory/workspaces/tmp/dice/index.html'))
const OUT = path.resolve(argOf('--out', 'artifacts/dice-mission'))
const VIEWS = [
  { name: 'desktop-1440', width: 1440, height: 900 },
  { name: 'mobil-390', width: 390, height: 844 },
]

// Die Browser-Bibliotheken liegen im Baum (`npm run test:ui:libs`), nicht im
// System. Ohne diese zwei Variablen startet Chromium nicht.
const LIBS = path.join(process.cwd(), 'factory', 'test', '.browser-libs')
if (existsSync(path.join(LIBS, 'root'))) {
  const root = path.join(LIBS, 'root')
  process.env.LD_LIBRARY_PATH = [path.join(root, 'usr/lib/x86_64-linux-gnu'), path.join(root, 'usr/lib'), process.env.LD_LIBRARY_PATH].filter(Boolean).join(':')
  if (existsSync(path.join(LIBS, 'fonts.conf'))) process.env.FONTCONFIG_FILE = path.join(LIBS, 'fonts.conf')
}

await mkdir(OUT, { recursive: true })
const browser = await chromium.launch()
const evidence = { file: FILE, url: pathToFileURL(FILE).href, views: [], errors: [] }
let exitCode = 0
try {
  for (const view of VIEWS) {
    const context = await browser.newContext({ viewport: { width: view.width, height: view.height }, deviceScaleFactor: 1 })
    const page = await context.newPage()
    const problems = []
    page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`))
    page.on('console', (message) => {
      if (message.type() === 'error') problems.push(`console: ${message.text()}`)
    })
    page.on('requestfailed', (request) => problems.push(`requestfailed: ${request.url()}`))
    await page.goto(evidence.url, { waitUntil: 'load' })
    // Erst wuerfeln, dann knipsen: der Screenshot soll das Ergebnis zeigen.
    const roll = page.getByRole('button', { name: /w(ü|ue)rfeln|roll/i }).first()
    if (await roll.count()) {
      await roll.click({ timeout: 2000 }).catch(() => {})
      await page.waitForTimeout(400)
    }
    const shot = path.join(OUT, `spiel-${view.name}.png`)
    await page.screenshot({ path: shot, fullPage: true })
    const text = (await page.locator('body').innerText()).replace(/\s+/g, ' ').trim().slice(0, 400)
    const buttons = await page.getByRole('button').allInnerTexts().catch(() => [])
    evidence.views.push({ ...view, shot: path.relative(process.cwd(), shot), text, buttons, problems })
    for (const problem of problems) evidence.errors.push({ view: view.name, problem })
    await context.close()
  }
  if (evidence.errors.length) exitCode = 1
} catch (error) {
  evidence.crash = String(error?.stack || error)
  exitCode = 1
} finally {
  await browser.close()
  await writeFile(path.join(OUT, 'shots.json'), `${JSON.stringify(evidence, null, 2)}\n`)
  console.log(`SHOTS ${evidence.views.length} Ansichten, ${evidence.errors.length} Fehler, exit=${exitCode}`)
  for (const view of evidence.views) console.log(`- ${view.name}: ${view.shot} | ${view.text.slice(0, 120)}`)
}
process.exit(exitCode)
