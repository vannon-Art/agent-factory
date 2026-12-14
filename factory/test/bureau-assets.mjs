// Asset-Ehrlichkeit: jede referenzierte Datei existiert, der Hash passt, und
// nur erlaubte Quellen stehen im Manifest. Keine Store-`keep`-Behauptung fuer
// die Platte, die aus einem unindizierten Inbox-Bild kommt.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { register } from 'node:module'

register(new URL('./ui-app-loader.mjs', import.meta.url))

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..')
const UI = path.join(ROOT, 'factory', 'ui')
const manifest = JSON.parse(fs.readFileSync(path.join(UI, 'ASSET-SOURCES.json'), 'utf8'))
const { PORTRAIT_ASSETS } = await import('../ui/asset-presence.js')
const { BUREAU_STATES } = await import('../ui/bureau-projection.js')

let failed = 0
let checks = 0
const ok = (name, condition, detail = '') => {
  checks += 1
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

const sha256 = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex')
const allowed = new Set(['keep', 'store-unindexed', 'store-background-crop', 'store-prototype', 'generated-local'])

ok('manifest.commit', manifest.commit === '497a76c8a045113669d58f8278d0b2d52ccfbae1')
ok('manifest.license', /CC[- ]BY[- ]4\.0/i.test(String(manifest.license || '')))
ok('manifest.entries', manifest.entries.length >= 60, `${manifest.entries.length} Eintraege`)
ok('manifest.no_failures', (manifest.failures || []).length === 0, (manifest.failures || []).join(', ') || 'keine Fehler')

let missing = 0
let badHash = 0
let badStatus = 0
let httpSource = 0
for (const entry of manifest.entries) {
  const file = path.join(UI, entry.local)
  if (!fs.existsSync(file)) { missing += 1; continue }
  const buffer = fs.readFileSync(file)
  if (entry.sha256 && sha256(buffer) !== entry.sha256) badHash += 1
  if (!allowed.has(entry.status)) badStatus += 1
  if (/^https?:/.test(String(entry.source || ''))) httpSource += 1
}
ok('files.present', missing === 0, `${missing} fehlen`)
ok('files.hash', badHash === 0, `${badHash} Hash-Fehler`)
ok('files.status', badStatus === 0, `${badStatus} fremde Status`)
ok('files.no_urls', httpSource === 0, 'Quellen sind Repo-Pfade')

const states = manifest.entries.filter((entry) => entry.kind === 'state')
ok('states.count', states.length === 36, `${states.length} Posen`)
ok('states.nine', BUREAU_STATES.every((state) => states.some((entry) => entry.local.includes(`-${state}-`))), BUREAU_STATES.join(','))
const portraits = manifest.entries.filter((entry) => entry.kind === 'portrait')
ok('portraits.count', portraits.length === 30, `${portraits.length} Portraets`)
ok('portraits.prototype_documented', portraits.every((entry) => entry.status === 'store-prototype' && /^proto\/proto-cast-agent-/.test(entry.source)), 'Store-Templates, prototype-Status')
ok('portraits.presence', JSON.stringify(PORTRAIT_ASSETS) === JSON.stringify(portraits.map((entry) => entry.local.replace(/^agent-|\.png$/g, ''))), PORTRAIT_ASSETS.join(','))
const guild = manifest.entries.filter((entry) => entry.kind === 'guild')
ok('guild.count', guild.length === 12, `${guild.length} Gildenbilder`)

const plate = manifest.entries.find((entry) => entry.local === 'bureau-office-plate.png')
ok('plate.exists', Boolean(plate))
ok('plate.status', plate && ['store-unindexed', 'store-background-crop', 'generated-local'].includes(plate.status), plate?.status)
ok('plate.generated_local', plate?.status === 'generated-local' && /^generated:/.test(String(plate.source || '')), 'lokales Cutaway-Panorama, kein Store-keep')
const dims = (file) => {
  const buffer = fs.readFileSync(path.join(UI, file))
  return [buffer.readUInt32BE(16), buffer.readUInt32BE(20)]
}
if (plate) ok('plate.size', dims('bureau-office-plate.png').join('x') === '1060x560', dims('bureau-office-plate.png').join('x'))
for (const situation of ['morning', 'midday', 'dusk', 'night', 'storm', 'deepnight']) {
  const file = `room-${situation}-stage.png`
  ok(`room.${situation}`, fs.existsSync(path.join(UI, file)) && dims(file).join('x') === '1060x560', dims(file).join('x'))
}

console.log(failed ? `\n${failed} von ${checks} Pruefungen fehlgeschlagen` : `\n${checks} Pruefungen bestanden`)
process.exit(failed ? 1 : 0)
