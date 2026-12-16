// Schluessel- und Modell-Uebersicht im Technik-Panel gegen die API:
// Die UI zeigt nur, was /api/providers liefert — Anbieterzahl,
// Einsatzbereite und Modellnamen muessen mit der API uebereinstimmen.
//
// Geschichte: Die alte Suite wartete auf '.pn-stage' und '#cfg-pool-*'
// aus einem frueheren Drawer-Redesign; diese Elemente existieren in
// der heutigen Oberflaeche nicht mehr, die Suite lief darum immer
// in den Timeout statt zu pruefen. Sie prueft jetzt die KeysSection
// in Tech.jsx mit ihren echten Selektoren.
import path from 'node:path'
import { mkdir, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { openBrowser, resolveTarget } from './browser.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.pool-ui')
let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

await rm(TMP, { recursive: true, force: true })
await mkdir(TMP, { recursive: true })

let target = null
let browser = null
try {
  target = await resolveTarget({
    suite: 'pool-ui',
    ownOnly: true,
    dataDir: TMP,
    daemonEnv: { FACTORY_WORKERS: '0' },
  })
  browser = await openBrowser({
    uiUrl: target.uiUrl, apiUrl: target.apiUrl, token: target.token, suite: 'pool-ui', proven: true,
  })
  const page = await browser.newPage({ width: 1440, height: 1000 })
  const providersApi = async () => (await fetch(`${target.apiUrl}/api/providers`)).json()

  await page.goto(`${target.uiUrl}/`, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.n-app', { timeout: 20000 })
  const skip = page.getByRole('button', { name: 'Überspringen' })
  try {
    await skip.waitFor({ state: 'visible', timeout: 2500 })
    await skip.click()
    await page.waitForTimeout(250)
  } catch { /* kein Onboarding in diesem Kontext */ }
  await page.getByRole('button', { name: 'Technik' }).first().click()
  const section = page.locator('section[aria-label="Schlüssel und Modelle"]')
  await section.waitFor({ state: 'visible', timeout: 15000 })
  await page.waitForFunction(
    () => /Anbieter · .* einsatzbereit/.test(document.querySelector('section[aria-label="Schlüssel und Modelle"]')?.textContent || ''),
    null, { timeout: 15000 },
  )

  const api = await providersApi()
  const providers = Array.isArray(api.providers) ? api.providers : []
  const ready = providers.filter((p) => p.availability === 'key' || p.availability === 'keyless').length
  const line = (await section.locator('p').first().innerText()).replace(/\s+/g, ' ').trim()
  ok('pool_ui.providers_match_api',
    line.includes(`${providers.length} Anbieter`) && line.includes(`${ready} einsatzbereit`),
    `UI: "${line}" · API: ${providers.length} Anbieter, ${ready} einsatzbereit`)

  const withModels = providers.find((p) => Array.isArray(p.models) && p.models.length > 0)
  const listText = await section.innerText()
  ok('pool_ui.models_shown_from_api',
    !withModels || listText.includes(String(withModels.models[0].id || withModels.models[0])),
    withModels ? `erstes Modell ${withModels.models[0].id || withModels.models[0]} in der Liste` : 'kein Anbieter mit Modellen in der API')

  const keyless = providers.filter((p) => p.availability === 'keyless').length
  ok('pool_ui.keyless_honest',
    keyless === 0 || listText.includes('kein Key nötig (lokal)'),
    `${keyless} keyless-Anbieter in der API`)
} finally {
  try { await browser?.close() } catch (error) { console.log(`FAIL  pool_ui.browser_close — ${error.message}`); failed += 1 }
  try { await target?.stop() } catch (error) { console.log(`FAIL  pool_ui.daemon_stop — ${error.message}`); failed += 1 }
  await rm(TMP, { recursive: true, force: true }).catch(() => {})
}

console.log(`\nSchluessel-Uebersicht: ${failed ? failed + ' FAIL' : 'gruen'}`)
process.exit(failed ? 1 : 0)
