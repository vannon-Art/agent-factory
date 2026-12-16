// UI-Evidence (Phase 5): Screenshots aller Kern-Ansichten bei
// 360/390/768/1280, gebunden an Commit und Zeitpunkt in einem
// Manifest unter artifacts/ui-evidence/<lauf>/. Animations werden
// per Reduced-Motion deaktiviert (deterministische Baselines),
// Hashes machen nachträgliche Manipulation sichtbar. Grün allein
// ist kein Beweis — die Bilder selbst sind der Beweis; dieses
// Skript stellt nur sicher, dass sie existieren, frisch sind und
// zu genau diesem Commit gehören.
import path from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { browserStats, headedRequested, openBrowser, resolveTarget } from './browser.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.ui-evidence-test')
const STAMP = new Date().toISOString().replace(/[:.]/g, '-')
const RUN_DIR = path.join(ROOT, 'artifacts', 'ui-evidence', STAMP)
const VIEWPORTS = [[360, 740], [390, 844], [768, 1024], [1280, 800]]
const SCREENS = [
  { id: 'chat', nav: null },
  { id: 'quests', nav: 'Quests' },
  { id: 'missions', nav: 'Missionen' },
]
let failed = 0
let target = null
let browser = null
const pageErrors = []
const consoleErrors = []

const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

const clearTmp = async () => {
  for (let i = 0; i < 10; i += 1) {
    try { await rm(TMP, { recursive: true, force: true }); return true } catch { await new Promise((r) => setTimeout(r, 200)) }
  }
  return false
}

const sha256 = async (file) => createHash('sha256').update(await readFile(file)).digest('hex')

async function shoot(page, screen, width, height) {
  if (screen.nav) {
    await page.getByRole('button', { name: screen.nav, exact: true }).first().click()
    await page.waitForTimeout(700)
  }
  const file = `${screen.id}-${width}x${height}.png`
  await page.screenshot({ path: path.join(RUN_DIR, file) })
  return file
}

try {
  if (!(await clearTmp())) throw new Error(`${TMP} ist gesperrt`)
  await mkdir(TMP, { recursive: true })
  await mkdir(RUN_DIR, { recursive: true })
  target = await resolveTarget({ suite: 'uiEvidence', dataDir: TMP })
  browser = await openBrowser({ uiUrl: target.uiUrl, apiUrl: target.apiUrl, token: target.token, suite: 'uiEvidence', proven: true })
  const shots = []
  for (const [width, height] of VIEWPORTS) {
    const page = await browser.newPage({ width, height })
    page.on('pageerror', (error) => pageErrors.push(error.message))
    page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(`${target.uiUrl}/`, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.n-app', { timeout: 15000 })
    await page.waitForTimeout(400)
    const skip = page.getByRole('button', { name: 'Überspringen' })
    try {
      await skip.waitFor({ state: 'visible', timeout: 2500 })
      await skip.click()
      await page.waitForTimeout(250)
    } catch { /* kein Onboarding in diesem Kontext */ }
    for (const screen of SCREENS) {
      const file = await shoot(page, screen, width, height)
      const full = path.join(RUN_DIR, file)
      shots.push({
        screen: screen.id, width, height, file,
        bytes: (await stat(full)).size,
        sha256: await sha256(full),
      })
    }
    await page.close()
  }
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim()
  const manifest = {
    commit,
    takenAt: new Date().toISOString(),
    runDir: path.relative(ROOT, RUN_DIR),
    viewports: VIEWPORTS.map(([width, height]) => ({ width, height })),
    screens: SCREENS.map((screen) => screen.id),
    shots,
    pageErrors,
    consoleErrors: consoleErrors.filter((e) => !/favicon|WebSocket|HMR|Failed to load resource/i.test(e)),
  }
  await writeFile(path.join(RUN_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8')
  ok('evidence.manifest_bound_to_commit', /^[0-9a-f]{40}$/.test(commit) && Number.isFinite(Date.parse(manifest.takenAt)), `${commit.slice(0, 12)} · ${manifest.takenAt}`)
  ok('evidence.shots_at_viewports', shots.length === VIEWPORTS.length * SCREENS.length && shots.every((s) => s.bytes > 1000), `${shots.length} Bilder`)
  let hashesOk = true
  for (const shot of shots) {
    if ((await sha256(path.join(RUN_DIR, shot.file))) !== shot.sha256) hashesOk = false
  }
  ok('evidence.hashes_match', hashesOk, 'Manifest-Hashes gegen Dateien geprüft')
  ok('evidence.no_page_errors', pageErrors.length === 0, pageErrors.length ? pageErrors[0] : 'keine unbehandelten Seitenfehler')
} catch (error) {
  console.log(`FAIL  evidence.lauf — ${error.message}`)
  failed += 1
} finally {
  if (browser) {
    try {
      await browser.close()
      ok('evidence.browser_clean', true, `${browserStats().closed}/${browserStats().browsers} geschlossen, Waisen ${browserStats().forced}`)
    } catch (error) {
      ok('evidence.browser_clean', false, error.message)
    }
  } else {
    ok('evidence.browser_clean', true, 'kein Browser gestartet')
  }
  if (target?.source === 'spawned') {
    try {
      await target.stop()
      ok('evidence.daemon_clean', true, `${browserStats().daemonsStopped}/${browserStats().daemons} beendet, Waisen ${browserStats().daemonsForced}`)
    } catch (error) {
      ok('evidence.daemon_clean', false, error.message)
    }
  } else if (target) {
    ok('evidence.daemon_clean', true, `fremdes Ziel (${target.source}), nichts zu beenden`)
  } else {
    ok('evidence.daemon_clean', false, 'kein Ziel aufgeloest')
  }
  if (!(await clearTmp())) {
    console.log(`FAIL  evidence.tmp_clean — ${TMP} bleibt gesperrt`)
    failed += 1
  }
}

if (failed) {
  console.log(`UI-Evidence rot (${failed}); Lauf: ${RUN_DIR}`)
  process.exit(1)
}
console.log(`UI-Evidence grün · Lauf: ${RUN_DIR} · Browser-Waisen=${browserStats().forced} Daemon-Waisen=${browserStats().daemonsForced}`)
