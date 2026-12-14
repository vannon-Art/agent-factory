// Pool-Zeile im Modelle-Drawer: leer und gefuellt dieselbe Aussage wie die API.
//
// Befund vorher (artifacts/observer3/shots/round3.json): nach dem Klick auf
// "+ Pool" stand "1 im Pool" in der Liste und "Pool gesamt: 0 / 0 Modelle
// routbar · 0 Provider" darunter. Die Zeile wurde beim Oeffnen einmal
// berechnet und nie neu geschrieben.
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
  const poolApi = async () => (await fetch(`${target.apiUrl}/api/pool`)).json()
  const configApi = async () => (await fetch(`${target.apiUrl}/api/config`)).json()

  await page.goto(`${target.uiUrl}/`, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.pn-stage', { timeout: 20000 })
  await page.locator('button', { hasText: 'Modelle' }).first().click()
  await page.waitForSelector('#cfg-pool-cross', { timeout: 15000 })
  await page.waitForFunction(() => /Pool gesamt:/.test(document.querySelector('#cfg-pool-cross')?.textContent || ''), null, { timeout: 15000 })

  const read = async () => ({
    count: (await page.locator('#cfg-pool-count').innerText()).replace(/\s+/g, ' ').trim(),
    cross: (await page.locator('#cfg-pool-cross').innerText()).replace(/\s+/g, ' ').trim(),
  })

  const empty = await read()
  const emptyApi = await poolApi()
  ok('pool_ui.empty_matches_api',
    /^Pool gesamt: 0 \/ 0 Modelle routbar/.test(empty.cross) &&
    /kein Modell im Pool/.test(empty.cross) &&
    /^0 im Pool/.test(empty.count) &&
    emptyApi.totals.models === 0,
    JSON.stringify({ zeile: empty.cross, liste: empty.count, api: emptyApi.totals }))

  await page.fill('#cfg-new-model', 'ui/pool-probe:free')
  await page.click('#cfg-model-add')
  await page.waitForFunction(() => /^1 im Pool/.test(document.querySelector('#cfg-pool-count')?.textContent || ''), null, { timeout: 20000 })

  const filled = await read()
  const filledApi = await poolApi()
  const filledCfg = await configApi()
  const numbers = /^Pool gesamt: (\d+) \/ (\d+) Modelle routbar/.exec(filled.cross)
  ok('pool_ui.filled_same_number',
    Boolean(numbers) && numbers[1] === '1' && numbers[2] === String(filledApi.totals.models) &&
    filledApi.totals.models === 1 && /davon 1 in /.test(filled.cross),
    JSON.stringify({ zeile: filled.cross, api: filledApi.totals }))
  ok('pool_ui.section_matches_line',
    /^1 im Pool/.test(filled.count) && filledCfg.poolTotals?.activeProviderPool === 1,
    JSON.stringify({ liste: filled.count, config: filledCfg.poolTotals?.activeProviderPool }))
} finally {
  try { await browser?.close() } catch (error) { console.log(`FAIL  pool_ui.browser_close — ${error.message}`); failed += 1 }
  try { await target?.stop() } catch (error) { console.log(`FAIL  pool_ui.daemon_stop — ${error.message}`); failed += 1 }
  await rm(TMP, { recursive: true, force: true }).catch(() => {})
}

console.log(`\nPool-Zeile im Drawer: ${failed ? failed + ' FAIL' : 'gruen'}`)
process.exit(failed ? 1 : 0)
