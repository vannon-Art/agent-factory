// Beleg fuer das Farbexperiment: rendert die echte Oberflaeche aus dem Daemon
// je Token-Satz und schreibt WebP nach artifacts/farbvarianten/.
// Aufruf: node factory/tools/theme-shots.mjs [baseUrl] [viewport]
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import sharp from 'sharp'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')
const outDir = path.join(root, 'artifacts/farbvarianten')
fs.mkdirSync(outDir, { recursive: true })

const baseUrl = process.argv[2] || 'http://127.0.0.1:7823'
const viewport = process.argv[3] || '1440x900'
const [width, height] = viewport.split('x').map(Number)
const VARIANTS = [
  ['warm', 'ist-warm-studio'],
  ['tinte', 'papier-tinte'],
  ['kante', 'dunkel-helle-kante'],
  ['flach', 'flach-ohne-schatten'],
  ['signal', 'kontrast-signal'],
]

const browser = await chromium.launch()
const results = []
for (const [key, name] of VARIANTS) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
  const errors = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await page.goto(`${baseUrl}/?variante=${key}`, { waitUntil: 'networkidle', timeout: 45000 })
  await page.evaluate(() => document.fonts?.ready).catch(() => {})
  await page.waitForTimeout(1200)
  const png = await page.screenshot()
  const file = path.join(outDir, `${key}-${name}-${viewport}.webp`)
  await sharp(png).webp({ quality: 82 }).toFile(file)
  const stat = fs.statSync(file)
  const seen = await page.evaluate(() => ({
    variant: document.documentElement.dataset.variante || null,
    text: (document.body.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 120),
  }))
  results.push({ key, file: path.relative(root, file), kb: Math.round(stat.size / 1024), seen, errors: errors.slice(0, 3) })
  await page.close()
}
await browser.close()
console.log(JSON.stringify(results, null, 1))
