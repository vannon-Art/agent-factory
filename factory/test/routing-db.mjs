// Prueft die gelernte Modellbewertung mit einer isolierten DB. Keine Secrets,
// keine Modellaufrufe; der temporaere Baum wird im finally entfernt.
import path from 'node:path'
import { rm, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.routing-check')
await rm(TMP, { recursive: true, force: true })
await mkdir(TMP, { recursive: true })
process.env.FACTORY_DATA_DIR = path.relative(ROOT, TMP)
process.env.FACTORY_DB = path.relative(ROOT, path.join(TMP, 'factory.db'))
process.env.FACTORY_RPM_LIMIT = '10'

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

try {
  const { refreshModelScore, modelScores, chooseRoute } = await import('../lib/model-router.mjs')
  const { run: seedRun } = await import('../lib/db.mjs')
  // Kein EMA-Seeding mehr (Audit): echte Job-Zeilen + der Ledger-Pfad, den
  // der Daemon bei jedem Job-Ende faehrt (`recordJobOutcome`).
  const seedOutcome = (id, valid) => {
    const t0 = '2026-12-13T10:00:00.000Z'
    const t1 = valid ? '2026-12-13T10:00:00.500Z' : '2026-12-13T10:00:01.000Z'
    seedRun(
      `INSERT INTO jobs(id, role, task, state, status, exit, provider, model, started_at, finished_at, usage, created_at)
       VALUES (?, 'thinker', 'Plan', 'complete', ?, ?, 'stub', 'stub-model', ?, ?, ?, ?)`,
      id, valid ? 'complete' : 'invalid_contract', valid ? 0 : 95, t0, t1,
      JSON.stringify({ prompt_tokens: valid ? 1000 : 100, completion_tokens: 0 }), t0,
    )
  }
  seedOutcome('job-seed-1', false)
  refreshModelScore({ scope: 'planning', provider: 'stub', model: 'stub-model' })
  const first = modelScores('planning')[0]
  seedOutcome('job-seed-2', true)
  const second = refreshModelScore({ scope: 'planning', provider: 'stub', model: 'stub-model' })
  seedOutcome('job-seed-3', true)
  const third = refreshModelScore({ scope: 'planning', provider: 'stub', model: 'stub-model' })
  const scores = modelScores('planning')
  const row = scores[0]
  ok('scores.persist', scores.length === 1 && row.attempts === 3, JSON.stringify({ attempts: row?.attempts }))
  ok('scores.valid', row.valid === 2 && row.contractRejects === 1, JSON.stringify({ valid: row?.valid, contractRejects: row?.contractRejects }))
  ok('scores.vector', row.vector.quality > first.vector.quality && row.vector.quality > 0.5, JSON.stringify(row.vector))
  ok('scores.ledger_growth', third.vector.reliability > second.vector.reliability && third.vector.availability > 0.6, JSON.stringify(third.vector))
  ok('scores.scope', row.scope === 'planning', row.scope)

  // Ein Provider ohne Key bleibt als explizit aktives Ziel sichtbar, damit der
  // Fallback-Trace nicht verschluckt wird; ein fremder Provider ohne Key nicht.
  // S1: Der Kandidatenvorrat kommt aus dem Pool, nicht aus einer Liste.
  // Ohne explizite Pool-Auswahl gibt es keine Route mehr; die Fixture waehlt
  // die beiden Mistral-Modelle bewusst aus, statt Template-Routing anzunehmen.
  const { upsertCatalogModel } = await import('../lib/model-catalog.mjs')
  upsertCatalogModel('mistral', { model: 'mistral-large-latest', pool: true })
  upsertCatalogModel('mistral', { model: 'mistral-small-latest', pool: true })
  const route = chooseRoute({ role: 'test-agent', task: 'test', providerId: 'mistral', config: { routeStrategy: 'spread' } })
  ok('route.pinned_no_key', route?.providerId === 'mistral', route?.providerId || 'keine Route')
  const multi = chooseRoute({ role: 'test-agent', task: 'test', providerId: 'mistral', config: { routeStrategy: 'spread' } })
  ok('route.all_models', multi?.alternatives?.some((candidate) => candidate.providerId === 'mistral'), JSON.stringify(multi?.alternatives || []))

  // Schluesselfenster (Audit): liegt das Budget ueber dem Restfenster, wird
  // genau der Rest gewartet — nicht 1000 ms und nicht 5000 ms.
  const { createKeyWaiter } = await import('../lib/llm/key-wait.mjs')
  const { get: dbGet } = await import('../lib/db.mjs')
  const busyError = Object.assign(new Error('keys_busy'), { waitMs: 120 })
  process.env.FACTORY_KEY_WAIT_MS = '500'
  const waiter = createKeyWaiter({ config: {}, jobId: 'job-keywait', role: 'thinker' })
  const firstWait = await waiter({ error: busyError, route: { providerId: 'stub' }, limitSeen: false, lastRoute: true })
  const waits = dbGet("SELECT MAX(json_extract(data, '$.waitMs')) AS maxWait, MAX(json_extract(data, '$.erstesFenster')) AS firstFlag FROM events WHERE type = 'routing.key_wait' AND json_extract(data, '$.jobId') = 'job-keywait'")
  ok('keywait.window_not_truncated', firstWait === true && Number(waits?.maxWait) === 120 && Number(waits?.firstFlag) === 1, JSON.stringify(waits))
  // Budget unter dem Restfenster: der ERSTE Versuch wartet nur das Budget, der
  // zweite gibt auf. Vorher wurde das erste Fenster voll gewartet — bei 250 ms
  // Budget und einem 300-s-Fenster hiess das 297 s Schlaf und ein Job, der den
  // Testabbruch ueberlebte (`rpm-window` belegt den Fall). Ein Budget, das den
  // ersten Versuch nicht bindet, ist kein Budget.
  process.env.FACTORY_KEY_WAIT_MS = '50'
  const bounded = createKeyWaiter({ config: {}, jobId: 'job-keywait-bounded', role: 'thinker' })
  const boundedFirst = await bounded({ error: busyError, route: { providerId: 'stub' }, limitSeen: false, lastRoute: true })
  const boundedSecond = await bounded({ error: busyError, route: { providerId: 'stub' }, limitSeen: false, lastRoute: true })
  const boundedWaits = dbGet("SELECT MAX(json_extract(data, '$.waitMs')) AS maxWait FROM events WHERE type = 'routing.key_wait' AND json_extract(data, '$.jobId') = 'job-keywait-bounded'")
  ok('keywait.budget_binds',
    boundedFirst === true && boundedSecond === false && Number(boundedWaits?.maxWait) === 50,
    `${boundedFirst}/${boundedSecond} · ${JSON.stringify(boundedWaits)}`)
  const limited = createKeyWaiter({ config: {}, jobId: 'job-keywait-2', role: 'thinker' })
  const limitedError = Object.assign(new Error('keys_busy'), { waitMs: 30 })
  const limitedFirst = await limited({ error: limitedError, route: { providerId: 'stub' }, limitSeen: true, lastRoute: false })
  const limitedSecond = await limited({ error: limitedError, route: { providerId: 'stub' }, limitSeen: true, lastRoute: false })
  ok('keywait.limit_seen_single_attempt', limitedFirst === true && limitedSecond === false, `${limitedFirst}/${limitedSecond}`)
} finally {
  const { closeDb } = await import('../lib/db.mjs')
  closeDb()
  await rm(TMP, { recursive: true, force: true })
}

if (failed) process.exit(1)
console.log('Routing-DB-Prüfungen grün')
