// Gilden-Halle: Schattenrisse aus den importierten Posen. Keine neuen
// Figuren, keine geliehenen Gesichter — dieselben Cutouts, nur als Maske.
import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import sharp from 'sharp'

const ROOT = process.cwd()
const UI = path.join(ROOT, 'factory', 'ui')
const IDS = ['shinon', 'vannon', 'lhytaria', 'lillith']
const sha256 = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex')

async function silhouette(file) {
  const { data, info } = await sharp(path.join(UI, file)).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 0
    data[i + 1] = 0
    data[i + 2] = 0
  }
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
    .png().trim({ threshold: 1 }).toBuffer()
}

const sources = JSON.parse(await fs.readFile(path.join(UI, 'ASSET-SOURCES.json'), 'utf8'))
sources.entries = sources.entries.filter((entry) => entry.kind !== 'guild')
for (const id of IDS) {
  const a = await silhouette(`state-${id}-idle-cut.png`)
  const b = await silhouette(`state-${id}-work-cut.png`)
  const photo = await fs.readFile(path.join(UI, `agent-${id}.png`))
  for (const [pose, buffer, derived] of [['a', a, `state-${id}-idle-cut.png`], ['b', b, `state-${id}-work-cut.png`], ['photo', photo, `agent-${id}.png`]]) {
    const local = `guild-${id}-${pose}.png`
    await fs.writeFile(path.join(UI, local), buffer)
    sources.entries.push({
      local,
      source: derived,
      kind: 'guild',
      status: 'generated-local',
      derivedFrom: derived,
      sha256: sha256(buffer),
      license: sources.license,
    })
  }
}
await fs.writeFile(path.join(UI, 'ASSET-SOURCES.json'), JSON.stringify(sources, null, 2) + '\n')
console.log('guild art written', IDS.length * 3)
