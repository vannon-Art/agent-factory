// Gilde: Modell/Provider-Identitaeten, XP- und Router-abhaengiges Team,
// CSV, Cap/Kompression und der eine Outjob. Eigene Temp-DB, kein Netz.
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const dir = mkdtempSync(path.join(tmpdir(), 'factory-guild-'))
process.env.FACTORY_DATA_DIR = dir
process.env.FACTORY_DB = path.join(dir, 'guild.db')

const { run, tx, closeDb } = await import('../lib/db.mjs')
const { upsertCatalogModel, removeFromPool } = await import('../lib/model-catalog.mjs')
const { reloadProviders, providers } = await import('../lib/providers.mjs')
const {
  GUILD_CAP, GUILD_TARGET, TEAM_SIZE, GUILD_CSV_HEADER, applyGuildOutjob, compressGuildPool, guildCsvPath,
  guildIdentityFor, guildLinesFor, guildSnapshot, guildIconNames, recordGuildTurn, selectGuildTeam,
  syncGuild,
} = await import('../lib/guild.mjs')

const results = []
const check = (name, faults, detail = '') => results.push({ name, ok: faults.length === 0, faults, detail })
const has = (text, needle) => String(text || '').includes(needle)

const MODELS = [
  'test/model-a', 'test/model-b', 'test/model-c', 'test/model-d',
  'test/model-e', 'test/model-f', 'test/model-g',
]
const ROLES = ['editor', 'thinker', 'test-agent', 'crosscheck', 'orchestrator', 'atomizer', 'team-lead']

for (const [index, model] of MODELS.entries()) {
  upsertCatalogModel('custom', {
    model,
    pool: true,
    contextWindow: 64000 + index * 32000,
    maxOutputTokens: 8192,
    priceIn: index === 0 ? 0 : 0.5 + index,
    priceOut: index === 0 ? 0 : 1 + index,
    free: index === 0,
  })
}
reloadProviders()

check('pool.models_visible', providers().find((p) => p.id === 'custom')?.models.filter((m) => m.pool).length === 7
  ? [] : ['custom pool nicht sichtbar'])

const seeded = syncGuild()
check('sync.created', seeded.created === GUILD_TARGET ? [] : [JSON.stringify(seeded)], `${seeded.created} Identitaeten`)
const snapshot = guildSnapshot()
check('snapshot.pool', snapshot.identities.length === GUILD_TARGET ? [] : [`identities=${snapshot.identities.length}`])
check('snapshot.team_twelve', snapshot.team.length === TEAM_SIZE ? [] : [`team=${snapshot.team.length}`])
check('snapshot.seats', snapshot.identities.every((entry) => entry.seat >= 1) &&
  snapshot.identities.some((entry) => entry.seat > 1) &&
  new Set(snapshot.identities.map((entry) => entry.key)).size === GUILD_TARGET
  ? [] : snapshot.identities.map((entry) => entry.key))
check('snapshot.names_unique', new Set(snapshot.identities.map((entry) => entry.name)).size === GUILD_TARGET
  ? [] : snapshot.identities.map((entry) => entry.name))
check('snapshot.ids_stable', snapshot.identities.every((entry) => entry.id.startsWith('gld_') && entry.key.includes('::'))
  ? [] : snapshot.identities.map((entry) => `${entry.id}/${entry.key}`))
check('snapshot.icons_known', snapshot.identities.every((entry) => guildIconNames().includes(entry.icon))
  ? [] : snapshot.identities.map((entry) => entry.icon))
check('snapshot.skills_own', snapshot.identities.every((entry) => entry.skills.length >= 3 && entry.skills.every((skill) => skill.level >= 1))
  ? [] : snapshot.identities.map((entry) => `${entry.name}:${entry.skills.length}`))
check('snapshot.lines_seeded', snapshot.identities.every((entry) => entry.lines.idle >= 1 && entry.lines.stage >= 1 && entry.lines.status >= 1)
  ? [] : snapshot.identities.map((entry) => `${entry.name}:${JSON.stringify(entry.lines)}`))

// Echte Jobs und Ledger-Fakten: XP und Router muessen die Rangfolge beeinflussen.
for (const [index, model] of MODELS.entries()) {
  const at = new Date(Date.now() - index * 60000).toISOString()
  run(
    `INSERT INTO jobs(id, role, task, model, provider, state, status, exit, contract, usage, created_at, finished_at, job_kind)
     VALUES (?, ?, ?, ?, 'custom', 'complete', 'complete', 0, '{"ok":true,"evidence":["guild-fixture"]}', ?, ?, ?, 'work')`,
    `guild-job-${index}`,
    ROLES[index],
    `Testauftrag ${index}`,
    model,
    JSON.stringify({ prompt_tokens: 100 + index, completion_tokens: 50 }),
    at, at,
  )
  run(
    `INSERT INTO progression_ledger(source_key, event_id, agent_id, role, category, xp_delta, outcome, reason, ref_id, meta, created_at)
     VALUES (?, NULL, NULL, ?, 'job_success', ?, 'success', ?, ?, '{}', ?)`,
    `manual:guild:${index}`,
    ROLES[index],
    10 * (index + 1),
    `Bonus ${index}`,
    `guild-job-${index}`,
    at,
  )
}
run(
  `INSERT INTO model_scores(scope, provider, model, attempts, valid, failures, total_ms, total_tokens, peak_tokens, contract_rejects, vector, updated_at)
   VALUES ('general', 'custom', 'test/model-a', 4, 4, 0, 1200, 800, 300, 0, ?, ?)`,
  JSON.stringify({ quality: 0.95, reliability: 0.95, speed: 0.9, efficiency: 0.9, availability: 1, contractValidity: 1 }),
  new Date().toISOString(),
)
run(
  `INSERT INTO model_scores(scope, provider, model, attempts, valid, failures, total_ms, total_tokens, peak_tokens, contract_rejects, vector, updated_at)
   VALUES ('general', 'custom', 'test/model-b', 3, 1, 2, 3000, 1800, 800, 1, ?, ?)`,
  JSON.stringify({ quality: 0.25, reliability: 0.25, speed: 0.4, efficiency: 0.5, availability: 0.4, contractValidity: 0.2 }),
  new Date().toISOString(),
)

// Skill-Outjobs sind Buchhaltung, keine Rollenarbeit. Fuenf davon duerfen die
// Identitaet nicht vom echten Work-Job wegziehen.
for (let i = 0; i < 5; i += 1) {
  run(
    `INSERT INTO jobs(id, role, task, model, provider, state, status, exit, usage, created_at, finished_at, job_kind)
     VALUES (?, 'thinker', ?, 'test/model-g', 'custom', 'complete', 'complete', 0, '{}', ?, ?, 'skill_outjob')`,
    `guild-skill-outjob-${i}`,
    `Outjob ${i}`,
    new Date().toISOString(),
    new Date().toISOString(),
  )
}

run(
  `INSERT INTO jobs(id, role, task, model, provider, state, status, exit, usage, created_at, finished_at, job_kind, contract_error)
   VALUES ('guild-contract-error', 'orchestrator', 'Kaputter Contract', 'test/model-e', 'custom', 'complete', 'complete', 0, '{}', ?, ?, 'work', 'invalid_contract')`,
  new Date().toISOString(),
  new Date().toISOString(),
)

const measured = guildSnapshot()
const first = measured.identities.find((entry) => entry.model === 'test/model-a')
const second = measured.identities.find((entry) => entry.model === 'test/model-b')
check('snapshot.xp_from_ledger', first?.xp >= 35 ? [] : [`xp=${first?.xp}`], `${first?.xp || 0} XP`)
check('snapshot.router_from_scores', first?.router?.attempts === 4 && first?.router?.valid === 4
  ? [] : [JSON.stringify(first?.router)])
check('snapshot.rank_xp_router', first && second && first.score > second.score
  ? [] : [`a=${first?.score} b=${second?.score}`])
check('team.contends', measured.team.some((entry) => entry.model === 'test/model-a')
  ? [] : measured.team.map((entry) => entry.model))
check('team.slots_unique', new Set(measured.team.map((entry) => entry.slot)).size === measured.team.length
  ? [] : measured.team.map((entry) => entry.slot))
const outjobRole = measured.identities.find((entry) => entry.model === 'test/model-g')
check('role.skill_outjob_ignored', outjobRole?.role === 'team-lead'
  ? [] : [`role=${outjobRole?.role}`])
const contractModel = measured.identities.find((entry) => entry.model === 'test/model-e')
check('stats.contract_error_not_clean', contractModel?.stats.completed === 1 && contractModel?.stats.failed === 1
  ? [] : [JSON.stringify(contractModel?.stats)])

// Ein Turn schreibt Status/Idle/Stage an dieselbe Identitaet, nicht an die Rolle.
const turn = recordGuildTurn({
  provider: 'custom',
  model: 'test/model-a',
  role: 'editor',
  result: 'die Gilde steht',
  followUp: 'den nächsten Lauf starten',
  stageText: 'Aela legt den Meissel an und tritt zurueck.',
  jobId: 'guild-turn-1',
})
check('turn.identity_bound', turn && has(turn.status, first?.name || '') && has(turn.stage, 'Meissel')
  ? [] : [JSON.stringify(turn)])
const afterTurn = guildSnapshot().identities.find((entry) => entry.model === 'test/model-a')
check('turn.latest_bound', has(afterTurn?.latest?.status, 'die Gilde steht') && afterTurn?.latest?.stage === 'Aela legt den Meissel an und tritt zurueck.'
  ? [] : [JSON.stringify(afterTurn?.latest)])

// Cap 100 pro Identitaet: auch viele Variationen sprengen den Deckel nicht.
// Die 130 Turns laufen in einer Transaktion; einzeln kostet jede Zeile ihren
// eigenen fsync und der Gate-Lauf reisst das Zeitbudget ohne fachlichen Grund.
tx(() => {
for (let i = 0; i < 130; i += 1) {
  recordGuildTurn({
    provider: 'custom',
    model: 'test/model-a',
    role: 'editor',
    result: `Variante ${i} ist durch`,
    followUp: `Variante ${i + 1} starten`,
    stageText: `Aela testet Variante ${i} mit eigener Kante.`,
    jobId: `guild-cap-${i}`,
  })
}
})
const capped = guildSnapshot().identities.find((entry) => entry.model === 'test/model-a')
check('pool.cap', (capped?.lines?.total || 0) <= GUILD_CAP ? [] : [`lines=${capped?.lines?.total}`], `${capped?.lines?.total || 0} Zeilen`)
// Beide Adressformen: stabile ID und identity_key. Der Key war vorher ein
// stiller No-op, weil er roh als identity_id in die Abfrage ging.
const byKey = compressGuildPool(first?.key)
check('pool.compress_key', byKey.identities[0]?.id === first?.id && byKey.identities[0]?.before > 0 && byKey.identities[0]?.after <= GUILD_CAP
  ? [] : [JSON.stringify(byKey)])
const compressed = compressGuildPool(first?.id)
check('pool.compress', compressed.cap === GUILD_CAP && compressed.identities[0]?.id === first?.id
  ? [] : [JSON.stringify(compressed)])

// CSV: dieselbe Identitaet, dieselben Skills, kein zweiter Zustand.
const csvFile = guildCsvPath()
check('csv.exists', existsSync(csvFile) ? [] : [csvFile])
const csv = existsSync(csvFile) ? readFileSync(csvFile, 'utf8') : ''
check('csv.header', csv.startsWith(GUILD_CSV_HEADER) ? [] : [csv.slice(0, 80)])
const csvLine = csv.split('\n').find((line) => line.includes(first?.id || '')) || ''
check('csv.identity', has(csvLine, first?.name || '') && has(csvLine, 'test/model-a') && has(csvLine, 'meissel') && !has(csvLine, 'lagebild')
  ? [] : [csvLine.slice(0, 220)])

// Outjob-Parsing/Anwendung bleibt ein einzelner, gepruefter Austausch. Ein
// leerer oder kaputter Outjob darf den gewachsenen Pool nicht loeschen.
const poolBeforeInvalid = guildLinesFor(first?.id).lines.length
let invalidRejected = false
try {
  applyGuildOutjob(first?.id, '{"lines":[]}')
} catch {
  invalidRejected = true
}
check('outjob.invalid_keeps_pool', invalidRejected && guildLinesFor(first?.id).lines.length === poolBeforeInvalid
  ? [] : [JSON.stringify({ invalidRejected, before: poolBeforeInvalid, after: guildLinesFor(first?.id).lines.length })])
const outjob = applyGuildOutjob(first?.id, '{"lines":[{"kind":"status","text":"Hey, ich bin Aela. Ich habe den Pool sortiert."},{"kind":"idle","text":"Die Bank ist frei."},{"kind":"stage","text":"Aela tritt vor."}]}')
check('outjob.apply', outjob.lines === 3 ? [] : [JSON.stringify(outjob)])
const afterOutjob = guildIdentityFor(first?.id)
check('outjob.exists', afterOutjob && afterOutjob.identity_key === first?.key ? [] : [JSON.stringify(afterOutjob)])
const outjobPool = guildLinesFor(first?.id)
check('outjob.idle', afterOutjob?.idle_line === 'Die Bank ist frei.' &&
  Array.isArray(outjobPool.identity?.skills) &&
  outjobPool.lines.some((line) => line.kind === 'idle' && line.text === 'Die Bank ist frei.')
  ? [] : [JSON.stringify({ idle: afterOutjob?.idle_line, skills: outjobPool.identity?.skills?.length })])
const stageOnly = applyGuildOutjob(first?.id, '{"lines":[{"kind":"stage","text":"Aela bleibt auf der Buehne."}]}')
const afterStageOnly = guildLinesFor(first?.id)
check('outjob.keeps_missing_kinds', stageOnly.lines === 1 &&
  afterStageOnly.lines.some((line) => line.kind === 'status' && line.text.includes('Pool sortiert')) &&
  afterStageOnly.lines.some((line) => line.kind === 'idle' && line.text === 'Die Bank ist frei.')
  ? [] : [JSON.stringify(afterStageOnly.lines.map((line) => line.kind))])

// Entfernen deaktiviert, loeschen zerstoert die Identitaet nicht.
removeFromPool('custom', 'test/model-g')
reloadProviders()
const afterRemove = guildSnapshot()
check('archive.inactive', afterRemove.identities.every((entry) => entry.model !== 'test/model-g')
  ? [] : afterRemove.identities.map((entry) => entry.model))
const archived = guildIdentityFor('custom::test/model-g')
check('archive.identity_kept', archived && archived.active === 0 ? [] : [JSON.stringify(archived)])
upsertCatalogModel('custom', { model: 'test/model-g', pool: true })
reloadProviders()
const readded = guildSnapshot()
const returned = readded.identities.find((entry) => entry.model === 'test/model-g')
check('archive.readd_same_name', returned && returned.name === archived?.name ? [] : [`${returned?.name} != ${archived?.name}`])

// Eine Runtime-Rolle ohne eigenes Profil darf nicht die Orchestrator-Skills
// erben: verwandtes Basisprofil plus eigener Rollen-Skill.
for (let i = 0; i < 5; i += 1) {
  run(
    `INSERT INTO jobs(id, role, task, model, provider, state, status, exit, usage, created_at, finished_at, job_kind)
     VALUES (?, 'code-researcher', ?, 'test/model-f', 'custom', 'complete', 'complete', 0, '{}', ?, ?, 'work')`,
    `guild-role-${i}`,
    `Recherche ${i}`,
    new Date().toISOString(),
    new Date().toISOString(),
  )
}
const unknownRole = guildSnapshot().identities.find((entry) => entry.model === 'test/model-f')
check('role.unknown_profile', unknownRole?.role === 'code-researcher' &&
  unknownRole?.roleLabel === 'Code-Recherche' &&
  unknownRole?.skills.some((skill) => skill.key === 'role:code-researcher') &&
  !unknownRole?.skills.some((skill) => skill.key === 'lagebild') &&
  unknownRole?.stage.includes('Code-Recherche') && !unknownRole?.stage.includes('Zerleger')
  ? [] : [JSON.stringify({ role: unknownRole?.role, label: unknownRole?.roleLabel, stage: unknownRole?.stage, skills: unknownRole?.skills?.map((skill) => skill.key) })])

// Headless-Turn fuer ein Modell, das erst nach dem letzten Snapshot in den
// Pool kam: recordGuildTurn muss die Identitaet selbst anlegen.
upsertCatalogModel('custom', { model: 'test/model-late', pool: true })
reloadProviders()
const lateTurn = recordGuildTurn({
  provider: 'custom',
  model: 'test/model-late',
  role: 'editor',
  result: 'spaet gestartet, trotzdem da',
  followUp: 'Naechster Zug?',
  jobId: 'late-turn-1',
})
const lateIdentity = guildIdentityFor('custom::test/model-late')
check('turn.lazy_identity', lateTurn && lateIdentity?.active === 1 && lateTurn.key === 'custom::test/model-late'
  ? [] : [JSON.stringify({ lateTurn, lateIdentity })])

// Reine Auswahlfunktion: erst Rollen-Vielfalt, dann Auffuellen.
const pure = selectGuildTeam([
  { key: 'a', role: 'editor', score: 0.9 },
  { key: 'b', role: 'editor', score: 0.8 },
  { key: 'c', role: 'thinker', score: 0.7 },
  { key: 'd', role: 'tester', score: 0.6 },
  { key: 'e', role: 'critic', score: 0.5 },
  { key: 'f', role: 'runner', score: 0.4 },
  { key: 'g', role: 'scout', score: 0.3 },
].sort((left, right) => right.score - left.score), 6)
check('select.roles_first', pure.map((entry) => entry.key).slice(0, 6).join(',') === 'a,c,d,e,f,g'
  ? [] : pure.map((entry) => entry.key).join(','))

// Legacy-Attribution sichtbar (Audit) + Outjob-Verdrahtung im Heartbeat.
{
  const { metricsForIdentities } = await import('../lib/guild/metrics.mjs')
  const { all: dbAll, get: dbGet } = await import('../lib/db.mjs')
  const at = new Date().toISOString()
  const rows = dbAll('SELECT * FROM guild_identities')
  const seat1 = rows.find((row) => row.provider === 'custom' && row.model === MODELS[0] && Number(row.seat || 1) === 1)
  const legacyBefore = metricsForIdentities(rows).get(seat1?.id)?.legacyAttributed || 0
  run(`INSERT INTO jobs(id, role, task, state, exit, provider, model, created_at)
       VALUES ('job-legacy-1', 'editor', 'Altbestand', 'complete', 0, 'custom', ?, ?)`, MODELS[0], at)
  const metrics = metricsForIdentities(rows)
  check('guild.legacy_attributed_visible', [
    ...(seat1 ? [] : ['kein Sitz 1']),
    ...(metrics.get(seat1?.id)?.legacyAttributed === legacyBefore + 1 ? [] : [`legacy=${metrics.get(seat1?.id)?.legacyAttributed} before=${legacyBefore}`]),
  ])
  run(`INSERT INTO jobs(id, role, task, state, exit, provider, model, guild_identity_id, created_at)
       VALUES ('job-bound-1', 'editor', 'Gebunden', 'complete', 0, 'custom', ?, ?, ?)`, MODELS[0], seat1.id, at)
  const metrics2 = metricsForIdentities(rows)
  check('guild.bound_not_legacy', [
    ...(metrics2.get(seat1.id)?.legacyAttributed === legacyBefore + 1 ? [] : [`legacy=${metrics2.get(seat1.id)?.legacyAttributed}`]),
  ])
  const { runOverdueGuildOutjobs, guildIdentityFor } = await import('../lib/guild.mjs')
  const identity = guildIdentityFor(seat1.id)
  for (let i = 0; i < GUILD_CAP + 5; i += 1) {
    run(`INSERT INTO guild_lines(id, identity_id, kind, text, source, dedupe_key, created_at) VALUES (?, ?, 'status', ?, 'test', ?, ?)`,
      `line-cap-${i}`, identity.id, `Zeile ${i} mit etwas Text`, `cap-${i}`, at)
  }
  const stubChat = async () => ({
    content: JSON.stringify({ lines: Array.from({ length: 10 }, (_, i) => ({ kind: 'status', text: `Verdichtet ${i}` })) }),
    model: MODELS[0], provider: 'custom',
  })
  const stubRoute = () => ({ routes: [{ providerId: 'custom', model: { id: MODELS[0] } }] })
  const ran = await runOverdueGuildOutjobs({ limit: 1, deps: { chat: stubChat, chooseRoute: stubRoute } })
  const after = Number(dbGet('SELECT COUNT(*) AS n FROM guild_lines WHERE identity_id = ?', identity.id)?.n || 0)
  check('guild.outjob_compresses_over_cap', [
    ...(ran.length === 1 ? [] : [`ran=${ran.length}`]),
    ...(after <= GUILD_CAP && after < GUILD_CAP + 5 ? [] : [`lines=${after}`]),
  ])
  const ranAgain = await runOverdueGuildOutjobs({ limit: 1, deps: { chat: stubChat, chooseRoute: stubRoute } })
  check('guild.outjob_quiet_below_cap', [
    ...(ranAgain.length === 0 ? [] : [`ran=${ranAgain.length}`]),
  ])
}

const failed = results.filter((entry) => !entry.ok)
for (const entry of results) {
  console.log(`${entry.ok ? 'PASS' : 'FAIL'}  ${entry.name}${entry.detail ? ` — ${entry.detail}` : ''}`)
  if (!entry.ok) for (const fault of entry.faults) console.log(`      ${fault}`)
}
console.log(`\nGilde: ${results.length - failed.length}/${results.length} PASS`)

closeDb()
rmSync(dir, { recursive: true, force: true })
process.exit(failed.length ? 1 : 0)
