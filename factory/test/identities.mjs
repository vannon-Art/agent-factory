// Identitaeten: CSV-Seed, Ton, Status-Dialog, Idle-Satz, Buehnen-Text, Cap und
// Kompression. Eigene Temp-DB, kein Netz, kein Provider.
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = mkdtempSync(path.join(tmpdir(), 'factory-identities-'))
process.env.FACTORY_DATA_DIR = dir
process.env.FACTORY_DB = path.join(dir, 'identities.db')

const {
  CAST_PERSONAS, POOL_CAP, applyIdentityOutjob, assertPersonaSkillOwner, bindPersonaAgent,
  canPersonaWork, compressPool, composeIdle, composeStage, composeStatus, grantPersonaWorkPermit,
  identityFor, identityPool, identitiesList, parseIdentityOutjobResponse, personaById,
  personaLearningScope, readIdentityCsv, recordLine, recordTurnIdentity, revokePersonaWorkPermit,
  seedIdentities, seedPersonas, updateIdentity,
} = await import('../lib/identities.mjs')
const { closeDb, get, run } = await import('../lib/db.mjs')
const { roleIdentity } = await import('../ui/cast.js')
const { MISSION_STAGES } = await import('../lib/mission/stages.mjs')

const results = []
const check = (name, faults, detail = '') => results.push({ name, ok: faults.length === 0, faults, detail })
const has = (text, needle) => String(text || '').includes(needle)

// 1. Seed aus der Cast-Quelle, CSV als Spiegel ------------------------------
const csv = readIdentityCsv()
// Die CSV ist der Spiegel der Cast-Quelle, nicht eine eigene Liste. Vorher stand
// hier die Zahl 17: eine Kopie, die bei jeder neuen Rolle falsch war.
const { DEFAULT_IDENTITIES } = await import('../lib/identities.mjs')
check('seed.csv_rows', csv.length === DEFAULT_IDENTITIES.length ? [] : [`csv=${csv.length} cast=${DEFAULT_IDENTITIES.length}`], `${csv.length} Zeilen, ${DEFAULT_IDENTITIES.length} im Cast`)

const seeded = seedIdentities()
const shinon = seeded.find((entry) => entry.role === 'orchestrator')
check('seed.shinon', shinon && shinon.name === 'Shinon' && shinon.tone === 'trocken'
  ? [] : [`shinon=${JSON.stringify(shinon)}`], shinon ? `${shinon.name}/${shinon.tone}` : 'fehlt')
check('seed.all_named', seeded.every((entry) => entry.name && entry.tone)
  ? [] : seeded.filter((entry) => !entry.name || !entry.tone).map((entry) => entry.role))

// 1a. Eine Person, ein Name: die Alias-Rolle erbt den Namen der Kernrolle.
const twin = roleIdentity('evil-twin')
const twinAlias = roleIdentity('legacy-lillith')
check('seed.one_name_per_person',
  twin.name === 'Lillith' && twinAlias.name === twin.name &&
  identityFor('evil-twin')?.name === twin.name && identityFor('legacy-lillith')?.name === twin.name
    ? [] : [JSON.stringify({ twin, twinAlias })],
  'evil-twin und legacy-lillith, ein Name')

// Der Name ist ueberall `Lillith`. Ein einzelnes l ist ein Tippfehler, kein
// zweiter Charakter; der Scan laeuft ueber den Quellbaum, nicht ueber Prosa.
const typoFiles = []
const walkSources = (root) => {
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const full = path.join(root, entry.name)
    if (entry.isDirectory()) walkSources(full)
    else if (/\.(mjs|js|json|csv)$/.test(entry.name) && /\bLilith\b/.test(readFileSync(full, 'utf8'))) typoFiles.push(full)
  }
}
walkSources(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'lib'))
check('seed.name_spelled_lillith', typoFiles.length === 0 ? [] : typoFiles, typoFiles.join(', '))
check('seed.stage_title_named_lillith',
  MISSION_STAGES.find((stage) => stage.id === 'plan-review')?.title.includes('Lillith')
    ? [] : [MISSION_STAGES.find((stage) => stage.id === 'plan-review')?.title || 'fehlt'])

// 1b. Persona-Schicht (P9): Existenz ist keine Arbeitserlaubnis -------------
const personas = seedPersonas()
// Der Auto-Merge hat hier eine zweite `shinon`-Konstante erzeugt (Identitaets-
// zeile oben, Persona hier). Eigener Name, damit die Datei ueberhaupt parst.
const shinonPersona = personaById('shinon')
check('persona.seeded',
  CAST_PERSONAS.length === 1 && personas.length === 1 && shinonPersona?.name === 'Shinon' &&
  shinonPersona?.role === 'orchestrator' && shinonPersona?.active === true &&
  identityFor('orchestrator')?.name === 'Shinon' &&
  identityFor('orchestrator')?.persona?.name === 'Shinon'
    ? [] : [JSON.stringify({ personas, shinonPersona, identity: identityFor('orchestrator') })],
  'eine Figur, Name Shinon; kein zweiter Name')
check('persona.no_default_permit',
  canPersonaWork('shinon', 'orchestrator').reason === 'no_permit'
    ? [] : [JSON.stringify(canPersonaWork('shinon', 'orchestrator'))],
  'Cast allein vergibt keine Arbeit')
let deniedBind = null
try { bindPersonaAgent('shinon', 'agent-persona-a') } catch (error) { deniedBind = error }
check('persona.bind_requires_permit',
  deniedBind?.code === 'persona_work_denied' ? [] : [deniedBind?.code || 'kein Fehler'])
const granted = grantPersonaWorkPermit({
  personaId: 'shinon', grantedBy: 'Felix', reason: 'P9 Abnahme',
})
check('persona.permit_explicit',
  granted.allowed === true && granted.permit?.grantedBy === 'Felix'
    ? [] : [JSON.stringify(granted)])
check('persona.permit_role_bound',
  canPersonaWork('shinon', 'editor').reason === 'role_mismatch'
    ? [] : [JSON.stringify(canPersonaWork('shinon', 'editor'))])
run('INSERT INTO agents(id, role, owner, state, created_at) VALUES (?, ?, ?, ?, ?)',
  'agent-persona-a', 'orchestrator', 'test', 'active', new Date().toISOString())
const bound = bindPersonaAgent('shinon', 'agent-persona-a')
check('persona.agent_bound',
  bound?.agentId === 'agent-persona-a' ? [] : [JSON.stringify(bound)])

// Zweite Persona nur als Isolationsfixture: gleiche Rolle, eigener Agent,
// eigener Lernstand. Kein Cast-Eintrag, keine automatische Erlaubnis.
const fixtureAt = new Date().toISOString()
run(
  `INSERT INTO personas(id, role, name, asset_id, accent, active, created_at, updated_at)
   VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
  'shinon-test', 'orchestrator', 'Shinon Test', 'shinon-test', '#6ef7c8', fixtureAt, fixtureAt,
)
grantPersonaWorkPermit({ personaId: 'shinon-test', grantedBy: 'test', reason: 'Isolation' })
run('INSERT INTO agents(id, role, owner, state, created_at) VALUES (?, ?, ?, ?, ?)',
  'agent-persona-b', 'orchestrator', 'test', 'active', fixtureAt)
bindPersonaAgent('shinon-test', 'agent-persona-b')
const addSkill = (id, agentId, key) => run(
  `INSERT INTO agent_skills
   (id, agent_id, role, skill_key, name, short_label, icon, domain, origin_work,
    level, xp, next_xp, is_secret_power, power_value, fused_from, slot_index, created_at, updated_at)
   VALUES (?, ?, 'orchestrator', ?, ?, ?, '◆', 'test', 'fixture', 1, 0, 30, 0, 10, '[]', 0, ?, ?)`,
  id, agentId, key, key, key.slice(0, 12), fixtureAt, fixtureAt,
)
addSkill('skill-persona-a', 'agent-persona-a', 'persona-a-skill')
addSkill('skill-persona-b', 'agent-persona-b', 'persona-b-skill')
const scopeA = personaLearningScope('shinon')
const scopeB = personaLearningScope('shinon-test')
check('persona.learning_isolated',
  scopeA.isolated && scopeB.isolated && scopeA.skills.length === 1 && scopeB.skills.length === 1 &&
  scopeA.skills[0].skillKey === 'persona-a-skill' && scopeB.skills[0].skillKey === 'persona-b-skill'
    ? [] : [JSON.stringify({ scopeA, scopeB })])
let crossSkill = null
try { assertPersonaSkillOwner('shinon', 'skill-persona-b') } catch (error) { crossSkill = error }
check('persona.skill_scope_guard',
  crossSkill?.code === 'persona_skill_scope' ? [] : [crossSkill?.code || 'kein Fehler'])
const revoked = revokePersonaWorkPermit('shinon')
check('persona.revoked',
  revoked.changed === true && canPersonaWork('shinon', 'orchestrator').reason === 'revoked'
    ? [] : [JSON.stringify({ revoked, after: canPersonaWork('shinon', 'orchestrator') })])
const orphanSkills = Number(get(
  'SELECT COUNT(*) AS n FROM agent_skills WHERE agent_id NOT IN (SELECT id FROM agents)',
).n)
check('persona.no_orphan_skill', orphanSkills === 0 ? [] : [`orphan=${orphanSkills}`])
let orphanRejected = false
try {
  run(
    `INSERT INTO agent_skills(id, agent_id, role, skill_key, name, short_label, domain, origin_work, created_at, updated_at)
     VALUES ('skill-orphan', 'agent-does-not-exist', 'editor', 'orphan', 'Orphan', 'Orphan', 'test', 'fixture', ?, ?)`,
    fixtureAt, fixtureAt,
  )
} catch { orphanRejected = true }
check('persona.orphan_skill_guard', orphanRejected ? [] : ['Orphan-Skill wurde akzeptiert'])

// 2. Ton formt den Dialog, die Daten bleiben ------------------------------
const dry = composeStatus({ name: 'Shinon', tone: 'trocken', result: 'die Tests sind gruen', followUp: 'den Push freigeben' })
const warm = composeStatus({ name: 'Lhytaria', tone: 'bestimmt', result: 'die Tests sind gruen', followUp: 'den Push freigeben' })
check('status.content', has(dry, 'Shinon') && has(dry, 'die Tests sind gruen') && has(dry, 'den Push freigeben') ? [] : [dry])
check('status.tone_differs', dry !== warm ? [] : ['beide Toene liefern denselben Satz'])
const noFollow = composeStatus({ name: 'Jenova', tone: 'trocken', result: 'der Pool ist leer' })
check('status.no_followup', has(noFollow, 'Jenova') && has(noFollow, 'der Pool ist leer') ? [] : [noFollow])

// 3. Idle-Satz und Buehnen-Text --------------------------------------------
const idle = composeIdle({ name: 'Sora', tone: 'neugierig' })
check('idle.generic', idle.length > 20 && !has(idle, 'Job') ? [] : [idle])
const stage = composeStage({ name: 'Hana', tone: 'ruhig', summary: 'der Beleg ist geprueft' })
check('stage.compose', has(stage, 'Hana') && has(stage, 'Beleg ist geprueft') ? [] : [stage])
const dirtyStage = composeStage({
  name: 'Eskus', tone: 'trocken',
  summary: 'Atomizer-Plan sb-01..sb-06 in 3 Teamaufträge (static-analyst ×2, team-lead ×1) zerlegt; out/storyboard-check-report.json fehlt (ENOENT), 5/6 Steps haben Kontext-Verifikation, build-graph.mjs-Zeilenanker und out/-Schreibzugriff offen.',
})
check('stage.no_model_dump',
  !dirtyStage.includes('ENOENT') && !dirtyStage.includes('/') && !dirtyStage.includes(':') && dirtyStage.includes('drei') ? [] : [dirtyStage])

// 4. Ein Turn schreibt Status, Idle und Buehne -----------------------------
const turn = recordTurnIdentity({
  role: 'editor',
  result: 'die Tests sind gruen',
  followUp: 'den Push freigeben',
  stageText: 'Lhytaria legt den Meissel an und tritt zurueck.',
  jobId: 'job-test-1',
})
check('turn.composed', turn && has(turn.status, 'Lhytaria') && has(turn.status, 'die Tests sind gruen') ? [] : [JSON.stringify(turn)])
check('turn.stage_from_contract', turn?.stage === 'Lhytaria legt den Meissel an und tritt zurueck.' ? [] : [turn?.stage])
const editorPool = identityPool('editor')
check('turn.pool_has_three', ['status', 'idle', 'stage'].every((kind) => editorPool.some((line) => line.kind === kind))
  ? [] : editorPool.map((line) => line.kind))

// 5. Wiederholung ist idempotent ------------------------------------------
recordTurnIdentity({
  role: 'editor',
  result: 'die Tests sind gruen',
  followUp: 'den Push freigeben',
  stageText: 'Lhytaria legt den Meissel an und tritt zurueck.',
  jobId: 'job-test-2',
})
const afterRepeat = identityPool('editor').length
check('turn.dedupe', afterRepeat === editorPool.length ? [] : [`vorher=${editorPool.length} nachher=${afterRepeat}`])

// 6. Cap 100 und deterministische Kompression ------------------------------
for (let i = 0; i < 130; i += 1) {
  recordLine({ role: 'editor', kind: 'stage', text: `Lhytaria testet die Variante ${i} mit einem eigenen Satz.`, tone: 'bestimmt' })
}
const beforeCompress = identityPool('editor').length
check('pool.cap', beforeCompress <= POOL_CAP ? [] : [`pool=${beforeCompress}`], `${beforeCompress} Zeilen`)
const compressed = compressPool('editor')
check('pool.compress_report', compressed.roles[0]?.role === 'editor' && compressed.totalRemoved >= 0
  ? [] : [JSON.stringify(compressed)])
check('pool.after_compress', identityPool('editor').length <= POOL_CAP ? [] : ['ueber Cap'])

// 7. CSV-Export ------------------------------------------------------------
const exportFile = path.join(dir, 'agent-identities.csv')
check('csv.export_exists', existsSync(exportFile) ? [] : [exportFile])
const exported = existsSync(exportFile) ? readFileSync(exportFile, 'utf8') : ''
check('csv.export_content', has(exported, 'Shinon') && has(exported, 'orchestrator') ? [] : [exported.slice(0, 80)])
check('csv.header', exported.startsWith('role,name,tone,idle_line,stage_text') ? [] : [exported.slice(0, 40)])

// 8. Outjob-Parsing und Anwendung -----------------------------------------
const parsed = parseIdentityOutjobResponse('```json\n{"lines":[{"kind":"status","text":"Hey, ich bin Lhytaria."},{"kind":"idle","text":"Die Bank ist frei."},{"kind":"stage","text":"Lhytaria tritt vor."}]}\n```')
check('outjob.parse', parsed.length === 3 && parsed[0].kind === 'status' ? [] : [JSON.stringify(parsed)])
let parseFailed = false
try { parseIdentityOutjobResponse('kein json') } catch { parseFailed = true }
check('outjob.parse_rejects', parseFailed ? [] : ['kaputtes JSON akzeptiert'])
const applied = applyIdentityOutjob('editor', '{"lines":[{"kind":"status","text":"Hey, ich bin Lhytaria."},{"kind":"idle","text":"Die Bank ist frei."},{"kind":"stage","text":"Lhytaria tritt vor."}]}')
check('outjob.apply', applied.lines === 3 && identityPool('editor').length === 3 ? [] : [JSON.stringify(applied)])

// 9. Cast-Felder sind gesperrt, Prosa bleibt editierbar --------------------
let lockedTone = false
try { updateIdentity('editor', { tone: 'knapp' }) } catch (error) { lockedTone = error.code === 'cast_locked' }
check('identity.cast_locked_tone', lockedTone ? [] : ['Ton liess sich ueberschreiben'])
let lockedName = false
try { updateIdentity('orchestrator', { name: 'Kuro' }) } catch (error) { lockedName = error.code === 'cast_locked' }
check('identity.cast_locked_name', lockedName ? [] : ['Name liess sich ueberschreiben'])
const updated = updateIdentity('editor', { idleLine: 'Die Bank ist frei.' })
check('identity.update_prose', updated.idleLine === 'Die Bank ist frei.' ? [] : [updated.idleLine])
const afterUpdate = readFileSync(exportFile, 'utf8')
check('identity.csv_after_update', has(afterUpdate, 'editor,Lhytaria,bestimmt') ? [] : [afterUpdate.split('\n').find((line) => line.startsWith('editor')) || ''])
check('identity.unknown_null', identityFor('gibt-es-nicht') === null ? [] : ['unbekannte Rolle liefert eine Zeile'])

// 10. Kein zweiter Zustand: Liste und Einzelzugriff stimmen ----------------
const list = identitiesList()
check('identities.list', list.length === DEFAULT_IDENTITIES.length ? [] : [`liste=${list.length} cast=${DEFAULT_IDENTITIES.length}`])

// Bootstrap in der Startkette (Audit): fuellt Katalog/Cast/Gilde/Team und
// ist beim zweiten Lauf idempotent (keine zweiten Zeilen).
const { ensureBootstrap } = await import('../tools/bootstrap.mjs')
const bootFirst = ensureBootstrap()
check('bootstrap.fills_empty_db', [
  ...(bootFirst.ok ? [] : ['nicht ok']),
  ...(bootFirst.catalogCreated.length > 0 ? [] : ['kein Katalog']),
  ...(bootFirst.cast.personas > 0 ? [] : ['keine Personas']),
  ...(bootFirst.guild.active > 0 ? [] : ['keine Gilde']),
  ...(bootFirst.guild.team > 0 ? [] : ['kein Team']),
])
const bootSecond = ensureBootstrap()
check('bootstrap.idempotent', [
  ...(bootSecond.ok ? [] : ['zweiter Lauf nicht ok']),
  ...(bootSecond.catalogCreated.length === 0 ? [] : [`erneut ${bootSecond.catalogCreated.length} Katalogzeilen`]),
])

// 11. Identitaet und Fortschritt: Bindung statt Namenswechsel ---------------
// Ein Modellwechsel aendert die Ausfuehrungsbindung, nie den `agent_key`.
const { insertAgent } = await import('../lib/agent-repo.mjs')
const { recordAgentWorkTelemetry } = await import('../lib/skill-telemetry.mjs')
const stableAgent = insertAgent('editor', 'test', 'model-a', 'agnes', { agentKey: 'identity-stable-regression' })
run('UPDATE agents SET model = ?, provider = ? WHERE id = ?', 'model-b', 'nvidia', stableAgent.id)
const rebound = get('SELECT agent_key, model, provider FROM agents WHERE id = ?', stableAgent.id)
check('identity.agent_key_stable_on_model_switch',
  rebound?.agent_key === 'identity-stable-regression' && rebound.model === 'model-b' && rebound.provider === 'nvidia'
    ? [] : [JSON.stringify(rebound)])

// Kein XP und kein Skill ohne Ereignis: die Telemetrie bucht nur, was im
// Ledger steht; ein Job ohne Fortschritts-Event bleibt bei 0.
const xpOf = () => Number(get('SELECT COALESCE(SUM(xp_delta), 0) AS xp FROM progression_ledger WHERE agent_id = ?', stableAgent.id)?.xp || 0)
const skillCountOf = () => Number(get('SELECT COUNT(*) AS n FROM agent_skills WHERE agent_id = ?', stableAgent.id)?.n || 0)
const xpBefore = xpOf()
const skillsBefore = skillCountOf()
recordAgentWorkTelemetry(
  { id: 'job-identity-no-event', role: 'editor', state: 'complete', status: 'complete', exit: 0, contract_error: 0, usage: '{}' },
  { agentId: stableAgent.id },
)
const noEvent = get('SELECT xp_delta FROM agent_work_telemetry WHERE job_id = ?', 'job-identity-no-event')
check('identity.no_xp_without_event',
  Number(noEvent?.xp_delta || 0) === 0 && xpOf() === xpBefore && skillCountOf() === skillsBefore
    ? [] : [JSON.stringify({ xp_delta: noEvent?.xp_delta, xpBefore, xpAfter: xpOf(), skillsBefore, skillsAfter: skillCountOf() })])

const failed = results.filter((entry) => !entry.ok)
for (const entry of results) {
  console.log(`${entry.ok ? 'PASS' : 'FAIL'}  ${entry.name}${entry.detail ? ` — ${entry.detail}` : ''}`)
  if (!entry.ok) for (const fault of entry.faults) console.log(`      ${fault}`)
}
console.log(`\nIdentitaeten: ${results.length - failed.length}/${results.length} PASS`)

closeDb()
rmSync(dir, { recursive: true, force: true })
process.exit(failed.length ? 1 : 0)
