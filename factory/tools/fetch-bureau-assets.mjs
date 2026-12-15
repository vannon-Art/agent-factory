// Importiert die freigegebenen Store-Assets fuer Phase 4B. Nur `keep`,
// SHA-256 geprueft, Requisiten mit dem Store-Keyer freigestellt.
//
// Die Raumplatte ist keine Store-`keep`-Datei: der Store hat kein
// registriertes 16:9-Interieur. Eine vorhandene lokale Cutaway-Platte wird
// erhalten und als `generated-local` gefuehrt. Fehlt sie, dient das breite
// Inbox-Bild `inbox/workshop-desk-wide.jpg` (unindiziert) als Fallback.
import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import sharp from 'sharp'

const ROOT = process.cwd()
const UI = path.join(ROOT, 'factory', 'ui')
const PLAN = JSON.parse(await fs.readFile(path.join(ROOT, 'docs', 'bureau-asset-plan.json'), 'utf8'))
const COMMIT = PLAN.commit
const BASE = `https://raw.githubusercontent.com/vannon-Art/factory-assets/${COMMIT}/`
const WIDE = 'inbox/workshop-desk-wide.jpg'
const STAGE_W = 1060
const STAGE_H = 560

const sha256 = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex')

async function fetchAsset(source) {
  const res = await fetch(BASE + source.split('/').map(encodeURIComponent).join('/'))
  if (!res.ok) throw new Error(`fetch ${source}: HTTP ${res.status}`)
  return Buffer.from(await res.arrayBuffer())
}

// Store-Keyer: gruener Hintergrund nach Farbabstand, danach Despill.
// Dieselbe Formel wie scripts/key.mjs, ohne Zusatzpaket.
async function keyGreen(buffer) {
  const { data, info } = await sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i]
    const g = data[i + 1]
    const b = data[i + 2]
    const d = g - Math.max(r, b)
    if (d > 70) data[i + 3] = 0
    else if (d >= 18) data[i + 3] = Math.round(data[i + 3] * (70 - d) / 52)
    data[i + 1] = Math.min(g, Math.max(r, b))
  }
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
    .png()
    .trim({ threshold: 1 })
    .toBuffer()
}

async function put(buffer, local) {
  await fs.writeFile(path.join(UI, local), buffer)
  return { local, sha256: sha256(buffer), bytes: buffer.length }
}

await fs.mkdir(UI, { recursive: true })
const manifest = []
const failures = []
let fetched = 0

async function importEntry(entry, kind) {
  const source = entry.source
  try {
    let buffer = await fetchAsset(source)
    const sourceHash = sha256(buffer)
    if (entry.sha256 && sourceHash !== entry.sha256) throw new Error(`sha mismatch ${source}`)
    if (entry.keyed) buffer = await keyGreen(buffer)
    const written = await put(buffer, entry.local)
    manifest.push({ ...written, source, sourceSha256: sourceHash, kind, status: 'keep', keyed: Boolean(entry.keyed), license: PLAN.license })
    fetched += 1
  } catch (error) {
    failures.push(`${source}: ${error.message}`)
  }
}

for (const [who, states] of Object.entries(PLAN.states)) {
  for (const [state, entry] of Object.entries(states)) {
    await importEntry({ ...entry, local: entry.local || `state-${who}-${state}-cut.png` }, 'state')
  }
}
for (const entry of Object.values(PLAN.portraits)) await importEntry(entry, 'portrait')
for (const entry of Object.values(PLAN.busts)) await importEntry(entry, 'bust')
for (const entry of PLAN.gear.props || []) await importEntry(entry, 'prop')
for (const entry of PLAN.gear.fx || []) await importEntry(entry, 'fx')
for (const entry of PLAN.gear.backgrounds || []) await importEntry(entry, 'background')

// --- Raumplatte: lokales Cutaway erhalten, sonst Inbox-Fallback ----------
const LOCAL_PLATE = path.join(UI, 'bureau-office-plate.png')
let plateSource = 'generated:phase4b-cutaway'
let plateStatus = 'generated-local'
let plate = null
try {
  plate = await fs.readFile(LOCAL_PLATE)
} catch {
  try {
    const wide = await fetchAsset(WIDE)
    plate = await sharp(wide)
      .resize({ width: STAGE_W, height: STAGE_H, fit: 'cover', position: 'centre' })
      .png()
      .toBuffer()
    plateStatus = 'store-unindexed'
  } catch (error) {
    failures.push(`${WIDE}: ${error.message}`)
  }
}

if (!plate) {
  // Letzter Ausweg: die beste Innenraum-Platte, ebenfalls klar markiert.
  const fallback = (PLAN.gear.backgrounds || []).find((entry) => /room-workshop-night/.test(entry.source)) || (PLAN.gear.backgrounds || [])[0]
  if (fallback) {
    plateSource = fallback.source
    plateStatus = 'store-background-crop'
    const raw = await fetchAsset(fallback.source)
    plate = await sharp(raw).resize({ width: STAGE_W, height: STAGE_H, fit: 'cover' }).png().toBuffer()
  }
}

if (plate) {
  await put(plate, 'bureau-office-plate.png')
  manifest.push({
    local: 'bureau-office-plate.png',
    source: plateSource,
    ...(plateStatus === 'generated-local' ? {} : { sourceSha256: sha256(await fetchAsset(plateSource)) }),
    kind: 'stage-plate',
    status: plateStatus,
    size: `${STAGE_W}x${STAGE_H}`,
    license: plateStatus === 'generated-local' ? 'project-local' : PLAN.license,
  })
  const grades = {
    morning: {},
    midday: { brightness: 1.04, saturation: 1.06 },
    dusk: { brightness: 0.93, saturation: 0.96 },
    night: { brightness: 0.74, saturation: 0.86 },
    storm: { brightness: 0.82, saturation: 0.4 },
    deepnight: { brightness: 0.56, saturation: 0.7 },
  }
  for (const [situation, grade] of Object.entries(grades)) {
    let out = sharp(plate)
    if (Object.keys(grade).length) out = out.modulate(grade)
    const graded = await out.png().toBuffer()
    await put(graded, `room-${situation}-stage.png`)
    await put(graded, `room-${situation}.png`)
    manifest.push({
      local: `room-${situation}-stage.png`,
      source: 'bureau-office-plate.png',
      kind: 'derived-stage',
      status: 'generated-local',
      situation,
      size: `${STAGE_W}x${STAGE_H}`,
    })
  }
}

const sources = {
  version: 1,
  commit: COMMIT,
  license: PLAN.license,
  attribution: PLAN.attribution,
  importedAt: new Date().toISOString(),
  entries: manifest,
  failures,
}
await fs.writeFile(path.join(UI, 'ASSET-SOURCES.json'), JSON.stringify(sources, null, 2) + '\n')

const portraits = Object.keys(PLAN.portraits)
await fs.writeFile(path.join(UI, 'asset-presence.js'), `// Vom Import erzeugt. Nur wirklich vorhandene Portraets stehen hier.\n// Neu schreiben: node factory/tools/fetch-bureau-assets.mjs\nexport const PORTRAIT_ASSETS = Object.freeze(${JSON.stringify(portraits)})\n`)

const plateCredit = plateStatus === 'generated-local'
  ? 'Die Buehnenplatte bureau-office-plate.png ist ein lokal generiertes Cutaway-Panorama (Lizenz project-local) und kein Store-Asset. Die Zonen sind im Bild angelegt.'
  : 'Die Buehnenplatte bureau-office-plate.png ist ein beschnittener Import aus ' + plateSource + ' und kein Store-Asset.'
const credits = `# Asset-Credits

Figuren, Requisiten und Hintergruende: **Vannon (vannon-Art)**,
[vannon-Art/factory-assets](https://github.com/vannon-Art/factory-assets) @ ${COMMIT}, Lizenz **CC BY 4.0**.
Der Store ist eine optionale Bezugsquelle; die hier beschriebenen Dateien sind der aktuelle Bestand im Projekt.

${plateCredit} Die Raumvarianten sind Farbableitungen davon.
Jenova hat keinen Store-Lock. Das Etikett „Lock fehlt“ bleibt sichtbar; das
Template-Porträt ist ein Prototyp. Fällt es aus, zeigt die Bühne eine
Silhouette.

Details, Hashes und Herkunftspfade: [ASSET-SOURCES.json](ASSET-SOURCES.json).
`
await fs.writeFile(path.join(UI, 'ASSET-CREDITS.md'), credits)

console.log(`imported ${fetched}, manifest ${manifest.length}, failures ${failures.length}`)
if (failures.length) console.log(failures.slice(0, 12).join('\n'))
