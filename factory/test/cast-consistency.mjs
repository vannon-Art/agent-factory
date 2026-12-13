// Der Cast-Vertrag: eine Rolle, ein Name, eine Quelle.
//
// `factory/ui/cast.js` nennt Name, Ton, Akzent, Portraet und Perspektive.
// Dieser Lauf prueft die Ableitungen, die frueher eigene Listen waren:
// SQLite-Identitaet, CSV-Seed, Legacy-Zeilen, Werkbericht und Asset-Manifest.
// Ein Widerspruch ist ein Fehler, kein Hinweis.
//
// Eigenstaendig: `node factory/test/cast-consistency.mjs`.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { register } from 'node:module'

const here = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(here, '..', '..')
const dir = mkdtempSync(path.join(tmpdir(), 'factory-cast-'))
process.env.FACTORY_DATA_DIR = dir
process.env.FACTORY_DB = path.join(dir, 'cast.db')

// job-report.js importiert '/ui/cast.js'; der Test-Loader bildet denselben
// Daemon-Pfad auf die echte Datei ab.
register(new URL('./ui-app-loader.mjs', import.meta.url))

const cast = await import('../ui/cast.js')
const identities = await import('../lib/identities.mjs')
const { LEGACY_TEAM } = await import('../lib/agent-repo.mjs')
const report = await import('../ui/job-report.js')
const { AGENT_ASSETS } = await import('../ui/avatar-manifest.js')
const { closeDb, run } = await import('../lib/db.mjs')

const results = []
const check = (name, faults, detail = '') => results.push({ name, ok: faults.length === 0, faults, detail })
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8')

const CORE_EXPECTED = Object.freeze({
  orchestrator: 'Shinon',
  main: 'Vannon',
  editor: 'Lhytaria',
  'evil-twin': 'Lillith',
  crosscheck: 'Jenova',
})

// 1. Jede Rolle genau ein Name. Alias und Kern duerfen denselben Namen tragen,
//    weil sie dieselbe Person sind; jede andere Doppelung ist ein Fehler.
const nameOwners = new Map()
const duplicateNames = []
for (const role of cast.CAST_ROLES) {
  const identity = cast.roleIdentity(role)
  if (!identity.name || identity.name === role) duplicateNames.push(`${role}: kein Name`)
  const key = identity.name
  const owner = nameOwners.get(key)
  if (owner && cast.canonicalRole(owner) !== identity.canonicalRole) {
    duplicateNames.push(`${role} und ${owner} heissen beide ${key}`)
  }
  nameOwners.set(key, role)
}
check('roles.one_name', duplicateNames, `${cast.CAST_ROLES.length} Rollen`)

// 2. Der Kern-Cast ist der entschiedene: fuenf Rollen, fuenf Namen.
const coreFaults = Object.entries(CORE_EXPECTED).flatMap(([role, name]) => {
  const identity = cast.roleIdentity(role)
  const faults = []
  if (identity.name !== name) faults.push(`${role}: ${identity.name} statt ${name}`)
  if (identity.canonicalRole !== role) faults.push(`${role}: kanonisch ${identity.canonicalRole}`)
  if (cast.ROLE_PORTRAIT[role] !== identity.portrait) faults.push(`${role}: Portraet ${cast.ROLE_PORTRAIT[role]}`)
  return faults
})
if (cast.CORE.length !== 5) coreFaults.push(`CORE=${cast.CORE.length}`)
check('roles.core_five', coreFaults, Object.values(CORE_EXPECTED).join(', '))

// 3. Jeder Alias ist dieselbe Identitaet, nur eine andere Laufzeitzeile.
const aliasFaults = []
for (const [alias, role] of Object.entries(cast.LEGACY_ALIAS)) {
  const left = cast.roleIdentity(alias)
  const right = cast.roleIdentity(role)
  if (!left.legacy) aliasFaults.push(`${alias}: legacy=false`)
  for (const key of ['name', 'tone', 'accent', 'portrait', 'perspective']) {
    if (left[key] !== right[key]) aliasFaults.push(`${alias}.${key}: ${left[key]} !== ${right[key]}`)
  }
  if (cast.ROLE_PORTRAIT[alias] !== cast.ROLE_PORTRAIT[role]) aliasFaults.push(`${alias}: Portraet getrennt`)
}
check('alias.same_identity', aliasFaults, `${Object.keys(cast.LEGACY_ALIAS).length} Aliasse`)

// 4. Die Legacy-Runtimezeilen sind aus dem Alias gebaut, nicht gepflegt.
const expectedKeys = Object.keys(cast.LEGACY_ALIAS).sort()
const teamFaults = []
if (LEGACY_TEAM.length !== expectedKeys.length) teamFaults.push(`team=${LEGACY_TEAM.length}`)
for (const spec of LEGACY_TEAM) {
  if (!cast.LEGACY_ALIAS[spec.role]) teamFaults.push(`${spec.role}: kein Alias`)
  if (spec.key !== spec.role) teamFaults.push(`${spec.key} != ${spec.role}`)
  if (spec.name !== cast.nameFor(cast.canonicalRole(spec.role))) teamFaults.push(`${spec.role}: ${spec.name}`)
}
check('alias.legacy_team', teamFaults, LEGACY_TEAM.map((entry) => entry.name).join(', '))

// 5. Keine Leihe: Nebenrollen tragen weder Kern-Namen noch Kern-Portraet.
const coreNames = new Set(cast.CORE.map((entry) => entry.name))
const corePortraits = new Set(cast.CORE.map((entry) => entry.id))
const coreRoles = new Set(cast.CORE.map((entry) => entry.role))
const borrowFaults = []
for (const [role, entry] of Object.entries(cast.ROLE_CAST)) {
  if (coreRoles.has(role)) continue
  if (coreNames.has(entry.name)) borrowFaults.push(`${role} leiht Name ${entry.name}`)
  if (corePortraits.has(cast.ROLE_PORTRAIT[role])) borrowFaults.push(`${role} leiht Portraet ${cast.ROLE_PORTRAIT[role]}`)
}
check('roles.no_borrow', borrowFaults, `${Object.keys(cast.ROLE_CAST).length - coreRoles.size} Nebenrollen`)

// 6. Datenbank: Seed, Reparatur und kein zweiter Name.
const seeded = identities.seedIdentities()
const seedFaults = []
for (const role of cast.CAST_ROLES) {
  const row = seeded.find((entry) => entry.role === role)
  if (!row) seedFaults.push(`${role}: fehlt`)
  else if (row.name !== cast.nameFor(role)) seedFaults.push(`${role}: ${row.name}`)
  else if (row.tone !== cast.toneFor(role)) seedFaults.push(`${role}: Ton ${row.tone}`)
}
check('db.seeded_names', seedFaults, `${identities.identitiesList().length} Zeilen`)

identities.recordLine({ role: 'orchestrator', kind: 'status', text: 'Hey, ich bin Kuro.', tone: 'trocken', source: 'turn' })
run("UPDATE agent_identities SET name = 'Kuro', tone = 'trocken', stage_text = 'Kuro tritt an die Kante der Buehne.' WHERE role = 'orchestrator'")
const repaired = identities.syncCastIdentities()
const repairedRow = identities.identityFor('orchestrator')
const repairFaults = []
if (repairedRow?.name !== 'Shinon') repairFaults.push(`Name ${repairedRow?.name}`)
if (String(repairedRow?.stageText || '').includes('Kuro')) repairFaults.push('stageText nennt Kuro')
if (identities.identityPool('orchestrator').some((line) => String(line.text).includes('Kuro'))) repairFaults.push('Pool nennt Kuro')
if (!repaired.length) repairFaults.push('keine Reparatur gemeldet')
check('db.repair_old_name', repairFaults, 'Kuro -> Shinon')

const dbFaults = []
for (const row of identities.identitiesList()) {
  if (!cast.CAST_ROLES.includes(row.role)) continue
  if (row.name !== cast.nameFor(row.role)) dbFaults.push(`${row.role}: ${row.name}`)
}
check('db.no_second_name', dbFaults, `${identities.identitiesList().length} Zeilen`)

// 7. Bericht: Name, Perspektive, Portraet und Ton kommen aus der Quelle.
const reportFaults = []
for (const [role, profile] of Object.entries(report.AGENT_REPORT_PROFILES)) {
  const identity = cast.roleIdentity(role)
  if (profile.name !== identity.name) reportFaults.push(`${role}.name: ${profile.name}`)
  if (profile.perspective !== identity.perspective) reportFaults.push(`${role}.perspective: ${profile.perspective}`)
  if (profile.portraitRole !== identity.canonicalRole) reportFaults.push(`${role}.portraitRole: ${profile.portraitRole}`)
  if (profile.tone !== cast.toneForReport(role)) reportFaults.push(`${role}.tone: ${profile.tone}`)
}
const built = report.buildJobReport({
  id: 'cast-report', role: 'editor', state: 'complete', status: 'complete', exit: 0,
  task: 'Die Cast-Quelle pruefen',
  contract: { status: 'complete', summary: 'Die Quelle ist geprueft.', evidence: ['factory/ui/cast.js:1'], acceptance: 'Kein Widerspruch.' },
})
if (!built.lead.includes('Lhytaria')) reportFaults.push(`lead: ${built.lead.slice(0, 60)}`)
check('ui.report_follows_source', reportFaults, report.MAIN_REPORT_PROFILES.length + ' Profile')

// 8. Asset-Manifest nennt dieselben fuenf Zeilen.
const manifestFaults = []
for (const entry of cast.CORE) {
  const asset = AGENT_ASSETS.agents.find((item) => item.id === entry.id)
  if (!asset) manifestFaults.push(`${entry.id}: fehlt`)
  else {
    if (asset.name !== entry.name) manifestFaults.push(`${entry.id}.name: ${asset.name}`)
    if (asset.perspective !== entry.perspective) manifestFaults.push(`${entry.id}.perspective: ${asset.perspective}`)
    if (asset.accent !== entry.accent) manifestFaults.push(`${entry.id}.accent: ${asset.accent}`)
  }
}
if (AGENT_ASSETS.agents.length !== cast.CORE.length) manifestFaults.push(`agents=${AGENT_ASSETS.agents.length}`)
check('ui.manifest_follows_source', manifestFaults, `${AGENT_ASSETS.agents.length} Agenten`)

// 9. CSV-Seed ist ein Spiegel der Quelle, kein eigener Zustand.
const csvRows = identities.readIdentityCsv()
const csvFaults = []
if (csvRows.length !== cast.CAST_ROLES.length) csvFaults.push(`csv=${csvRows.length}`)
for (const role of cast.CAST_ROLES) {
  const row = csvRows.find((entry) => entry.role === role)
  if (!row) csvFaults.push(`${role}: fehlt`)
  else {
    if (row.name !== cast.nameFor(role)) csvFaults.push(`${role}.name: ${row.name}`)
    if (row.tone !== cast.toneFor(role)) csvFaults.push(`${role}.tone: ${row.tone}`)
  }
}
check('csv.mirrors_source', csvFaults, `${csvRows.length} Zeilen`)

// 11. Die abgeloesten Namen stehen nirgends mehr als Anzeige. `SUPERSEDED_NAMES`
//     in cast.js ist die einzige erlaubte Nennung.
const displayFiles = [
  'factory/lib/intake.mjs',
  'factory/lib/guild.mjs',
  'factory/web/GuildHall.jsx',
  'factory/web/OrchestratorChatPanel.jsx',
  'factory/web/ChatComposer.jsx',
  'factory/web/panel-logic.js',
  'factory/ui/job-report.js',
  'factory/ui/store.js',
]
const oldNameFaults = []
for (const rel of displayFiles) {
  const text = read(rel)
  for (const name of ['Kuro', 'Yui', 'Nao', 'Porsa']) {
    if (text.includes(name)) oldNameFaults.push(`${rel}: ${name}`)
  }
}
check('ui.no_old_name', oldNameFaults, `${displayFiles.length} Dateien`)

closeDb()
rmSync(dir, { recursive: true, force: true })

const failed = results.filter((entry) => !entry.ok)
for (const entry of results) {
  console.log(`${entry.ok ? 'PASS' : 'FAIL'}  cast.${entry.name}${entry.detail ? ` — ${entry.detail}` : ''}`)
  if (!entry.ok) for (const fault of entry.faults) console.log(`      ${fault}`)
}
console.log(`\nCast: ${results.length - failed.length}/${results.length} PASS`)
process.exit(failed.length ? 1 : 0)
