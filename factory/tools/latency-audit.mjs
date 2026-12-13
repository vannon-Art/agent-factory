// READ-ONLY-Messwerkzeug. Es liest ausschliesslich Zeilen aus der Live-DB und
// schreibt nur die zwei Artefaktdateien (artifacts/latency-audit.json/.md).
// Kein INSERT, kein UPDATE, kein DELETE, kein Netzwerkzugriff.
// Jede Abfrage ist einzeln gekapselt: eine fehlende Tabelle oder Spalte erzeugt
// eine Notiz und die Zahl 0, keinen Stacktrace.
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { all, DB_FILE } from '../lib/db.mjs'

// Der Bericht gehoert in den Baum, nicht auf einen Rechner: kein absoluter Pfad
// mit Benutzername. Relativ zum Arbeitsverzeichnis, in dem das Werkzeug laeuft.
const relativeDb = path.relative(process.cwd(), DB_FILE).split(path.sep).join('/')

const OUT_DIR = 'artifacts'
mkdirSync(OUT_DIR, { recursive: true })

const notes = []

// --- kleine Helfer ---------------------------------------------------------

const str = (value) => (value === null || value === undefined ? '' : String(value))
const num = (value) => {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

// Eine Abfrage, die nicht die ganze Messung toeten darf.
function safeAll(sql, label) {
  try {
    return all(sql)
  } catch (error) {
    notes.push(`${label}: ${error.message}`)
    return []
  }
}

// Spalten einer Tabelle. Fehlt die Tabelle, ist die Menge leer.
function tableColumns(table) {
  try {
    return new Set(all(`PRAGMA table_info(${table})`).map((row) => str(row.name)))
  } catch (error) {
    notes.push(`PRAGMA table_info(${table}): ${error.message}`)
    return new Set()
  }
}

// Nearest-Rank-Perzentil auf einer sortierten Liste, ganzzahlig in ms.
export function percentile(sorted, p) {
  if (!sorted.length) return 0
  const rank = Math.ceil((p / 100) * sorted.length)
  const index = Math.min(sorted.length - 1, Math.max(0, rank - 1))
  return Math.round(sorted[index])
}

const share = (part, total) => (total > 0 ? Number(((part / total) * 100).toFixed(1)) : 0)

const safeJson = (value) => {
  try {
    return value ? JSON.parse(value) || {} : {}
  } catch {
    return {}
  }
}

// --- 1. Latenz je Provider|Modell aus routing.done -------------------------
// Quelle: events.type='routing.done', Felder data.ms, data.provider,
// data.modell, data.tokens und data.status.

const doneEvents = safeAll(
  "SELECT data FROM events WHERE type = 'routing.done'",
  "events routing.done",
)
  .map((row) => safeJson(row.data))
  .filter((data) => num(data.ms) > 0)

const byModel = new Map()
for (const data of doneEvents) {
  const key = `${str(data.provider) || 'unbekannt'}|${str(data.modell) || 'unbekannt'}`
  if (!byModel.has(key)) byModel.set(key, [])
  byModel.get(key).push({ ms: num(data.ms), tokens: num(data.tokens) })
}

const latencyModels = [...byModel.entries()]
  .map(([key, calls]) => {
    const [provider, model] = key.split('|')
    const sorted = calls.map((call) => call.ms).sort((a, b) => a - b)
    const withTokens = calls.filter((call) => call.ms > 500 && call.tokens > 0)
    const tokensPerSecond = withTokens.length
      ? Math.round(withTokens.reduce((sum, call) => sum + call.tokens / (call.ms / 1000), 0) / withTokens.length)
      : 0
    return {
      provider,
      model,
      calls: calls.length,
      p50: percentile(sorted, 50),
      p90: percentile(sorted, 90),
      max: Math.round(sorted[sorted.length - 1] || 0),
      over20s: calls.filter((call) => call.ms > 20000).length,
      over20sShare: share(calls.filter((call) => call.ms > 20000).length, calls.length),
      tokensPerSecond,
    }
  })
  .sort((a, b) => b.p50 - a.p50)

const allLatency = doneEvents.map((data) => num(data.ms)).sort((a, b) => a - b)
const latency = {
  source: "events.type='routing.done' -> data.ms, data.provider, data.modell, data.tokens",
  calls: allLatency.length,
  p50: percentile(allLatency, 50),
  p90: percentile(allLatency, 90),
  max: Math.round(allLatency[allLatency.length - 1] || 0),
  over20s: allLatency.filter((ms) => ms > 20000).length,
  byModel: latencyModels,
}

// --- 2. Verschwendete Calls aus routing.rotation ---------------------------
// Quelle: events.type='routing.rotation', Felder data.provider, data.status,
// data.key. Bezugsgroesse: events.type='routing.pick'.

const rotations = safeAll(
  "SELECT at, data FROM events WHERE type = 'routing.rotation'",
  "events routing.rotation",
).map((row) => ({ at: row.at, ...safeJson(row.data) }))

const pickCount = safeAll(
  "SELECT seq FROM events WHERE type = 'routing.pick'",
  "events routing.pick",
).length

const countBy = (items, keyOf) => {
  const out = {}
  for (const item of items) {
    const key = keyOf(item) || 'unbekannt'
    out[key] = (out[key] || 0) + 1
  }
  return Object.fromEntries(Object.entries(out).sort((a, b) => b[1] - a[1]))
}

const rotation = {
  source: "events.type='routing.rotation' -> data.provider, data.status, data.key; Nenner: events.type='routing.pick'",
  total: rotations.length,
  picks: pickCount,
  shareOfPicks: share(rotations.length, pickCount),
  byProvider: countBy(rotations, (item) => str(item.provider)),
  byStatus: countBy(rotations, (item) => str(item.status)),
  byKey: countBy(rotations, (item) => str(item.key)),
}

// Ein Key, der nur 401 liefert, ist teurer als ein langsamer Call: jede
// Rotation kostet einen vollen Roundtrip. Deshalb hier die 401-Quote je Key.
const rot401 = rotations.filter((item) => num(item.status) === 401)
const keys401 = countBy(rot401, (item) => str(item.key))
rotation.keys401 = Object.fromEntries(Object.entries(keys401).map(([key, count]) => [key, { rotations401: count }]))

// --- 3. Schritte je Job aus routing.pick -----------------------------------
// Quelle: events.type='routing.pick', Feld data.jobId.

const picks = safeAll(
  "SELECT data FROM events WHERE type = 'routing.pick'",
  "events routing.pick",
).map((row) => safeJson(row.data))

const perJob = {}
for (const pick of picks) {
  const jobId = str(pick.jobId)
  if (!jobId) continue
  perJob[jobId] = (perJob[jobId] || 0) + 1
}
const stepCounts = Object.values(perJob)
const histogram = { '1': 0, '2-3': 0, '4-6': 0, '7-10': 0, '11+': 0 }
for (const count of stepCounts) {
  if (count <= 1) histogram['1'] += 1
  else if (count <= 3) histogram['2-3'] += 1
  else if (count <= 6) histogram['4-6'] += 1
  else if (count <= 10) histogram['7-10'] += 1
  else histogram['11+'] += 1
}

const steps = {
  source: "events.type='routing.pick' -> data.jobId",
  jobs: stepCounts.length,
  picks: stepCounts.reduce((sum, count) => sum + count, 0),
  mean: stepCounts.length
    ? Number((stepCounts.reduce((sum, count) => sum + count, 0) / stepCounts.length).toFixed(1))
    : 0,
  histogram,
}

// --- 4. Vagheit in Jobs ----------------------------------------------------
// Quelle: jobs.result und jobs.result_preview gegen das Muster; Gegenprobe:
// jobs.contract_error und jobs.error. Kein Schema-Check lehnt je wegen
// Unschaerfe ab, deshalb ist der Fehlerfeld-Anteil die entscheidende Zahl.

const VAGUE_RE = /konkret|vage|unklar|praezis|präzis|mehrdeutig|unkonkret|nachfrag|clarif|spezifizier/i

const jobColumns = tableColumns('jobs')
const jobSelect = (name) => (jobColumns.has(name) ? name : `NULL AS ${name}`)
const jobRows = jobColumns.size
  ? safeAll(
      `SELECT id, ${jobSelect('role')}, ${jobSelect('parent_id')}, ${jobSelect('acceptance')},
              ${jobSelect('contract_error')}, ${jobSelect('error')},
              ${jobSelect('result_preview')}, ${jobSelect('result')}
         FROM jobs`,
      'jobs',
    )
  : []

const vagueJobs = jobRows.filter(
  (job) => VAGUE_RE.test(str(job.result)) || VAGUE_RE.test(str(job.result_preview)),
)
const vagueInErrorField = vagueJobs.filter(
  (job) => VAGUE_RE.test(str(job.contract_error)) || VAGUE_RE.test(str(job.error)),
)

const vagueness = {
  source: 'jobs.result, jobs.result_preview gegen /konkret|vage|unklar|praezis|mehrdeutig|unkonkret|nachfrag|clarif|spezifizier/i; Gegenprobe jobs.contract_error, jobs.error',
  jobs: jobRows.length,
  matched: vagueJobs.length,
  matchedShare: share(vagueJobs.length, jobRows.length),
  inErrorFields: vagueInErrorField.length,
  inErrorFieldsShare: share(vagueInErrorField.length, jobRows.length),
}

// --- 5. Abnahme (acceptance) ----------------------------------------------
// Quelle: jobs.acceptance, getrennt nach Manager-Rollen und Kind-Jobs
// (jobs.parent_id gesetzt), plus missions.acceptance.

const MANAGER_ROLES = new Set(['orchestrator', 'department-manager', 'team-lead'])
const hasAcceptance = (value) => str(value).trim().length > 0

const managerJobs = jobRows.filter((job) => MANAGER_ROLES.has(str(job.role)))
const childJobs = jobRows.filter((job) => str(job.parent_id).trim().length > 0)

const missionColumns = tableColumns('missions')
const missionRows = missionColumns.has('acceptance')
  ? safeAll('SELECT acceptance FROM missions', 'missions')
  : []

const acceptance = {
  source: 'jobs.acceptance, jobs.role, jobs.parent_id; missions.acceptance',
  jobs: {
    total: jobRows.length,
    withAcceptance: jobRows.filter((job) => hasAcceptance(job.acceptance)).length,
  },
  manager: {
    roles: [...MANAGER_ROLES],
    total: managerJobs.length,
    withAcceptance: managerJobs.filter((job) => hasAcceptance(job.acceptance)).length,
  },
  child: {
    total: childJobs.length,
    withAcceptance: childJobs.filter((job) => hasAcceptance(job.acceptance)).length,
  },
  missions: {
    total: missionRows.length,
    withAcceptance: missionRows.filter((row) => hasAcceptance(row.acceptance)).length,
  },
}

// --- Bericht ---------------------------------------------------------------

const report = {
  generatedAt: new Date().toISOString(),
  database: relativeDb,
  mode: 'read-only',
  latency,
  rotation,
  steps,
  vagueness,
  acceptance,
  notes,
}

writeFileSync(`${OUT_DIR}/latency-audit.json`, `${JSON.stringify(report, null, 2)}\n`)

const md = [
  '# Latenz-Audit',
  '',
  `Generated: ${report.generatedAt}`,
  `DB: ${report.database} (nur gelesen)`,
  '',
  '## 1. Latenz je Provider|Modell',
  '',
  `Quelle: ${latency.source}`,
  '',
  `Calls: **${latency.calls}** · p50 **${latency.p50} ms** · p90 **${latency.p90} ms** · max **${latency.max} ms** · ueber 20 s: **${latency.over20s}**`,
  '',
  '| Provider | Modell | Calls | p50 | p90 | max | >20 s | tok/s |',
  '|---|---|---:|---:|---:|---:|---:|---:|',
  ...latencyModels.map(
    (row) =>
      `| ${row.provider} | ${row.model} | ${row.calls} | ${row.p50} ms | ${row.p90} ms | ${row.max} ms | ${row.over20sShare}% | ${row.tokensPerSecond} |`,
  ),
  '',
  '## 2. Verschwendete Calls (Rotation)',
  '',
  `Quelle: ${rotation.source}`,
  '',
  `Rotationen: **${rotation.total}** von **${rotation.picks}** Picks = **${rotation.shareOfPicks}%**`,
  '',
  '| Provider | Rotationen |',
  '|---|---:|',
  ...Object.entries(rotation.byProvider).map(([key, count]) => `| ${key} | ${count} |`),
  '',
  '| Status | Rotationen |',
  '|---|---:|',
  ...Object.entries(rotation.byStatus).map(([key, count]) => `| ${key} | ${count} |`),
  '',
  '| Key | Rotationen |',
  '|---|---:|',
  ...Object.entries(rotation.byKey).map(([key, count]) => `| ${key} | ${count} |`),
  '',
  '## 3. Schritte je Job',
  '',
  `Quelle: ${steps.source}`,
  '',
  `Jobs mit Picks: **${steps.jobs}** · Picks gesamt: **${steps.picks}** · Mittel: **${steps.mean}**`,
  '',
  '| Picks | Jobs |',
  '|---|---:|',
  ...Object.entries(histogram).map(([key, count]) => `| ${key} | ${count} |`),
  '',
  '## 4. Vagheit',
  '',
  `Quelle: ${vagueness.source}`,
  '',
  `Jobs: **${vagueness.jobs}** · mit Vagheits-Marker: **${vagueness.matched}** (${vagueness.matchedShare}%) · davon in contract_error/error: **${vagueness.inErrorFields}** (${vagueness.inErrorFieldsShare}%)`,
  '',
  '## 5. Abnahme',
  '',
  `Quelle: ${acceptance.source}`,
  '',
  `| Gruppe | Jobs | mit acceptance |`,
  '|---|---:|---:|',
  `| alle | ${acceptance.jobs.total} | ${acceptance.jobs.withAcceptance} |`,
  `| Manager-Rollen | ${acceptance.manager.total} | ${acceptance.manager.withAcceptance} |`,
  `| Kind-Jobs | ${acceptance.child.total} | ${acceptance.child.withAcceptance} |`,
  `| Missions | ${acceptance.missions.total} | ${acceptance.missions.withAcceptance} |`,
  '',
  ...(notes.length ? ['## Notizen', '', ...notes.map((note) => `- ${note}`), ''] : []),
  '',
  '## Dateien',
  '',
  '- `artifacts/latency-audit.json`',
  '- `artifacts/latency-audit.md`',
  '',
].join('\n')

writeFileSync(`${OUT_DIR}/latency-audit.md`, md)

// Kurze Zusammenfassung fuer die Shell.
const summary = [
  'latency-audit (read-only)',
  `  calls ${latency.calls} | p50 ${latency.p50} ms | p90 ${latency.p90} ms | max ${latency.max} ms | >20s ${latency.over20s}`,
  `  models ${latencyModels.length}`,
  `  rotations ${rotation.total}/${rotation.picks} picks (${rotation.shareOfPicks}%) | 401 ${rot401.length}`,
  `  steps/job mean ${steps.mean} | jobs ${steps.jobs} | ${JSON.stringify(histogram)}`,
  `  vague ${vagueness.matched}/${vagueness.jobs} (${vagueness.matchedShare}%) | in contract_error/error ${vagueness.inErrorFields}`,
  `  acceptance ${acceptance.jobs.withAcceptance}/${acceptance.jobs.total} | manager ${acceptance.manager.withAcceptance}/${acceptance.manager.total} | child ${acceptance.child.withAcceptance}/${acceptance.child.total} | missions ${acceptance.missions.withAcceptance}/${acceptance.missions.total}`,
  ...(notes.length ? notes.map((note) => `  NOTE ${note}`) : []),
  `  files ${OUT_DIR}/latency-audit.json, ${OUT_DIR}/latency-audit.md`,
].join('\n')

console.log(summary)
