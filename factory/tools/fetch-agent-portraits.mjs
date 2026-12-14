// Importiert die 30 Charakter-Portraits aus den Store-Templates.
//
// Quelle: vannon-Art/factory-assets, proto/proto-cast-agent-<rolle>-cut.png.
// Diese Dateien sind im Store als `prototype` geführt, nicht als `keep`; der
// Import behauptet deshalb bewusst `store-prototype`. Die vier Kernfiguren
// behalten ihre neun freigegebenen Zustandsbilder.
//
// Das Skript schreibt nur Porträts und den Portrait-Eintrag im Manifest neu.
// Alle anderen Asset-Einträge bleiben unverändert.
import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import { POOL } from '../ui/cast.js'

const ROOT = process.cwd()
const UI = path.join(ROOT, 'factory', 'ui')
const plan = JSON.parse(await fs.readFile(path.join(ROOT, 'docs', 'bureau-asset-plan.json'), 'utf8'))
const COMMIT = plan.commit
const BASE = `https://raw.githubusercontent.com/vannon-Art/factory-assets/${COMMIT}/`
const sha256 = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex')

async function fetchBuffer(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
  return Buffer.from(await res.arrayBuffer())
}

const manifest = JSON.parse((await fetchBuffer(BASE + 'MANIFEST.json')).toString('utf8'))
const known = new Map(manifest.assets.map((entry) => [entry.path, entry]))
const entries = []
const failures = []

for (const role of POOL) {
  const source = `proto/proto-cast-agent-${role}-cut.png`
  const meta = known.get(source)
  if (!meta) {
    failures.push(`${role}: ${source} fehlt im Store-Manifest`)
    continue
  }
  try {
    const buffer = await fetchBuffer(BASE + source)
    const hash = sha256(buffer)
    if (meta.sha256 && meta.sha256 !== hash) throw new Error(`SHA-256 weicht ab: ${source}`)
    const local = `agent-${role}.png`
    await fs.writeFile(path.join(UI, local), buffer)
    entries.push({
      local,
      sha256: hash,
      bytes: buffer.length,
      source,
      sourceSha256: hash,
      kind: 'portrait',
      status: 'store-prototype',
      keyed: false,
      license: plan.license,
    })
  } catch (error) {
    failures.push(`${source}: ${error.message}`)
  }
}

const sourcesPath = path.join(UI, 'ASSET-SOURCES.json')
const sources = JSON.parse(await fs.readFile(sourcesPath, 'utf8'))
const kept = sources.entries.filter((entry) => entry.kind !== 'portrait')
sources.entries = [...kept, ...entries]
sources.failures = [...new Set([...(sources.failures || []), ...failures])]
await fs.writeFile(sourcesPath, JSON.stringify(sources, null, 2) + '\n')

const imported = entries.map((entry) => entry.local.replace(/^agent-|\.png$/g, ''))
await fs.writeFile(path.join(UI, 'asset-presence.js'), `// Vom Import erzeugt. Nur wirklich vorhandene Portraets stehen hier.\n// Neu schreiben: node factory/tools/fetch-agent-portraits.mjs\nexport const PORTRAIT_ASSETS = Object.freeze(${JSON.stringify(imported)})\n`)

const credits = `# Asset-Credits\n\nFiguren, Requisiten und Hintergruende: **Vannon (vannon-Art)**,\n\`vannon-Art/factory-assets\` @ \`${COMMIT}\`, Lizenz **CC BY 4.0**.\n\nDie 30 Agenten-Porträts kommen aus den Store-Templates\n\`proto/proto-cast-agent-<rolle>-cut.png\`. Der Store führt diese Dateien als\n\`prototype\`, nicht als \`keep\`; sie sind hier ehrlich als \`store-prototype\`\ngeführt. Die vier Kernfiguren Shinon, Vannon, Lhytaria und Lillith haben\nzusätzlich ihre neun freigegebenen Zustandsbilder (36 Posen, Status \`keep\`).\n\nDie Buehnenplatte \`bureau-office-plate.png\` ist ein auf 1060x560\nbeschnittener Import aus \`inbox/workshop-desk-wide.jpg\` und **kein** registriertes\nStore-\`keep\`. Die sechs Raumvarianten sind Farbableitungen davon.\n\nDetails und Hashes: \`ASSET-SOURCES.json\`.\n`
await fs.writeFile(path.join(UI, 'ASSET-CREDITS.md'), credits)

console.log(`portraits ${entries.length}/${POOL.length}, failures ${failures.length}`)
if (failures.length) console.log(failures.join('\n'))
process.exit(failures.length ? 1 : 0)
