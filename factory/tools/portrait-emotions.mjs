// Runde Porträt-Emotionen: Store-`keep` close-Büsten (Hochformat) werden
// quadratisch zugeschnitten (Kopf oben, 512x512) und als
// agent-<id>-<emotion>.png abgelegt. Nur `keep`, SHA-256 gegen das
// Store-Manifest geprüft. Jenova hat keinen Lock und bleibt ohne Variante.
// Aufruf: node factory/tools/portrait-emotions.mjs
import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import sharp from 'sharp'

const ROOT = process.cwd()
const UI = path.join(ROOT, 'factory', 'ui')
const COMMIT = '497a76c8a045113669d58f8278d0b2d52ccfbae1'
const BASE = `https://raw.githubusercontent.com/vannon-Art/factory-assets/${COMMIT}/`
const SIZE = 512

// Emotionen, die die UI-Zustände abbilden (idle/work/waiting/review/failed/done).
// Nur belegte keep-close-Emotionen pro Figur; fehlende bleiben ehrlich weg.
const PLAN = {
  shinon: ['neutral', 'focused', 'wary', 'concerned', 'heroic', 'skeptical'],
  vannon: ['neutral', 'focused', 'wary', 'concerned', 'angry', 'heroic', 'skeptical'],
  lhytaria: ['neutral', 'focused', 'wary', 'concerned', 'heroic', 'skeptical'],
  lillith: ['neutral', 'focused', 'wary', 'angry', 'amused', 'heroic', 'skeptical'],
}

const sha256 = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex')

async function fetchAsset(source) {
  const res = await fetch(BASE + source.split('/').map(encodeURIComponent).join('/'))
  if (!res.ok) throw new Error(`fetch ${source}: HTTP ${res.status}`)
  return Buffer.from(await res.arrayBuffer())
}

// Manifest vom Referenz-Commit laden (wie fetch-agent-portraits.mjs) —
// kein /tmp-Zustand, jeder Checkout kann das Tool reproduzierbar laufen.
async function fetchBuffer(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
  return Buffer.from(await res.arrayBuffer())
}

const manifest = JSON.parse((await fetchBuffer(BASE + 'MANIFEST.json')).toString('utf8'))
if (!Array.isArray(manifest.assets)) throw new Error('Store-Manifest ohne assets[] — Commit ' + COMMIT + ' pruefen')
const byPath = new Map(manifest.assets.map((a) => [a.path, a]))

function pickSource(character, emotion) {
  const candidates = manifest.assets.filter(
    (a) => a.character === character && a.framing === 'close' && a.status === 'keep'
      && a.emotion === emotion && !a.path.includes('tpl-') && !a.path.startsWith('references/'),
  )
  // Front bevorzugen, dann desk, dann stand — deterministisch nach Pfad.
  candidates.sort((a, b) => {
    const rank = (p) => (p.includes('front') ? 0 : p.includes('desk') ? 1 : 2)
    return rank(a.path) - rank(b.path) || a.path.localeCompare(b.path)
  })
  return candidates[0] || null
}

const written = []
for (const [character, emotions] of Object.entries(PLAN)) {
  for (const emotion of emotions) {
    const entry = pickSource(character, emotion)
    if (!entry) {
      console.log(`LUECKE ${character}-${emotion}: kein keep-close im Store`)
      continue
    }
    const buffer = await fetchAsset(entry.path)
    if (sha256(buffer) !== entry.sha256) throw new Error(`SHA mismatch ${entry.path}`)
    const meta = await sharp(buffer).metadata()
    const side = Math.min(meta.width, meta.height)
    // Kopf sitzt oben im Hochformat: quadratischer Ausschnitt von oben.
    const cropped = await sharp(buffer)
      .extract({ left: Math.floor((meta.width - side) / 2), top: 0, width: side, height: side })
      .resize(SIZE, SIZE)
      .png()
      .toBuffer()
    const local = `agent-${character}-${emotion}.png`
    await fs.writeFile(path.join(UI, local), cropped)
    written.push({ local, source: entry.path, sha256: sha256(cropped), bytes: cropped.length, emotion, character })
    console.log(`OK ${local} <- ${entry.path} (${meta.width}x${meta.height} -> ${SIZE}x${SIZE})`)
  }
}

console.log(`fertig: ${written.length} Portraet-Emotionen geschrieben`)
await fs.writeFile(path.join(ROOT, 'factory', 'ui', 'portrait-emotions.json'), JSON.stringify(written, null, 2))
