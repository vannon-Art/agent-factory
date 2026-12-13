// Prueft den Portrait-Pool, nicht die Bilder selbst: Abdeckung der Rollen,
// Dateien vorhanden, und die Zusage, dass zwoelf Agenten zwoelf Gesichter
// bekommen — auch wenn zwei dieselbe Rolle tragen.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  AGENT_ASSETS, AVATAR_AGENT_ID, avatarFallbackSrc, avatarStateSrc,
} from '../ui/avatar-manifest.js'

const UI_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'ui')
// cast.js ist ein Browser-Modul ohne Imports; als data-URL geladen, egal ob das
// Paket CJS oder ESM ist.
const source = readFileSync(path.join(UI_DIR, 'cast.js'), 'utf8')
const {
  POOL,
  ROLE_PORTRAIT,
  CORE,
  CAST,
  LEGACY_ALIAS,
  assignPortraits,
  avatarPersonaFor,
  AVATAR_PERSONAS,
  portraitById,
  portraitSrc,
  nameFor,
  roleIdentity,
  PORTRAIT_MARKS,
} = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)
const failures = []
let passes = 0

function ok(name, problems = [], note = '') {
  if (problems.length === 0) {
    passes += 1
    console.log(`PASS  portraits.${name}${note ? ` — ${note}` : ''}`)
    return
  }
  for (const problem of problems) failures.push(`${name}: ${problem}`)
  console.log(`FAIL  portraits.${name} — ${problems.join('; ')}`)
}

// 1. Pool-Groesse und Eindeutigkeit ---------------------------------------
ok('pool_size', POOL.length >= 30 ? [] : [`pool=${POOL.length}`], `${POOL.length} Plaetze`)
ok('pool_unique', new Set(POOL).size === POOL.length
  ? [] : [`${POOL.length - new Set(POOL).size} Doppelungen`])

// 2. Jede aktive Rolle hat ein Gesicht ------------------------------------
const roles = Object.keys(ROLE_PORTRAIT)
ok('role_count', roles.length >= 28 ? [] : [`rollen=${roles.length}`], `${roles.length} Rollen`)
ok('role_covered', roles.filter((role) => !POOL.includes(ROLE_PORTRAIT[role])),
  'jede Rolle zeigt in den Pool')
ok('core_present', CORE.filter((entry) => !POOL.includes(entry.id)).map((entry) => entry.id))
ok('cast_nine', CAST.length === 9 ? [] : [`cast=${CAST.length}`], 'neun Teamplaetze')

// 3. Pfadvertrag statt Dateibesitz -----------------------------------------
// Die Bilder liegen nicht im Paket: sie kommen nach der Sichtpruefung aus dem
// Asset-Store. Geprueft wird der Pfad, nicht die Anwesenheit einer Datei.
ok('src_is_flat', POOL.filter((id) => !/^\/ui\/agent-[a-z0-9-]+\.png$/.test(portraitById(id))))
ok('portraitsrc_role', portraitSrc('orchestrator') === portraitById(ROLE_PORTRAIT.orchestrator)
  ? [] : ['Rolle und Pool-ID laufen auseinander'])

// 4. Zwoelf Agenten, zwei mit derselben Rolle ------------------------------
const board = [
  ['a1', 'orchestrator'], ['a2', 'code-searcher'], ['a3', 'editor'],
  ['a4', 'basher'], ['a5', 'code-searcher'], ['a6', 'gate'],
  ['a7', 'static-analyst'], ['a8', 'test-agent'], ['a9', 'harvest'],
  ['a10', 'synthesize'], ['a11', 'team-lead'], ['a12', 'atomizer'],
]
const faces = assignPortraits(board.map(([id, role]) => ({ id, role })))
ok('board_twelve_unique', new Set(faces.values()).size === 12
  ? [] : [`${new Set(faces.values()).size}/12`], '12/12 eigene Gesichter')
ok('board_same_role_differs', faces.get('a2') !== faces.get('a5')
  ? [] : ['code-searcher traegt zweimal dasselbe Gesicht'])
// Seit dem 10.12. traegt jede Kernrolle ihr eigenes Gesicht, und `legacy-*`
// traegt dasselbe: eine Person, zwei Laufzeitzeilen. Geprueft werden alle fuenf,
// nicht zwei Stichproben — eine Umbenennung von `crosscheck` soll auffallen.
const coreFaces = CORE
  .filter((entry) => ROLE_PORTRAIT[entry.role] !== entry.id)
  .map((entry) => `${entry.role}->${ROLE_PORTRAIT[entry.role]}`)
ok('core_owns_face', coreFaces, `${CORE.length} Kerngesichter`)
const aliasFaults = []
for (const [alias, role] of Object.entries(LEGACY_ALIAS)) {
  const left = roleIdentity(alias)
  const right = roleIdentity(role)
  if (!left.legacy) aliasFaults.push(`${alias}: legacy=false`)
  for (const key of ['name', 'tone', 'portrait', 'perspective']) {
    if (left[key] !== right[key]) aliasFaults.push(`${alias}.${key}`)
  }
}
ok('alias_same_identity', aliasFaults, `${Object.keys(LEGACY_ALIAS).length} Aliasse`)

// 9. Die Perspektive hat drei Besitzer -------------------------------------
// `CORE` in cast.js, das Bericht-Profil in job-report.js und das lokale
// Avatar-Manifest nennen dieselbe Zeile. Eine Umbenennung, die eine Datei
// vergisst, ist genau die Drift, die hier auffallen soll.
const jenovaPerspective = CORE.find((entry) => entry.id === 'jenova').perspective
const manifestPerspective = AGENT_ASSETS.agents.find((entry) => entry.id === 'jenova')?.perspective
ok('perspective_manifest', manifestPerspective === jenovaPerspective
  ? [] : [String(manifestPerspective)], 'Manifest nennt dieselbe Perspektive')
const reportSource = readFileSync(path.join(UI_DIR, 'job-report.js'), 'utf8')
ok('report_uses_source', reportSource.includes('roleIdentity(') && reportSource.includes('castProfile(')
  ? [] : ['job-report.js leitet Name und Perspektive nicht aus cast.js ab'], 'Bericht liest die Quelle')

// 9b. P9: Eine Figur, ein Name in Identitaet, Cast, Manifest und Avatar.
// Der Avatar liest den Namen aus dem Manifest und die Rolle aus cast.js; die
// Zeichenkette steht deshalb nicht ein viertes Mal im JSX.
const shinonAvatar = avatarPersonaFor('orchestrator')
const shinonManifest = AGENT_ASSETS.agents.find((entry) => entry.id === AVATAR_AGENT_ID)
const identitySource = readFileSync(
  path.resolve(UI_DIR, '..', 'lib', 'identities.mjs'), 'utf8',
)
const identityName = identitySource.match(/id: 'shinon',[\s\S]{0,80}?name: '([^']+)'/)?.[1] || null
const avatarSource = readFileSync(path.join(UI_DIR, '..', 'web', 'Avatar.jsx'), 'utf8')
const names = [shinonAvatar?.name, shinonManifest?.name, identityName]
ok('avatar_name_sources',
  names.every((name) => name === 'Shinon') && avatarSource.includes('Shinon')
    ? [] : [names.map((name) => String(name)).join('/')],
  'Identitaet, Cast, Manifest und Avatar nennen Shinon')
ok('avatar_one_figure',
  AVATAR_PERSONAS && new Set(Object.values(AVATAR_PERSONAS).map((entry) => entry.id)).size === 1 &&
  shinonManifest?.avatar?.stateMachine === true
    ? [] : ['mehr als eine Avatar-Figur oder State-Machine fehlt'])
ok('avatar_state_mapping',
  avatarStateSrc('shinon', 'active') === '/ui/state-shinon-active-cut.png' &&
  avatarStateSrc('shinon', 'quatsch') === '/ui/state-shinon-idle-cut.png' &&
  avatarStateSrc('vannon', 'idle') === null
    ? [] : ['Zustands-Mapping liefert den falschen Pfad'])
ok('avatar_asset_paths',
  avatarFallbackSrc('shinon') === '/ui/agent-shinon.png' &&
  avatarStateSrc('shinon', 'done') === '/ui/state-shinon-done-cut.png'
    ? [] : ['Zustands- oder Fallback-Pfad falsch'])
ok('avatar_asset_only',
  avatarSource.includes('avatarStateSrc') && avatarSource.includes('onError') &&
  avatarSource.includes('portraitArtSrc') && !/\bfetch\s*\(/.test(avatarSource)
    ? [] : ['Avatar holt Daten oder hat keinen img-Fallback'], 'kein Fetch, img-Fallback')

// 5. Gilde mit dreissig Identitaeten --------------------------------------
const guild = Array.from({ length: 30 }, (_, index) => [`g${index + 1}`, roles[index % roles.length]])
const guildFaces = assignPortraits(guild.map(([id, role]) => ({ id, role })))
ok('guild_thirty_unique', new Set(guildFaces.values()).size === 30
  ? [] : [`${new Set(guildFaces.values()).size}/30`], '30/30')

// Seit 10.12.: die Zuweisung folgt dem Sitz, nicht der ID. Vorher bekam eine
// zweite Instanz derselben Rolle das Rollengesicht, und der niedrigste Sitz
// trug ein fremdes — im Gilden-Panel gesehen (Sitz 1 `team-lead` mit
// `post-commit`, Sitz 2 `code-researcher` mit `gate`). Die ID-Reihenfolge hier
// ist absichtlich gegen den Sitz gedreht.
const seated = [
  { id: 'gld_zz', role: 'team-lead', seat: 1 },
  { id: 'gld_mm', role: 'editor', seat: 2 },
  { id: 'gld_aa', role: 'team-lead', seat: 10 },
  { id: 'gld_nn', role: 'runner', seat: 19 },
]
const seatFaces = assignPortraits(seated)
const lowestWrong = seated
  .filter((entry, index) => seated.findIndex((other) => other.role === entry.role) === index)
  .filter((entry) => seatFaces.get(entry.id) !== (ROLE_PORTRAIT[entry.role] || entry.role))
  .map((entry) => `${entry.role}@${entry.seat}`)
ok('seat_lowest_gets_role_face', lowestWrong.length === 0
  ? [] : lowestWrong, 'niedrigster Sitz je Rolle traegt das Rollengesicht')
ok('seat_faces_unique', new Set(seatFaces.values()).size === seated.length
  ? [] : [`${new Set(seatFaces.values()).size}/${seated.length}`], 'kein Sitz teilt ein Gesicht')

// Der Sitz hat nicht ueberall denselben Feldnamen: das Gilden-Team kommt aus
// `guild/snapshot.mjs` mit `slot`, die Pool-Zeilen mit `seat`. Wer nur `seat`
// liest, sortiert bei den Team-Zeilen wieder nach ID — genau die Luecke, die
// `TeamGrowth.jsx` offen hatte (Sitz mit fremdem Gesicht). Die IDs laufen hier
// absichtlich gegen den Sitz.
const slotted = [
  { id: 'gld_zz', role: 'team-lead', slot: 1 },
  { id: 'gld_mm', role: 'editor', slot: 2 },
  { id: 'gld_aa', role: 'team-lead', slot: 10 },
]
const slotFaces = assignPortraits(slotted)
const slotWrong = slotted
  .filter((entry, index) => slotted.findIndex((other) => other.role === entry.role) === index)
  .filter((entry) => slotFaces.get(entry.id) !== (ROLE_PORTRAIT[entry.role] || entry.role))
  .map((entry) => `${entry.role}@${entry.slot}`)
ok('seat_from_slot_lowest_gets_role_face', slotWrong, 'slot zaehlt als Sitz, nicht die ID')
ok('seat_from_slot_faces_unique', new Set(slotFaces.values()).size === slotted.length
  ? [] : [`${new Set(slotFaces.values()).size}/${slotted.length}`], 'kein Sitz teilt ein Gesicht')
// Der Aufrufer selbst: der Fehler war die Zeile, nicht die Funktion.
const teamGrowthSource = readFileSync(path.join(UI_DIR, '..', 'web', 'TeamGrowth.jsx'), 'utf8')
ok('team_growth_passes_seat', /seat:\s*member\.slot/.test(teamGrowthSource)
  ? [] : ['TeamGrowth reicht den Sitz (`slot`) nicht als `seat` durch'])

// 6. Determinismus und Overflow -------------------------------------------
const again = assignPortraits(board.map(([id, role]) => ({ id, role })))
ok('deterministic', board.every(([id]) => again.get(id) === faces.get(id))
  ? [] : board.filter(([id]) => again.get(id) !== faces.get(id)).map(([id]) => id))
const overflow = assignPortraits(Array.from({ length: 34 }, (_, index) => ({ id: `o${index}`, role: 'basher' })))
ok('overflow_degrades', new Set(overflow.values()).size === POOL.length
  ? [] : [`${new Set(overflow.values()).size}/${POOL.length}`], 'mehr Agenten als Plaetze: Pool voll genutzt')

// 7. Namen kommen aus der Cast-Quelle, der Alias traegt denselben ----------
ok('names_seed', nameFor('orchestrator') === 'Shinon' && nameFor('editor') === 'Lhytaria'
  && nameFor('legacy-shinon') === 'Shinon'
  ? [] : [nameFor('orchestrator'), nameFor('editor'), nameFor('legacy-shinon')], 'Shinon/Lhytaria')

// 8. Drei Merkmale pro Gesicht --------------------------------------------
// Die Zusage dieser Runde: keine zwei Gesichter teilen mehr als ein Merkmal.
// Fantasy-Gattung ja, bekannte Figur nein — der Archetyp ist eine Gattung,
// kein Eigenname.
const markIds = Object.keys(PORTRAIT_MARKS)
ok('marks_cover', POOL.filter((id) => !PORTRAIT_MARKS[id]).map((id) => `fehlt: ${id}`)
  .concat(markIds.filter((id) => !POOL.includes(id)).map((id) => `verwaist: ${id}`)))
const badArchetype = markIds.filter((id) => {
  const value = PORTRAIT_MARKS[id].archetype
  return typeof value !== 'string' || value.trim().length < 3
})
ok('marks_archetype', badArchetype, `${markIds.length} Gattungen`)
const badCount = markIds.filter((id) => !Array.isArray(PORTRAIT_MARKS[id].marks)
  || PORTRAIT_MARKS[id].marks.length !== 3
  || PORTRAIT_MARKS[id].marks.some((mark) => typeof mark !== 'string' || !mark.trim()))
ok('marks_three', badCount, 'genau drei Merkmale je Gesicht')
const archetypes = markIds.map((id) => PORTRAIT_MARKS[id].archetype.toLowerCase())
ok('marks_archetype_unique', archetypes.length === new Set(archetypes).size
  ? [] : archetypes.filter((value, index) => archetypes.indexOf(value) !== index))
const triples = markIds.map((id) => [...PORTRAIT_MARKS[id].marks].map((mark) => mark.toLowerCase()).sort().join('|'))
ok('marks_unique', triples.length === new Set(triples).size
  ? [] : triples.filter((value, index) => triples.indexOf(value) !== index))
// Kein Paar darf zwei Merkmale teilen. Ein gemeinsames Motiv (Brille, Kette)
// ist erlaubt; zwei machen aus zwei Gesichtern eine Variante.
const collisions = []
for (let a = 0; a < markIds.length; a += 1) {
  for (let b = a + 1; b < markIds.length; b += 1) {
    const left = new Set(PORTRAIT_MARKS[markIds[a]].marks.map((mark) => mark.toLowerCase()))
    const shared = PORTRAIT_MARKS[markIds[b]].marks.filter((mark) => left.has(mark.toLowerCase()))
    if (shared.length > 1) collisions.push(`${markIds[a]}/${markIds[b]}: ${shared.join(', ')}`)
  }
}
ok('marks_pairwise', collisions, 'kein Paar teilt mehr als ein Merkmal')

console.log(`\n${failures.length === 0 ? 'Portrait-Pruefungen gruen' : 'Portrait-Pruefungen rot'} · ${passes} PASS, ${failures.length} FAIL`)
if (failures.length) {
  for (const failure of failures) console.error(`  · ${failure}`)
  process.exit(1)
}
