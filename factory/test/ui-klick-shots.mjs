// Belegbilder fuer den Zweig fix/ui-klick-ehrlich. Laeuft gegen den Dev-Host
// (`npm run dev:ui`) mit einem Wegwerf-Daemon; kein Teil der Testkette.
import { chromium } from '@playwright/test'
import { applyBrowserLibs } from '../tools/browser-libs.mjs'

applyBrowserLibs()
const OUT = 'artifacts/ui-klick'
const URL = process.env.URL || 'http://127.0.0.1:5173/'
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
await page.goto(URL, { waitUntil: 'networkidle' })
await page.waitForTimeout(2500)
await page.screenshot({ path: `${OUT}/01-leitstand.png` })

await page.locator('.rail-tab', { hasText: 'Verlauf' }).click()
await page.locator('#p-ledger .row[data-job]').first().click()
await page.waitForTimeout(600)
await page.screenshot({ path: `${OUT}/02-akte-vorgang.png` })
await page.keyboard.press('Escape')

await page.locator('#release-open').click()
await page.waitForTimeout(400)
await page.screenshot({ path: `${OUT}/03-rueckmeldung.png` })
await page.keyboard.press('Escape')

await page.locator('.monitor-subtab', { hasText: 'Kapitel' }).click()
await page.waitForTimeout(500)
await page.screenshot({ path: `${OUT}/04-kapitel.png` })

const phone = await browser.newPage({ viewport: { width: 390, height: 844 } })
await phone.goto(URL, { waitUntil: 'networkidle' })
await phone.waitForTimeout(2000)
await phone.screenshot({ path: `${OUT}/05-telefon.png` })
await browser.close()
console.log('Belege geschrieben')
