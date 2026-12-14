// Jeder Lauf zieht den naechsten integrierten Testfall. Kein Dauerlauf derselben
// isolierten Assertion: jeder Fall beruehrt mindestens zwei Schichten (DB/Job,
// Routing, Session, Hierarchie, Mission). Der Zaehler liegt ausserhalb von
// factory/test/.tmp, weil e2e dieses Verzeichnis vor jedem Lauf leert.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'

// Nicht vom Aufrufverzeichnis abhängen: Runner und Serverpfad bleiben stabil.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
// Checkout-spezifisch, damit zwei Arbeitsbäume nicht denselben Zähler teilen.
const checkoutTag = createHash('sha1').update(ROOT).digest('hex').slice(0, 8)
const TEST_STATE = process.env.FACTORY_TEST_STATE || path.join(os.tmpdir(), `agent-factory-rotation-${checkoutTag}.db`)
const requested = process.env.FACTORY_TEST_CASE
const requestedId = process.env.FACTORY_TEST_CASE_ID

// Seit dem Modell-Pool ist ein Template-Modell nicht automatisch routbar:
// nur pool=true ist eine Routing-Entscheidung. Die Rotation muss ihren Pool
// deshalb explizit aufbauen, sonst prueft sie einen leeren Katalog und wird
// aus dem falschen Grund rot.
async function seedMistralPool() {
  const { upsertCatalogModel } = await import('../lib/model-catalog.mjs')
  const { reloadProviders } = await import('../lib/providers.mjs')
  upsertCatalogModel('mistral', { model: 'mistral-large-latest', pool: true })
  upsertCatalogModel('mistral', { model: 'mistral-small-latest', pool: true })
  // upsertCatalogModel schreibt nur die DB. Ohne Reload sieht der bereits
  // geladene Provider-Cache die Pool-Zeilen nicht — genau dieser Cache war
  // die Ursache fuer den leeren Katalog.
  reloadProviders()
}

const CASES = [
  {
    id: 'routing-hot-peak-pinned',
    layers: 'routing-policy + model-router DB + Job-Queue',
    async run() {
      const { refreshModelScore, chooseRoute, modelScores } = await import('../lib/model-router.mjs')
      const { enqueue } = await import('../lib/orchestrator.mjs')
      const { createSession } = await import('../lib/session-repo.mjs')
      const { run } = await import('../lib/db.mjs')
      await seedMistralPool()
      // Beide Kandidaten haben identische Tokens/Qualität; nur der Peak
      // unterscheidet sie. Sonst gewinnt das große Modell allein über die
      // Effizienz und der Test wäre grün, obwohl die Peak-Logik kaputt ist.
      // Echte Job-Zeilen + Ledger-Pfad statt EMA-Seeding (Audit).
      const seedValid = (id, model) => run(
        `INSERT INTO jobs(id, role, task, state, status, exit, provider, model, started_at, finished_at, usage, created_at)
         VALUES (?, 'thinker', 'Plan', 'complete', 'complete', 0, 'mistral', ?, '2026-12-13T10:00:00.000Z', '2026-12-13T10:00:00.500Z', ?, '2026-12-13T10:00:00.000Z')`,
        id, model, JSON.stringify({ prompt_tokens: 1000, completion_tokens: 0 }),
      )
      seedValid('job-rot-large', 'mistral-large-latest')
      seedValid('job-rot-small', 'mistral-small-latest')
      refreshModelScore({ scope: 'planning', provider: 'mistral', model: 'mistral-large-latest' })
      refreshModelScore({ scope: 'planning', provider: 'mistral', model: 'mistral-small-latest' })
      run(`UPDATE model_scores SET peak_tokens = 24000 WHERE provider = 'mistral' AND model = 'mistral-large-latest'`)
      const hot = modelScores('planning').find((entry) => entry.model === 'mistral-large-latest')
      assert.ok(hot && hot.peakTokens >= 24000, `Peak fehlt: ${hot?.peakTokens}`)
      const route = chooseRoute({ role: 'thinker', task: 'Plan', providerId: 'mistral', config: { routeStrategy: 'spread' } })
      assert.equal(route?.providerId, 'mistral', `Provider-Pin verloren: ${route?.providerId}`)
      assert.ok(route.reasons?.hotPenalty > 0, `Hot-Penalty fehlt: ${route.reasons?.hotPenalty}`)
      assert.equal(route.model.id, 'mistral-small-latest', `Hot-Peak wurde nicht abgewertet: ${route.model.id}`)
      const hotAlternative = route.alternatives.find((entry) => entry.model === 'mistral-large-latest')
      assert.ok(hotAlternative, 'heißes Alternativmodell fehlt')
      assert.ok(route.score > hotAlternative.score, `heißes Modell wurde nicht schlechter bewertet: ${route.score} vs ${hotAlternative.score}`)
      const session = createSession({ name: 'Rotation Hot Peak', project: 'factory' })
      const job = await enqueue({ role: 'thinker', task: 'Plan', model: route.model.id, sessionId: session.id })
      assert.equal(job.sessionId, session.id)
      assert.equal(job.model, route.model.id, 'Router-Entscheidung landet nicht im Job')
      return `peak=${hot.peakTokens} model=${route.model.id} session=${session.id.slice(-6)}`
    },
  },
  {
    id: 'routing-provider-model-candidates',
    layers: 'Provider-Pin + zweites Modell + Job-Persistenz',
    async run() {
      const { chooseRoute } = await import('../lib/model-router.mjs')
      const { enqueue } = await import('../lib/orchestrator.mjs')
      const { createSession } = await import('../lib/session-repo.mjs')
      await seedMistralPool()
      const route = chooseRoute({ role: 'test-agent', task: 'test', providerId: 'mistral', config: { routeStrategy: 'spread' } })
      assert.equal(route?.providerId, 'mistral', 'expliziter Provider wurde nicht gepinnt')
      assert.ok(route.alternatives.some((candidate) => candidate.providerId === 'mistral' && candidate.model === 'mistral-small-latest'), 'zweites Mistral-Modell fehlt')
      const session = createSession({ name: 'Rotation All Models', project: 'factory' })
      const job = await enqueue({ role: 'test-agent', task: 'Rotation All Models', model: route.model.id, sessionId: session.id })
      assert.ok(job.id.startsWith('job-'), 'Job nicht persistiert')
      assert.equal(job.model, route.model.id, 'Router-Modell nicht im Job')
      assert.equal(job.sessionId, session.id, 'Session nicht im Job')
      return `model=${route.model.id} alt=${route.alternatives.length}`
    },
  },
  {
    id: 'hierarchy-dedupe-second-level',
    layers: 'dispatch_job + SQLite jobs.parent_id + Session',
    async run() {
      const { createSession } = await import('../lib/session-repo.mjs')
      const { run, get } = await import('../lib/db.mjs')
      const { execTool } = await import('../lib/tools.mjs')
      const session = createSession({ name: 'Rotation Hierarchie', project: 'factory' })
      run(`INSERT INTO jobs(id, role, task, state, created_at, session_id) VALUES ('job-rot-parent', 'orchestrator', 'Rotation', 'running', ?, ?)`, new Date().toISOString(), session.id)
      // Seit 3530769 ist die Abnahme Pflicht (dispatch.mjs, validateEntries).
      // Dieser Fall stammt aus der Zeit davor und rief ohne `acceptance`; er
      // scheiterte deshalb an der Pflichtpruefung und nie an der Hierarchie.
      const args = {
        role: 'department-manager',
        task: 'Abteilung Rotation.',
        acceptance: 'Kind haengt am Parent, Grosskind am Kind, Replay legt kein zweites Kind an.',
      }
      // Der leere Aufruf ist die Gegenprobe: die Pflicht muss greifen, bevor
      // irgendeine Zeile entsteht. Ein gruener Pfad ohne diese Probe wuerde
      // eine fehlende Abnahme nur verschweigen.
      const missing = await execTool('dispatch_job', { role: 'department-manager', task: 'Abteilung Rotation.' }, { role: 'orchestrator', jobId: 'job-rot-parent', sessionId: session.id })
        .then(() => '', (error) => String(error?.message || error))
      assert.match(missing, /acceptance fehlt/, `Pflicht-Abnahme greift nicht: ${missing || 'Aufruf wurde angenommen'}`)
      assert.equal(get('SELECT COUNT(*) AS n FROM jobs WHERE parent_id = ?', 'job-rot-parent')?.n, 0, 'abgelehnter Aufruf hat trotzdem ein Kind geschrieben')
      const child = await execTool('dispatch_job', args, { role: 'orchestrator', jobId: 'job-rot-parent', sessionId: session.id })
      assert.equal(get('SELECT acceptance FROM jobs WHERE id = ?', child.id)?.acceptance, args.acceptance, 'Abnahme fehlt am Kind')
      const duplicate = await execTool('dispatch_job', args, { role: 'orchestrator', jobId: 'job-rot-parent', sessionId: session.id })
      assert.equal(duplicate.id, child.id, 'Dedupe fehlt')
      assert.equal(duplicate.deduped, true, 'Replay wurde nicht als Dedupe gemeldet')
      assert.equal(get('SELECT parent_id FROM jobs WHERE id = ?', child.id)?.parent_id, 'job-rot-parent')
      const grandchild = await execTool('dispatch_job', { role: 'team-lead', task: 'Team Rotation.', acceptance: 'Teamauftrag steht unter dem Abteilungsjob.' }, { role: 'department-manager', jobId: child.id, sessionId: session.id })
      assert.ok(grandchild.id.startsWith('job-'), 'zweite Ebene fehlt')
      assert.equal(get('SELECT parent_id FROM jobs WHERE id = ?', grandchild.id)?.parent_id, child.id, 'Großkind hängt nicht am Kind')
      return `child=${child.id.slice(-6)} dedupe=${duplicate.deduped} depth=2`
    },
  },
  {
    id: 'mission-stage-handoff-and-gate',
    layers: 'Mission + Contract-Gate + Job-Baum + Prompt-Handoff',
    async run() {
      const { createSession } = await import('../lib/session-repo.mjs')
      const { startMission, advanceMissions, getMission } = await import('../lib/mission.mjs')
      const { run, get } = await import('../lib/db.mjs')
      const contract = JSON.stringify({ role: 'orchestrator', status: 'complete', summary: 'ok', evidence: ['test'], scope: 'Rotation', acceptance: 'Gate' })
      const session = createSession({ name: 'Rotation Mission', project: 'factory' })
      const started = await startMission({ goal: 'Rotation Mission.', sessionId: session.id })
      run(`UPDATE jobs SET state = 'complete', exit = 0, contract = ?, finished_at = ? WHERE id = ?`, contract, new Date().toISOString(), started.job.id)
      run(`INSERT INTO jobs(id, role, task, state, exit, contract, result_preview, created_at, parent_id, session_id)
           VALUES ('job-rot-plan-child', 'code-researcher', 'Kind', 'complete', 0, ?, 'ROTATION-HANDOFF', ?, ?, ?)`,
        JSON.stringify({ role: 'code-researcher', status: 'complete', summary: 'gelesen', evidence: [], board: { state: 'idle', summary: 'ok', openTasks: [], knownIssues: [], checked: ['orchestrator'], handoff: 'keine' } }),
        new Date().toISOString(), started.job.id, session.id)
      await advanceMissions()
      const mission = getMission(started.mission.id)
      assert.equal(mission.stage, 'plan-review', `Stufe ${mission.stage}: ${mission.stages[0].error}`)
      const task = get('SELECT task FROM jobs WHERE id = ?', mission.stages[1].jobId)?.task || ''
      assert.ok(task.includes('ROTATION-HANDOFF'), 'Vorstufen-Ergebnis fehlt im Prompt')
      // Negativfall im selben Lauf: ohne Contract darf die naechste Stufe nicht starten.
      const gateSession = createSession({ name: 'Rotation Gate Negativ', project: 'factory' })
      const invalid = await startMission({ goal: 'Rotation Gate Negativ.', sessionId: gateSession.id })
      run(`UPDATE jobs SET state = 'complete', exit = 0, finished_at = ? WHERE id = ?`, new Date().toISOString(), invalid.job.id)
      await advanceMissions()
      const invalidMission = getMission(invalid.mission.id)
      assert.equal(invalidMission.state, 'blocked', `Contract-Gate offen: ${invalidMission.state}`)
      assert.match(invalidMission.stages[0].error || '', /Contract/)
      return `stage=${mission.stage} handoff=ok gate=blocked`
    },
  },
  {
    id: 'daemon-http-session-mission',
    layers: 'echter Daemon + HTTP-Session/Mission + Job-Persistenz',
    async run() {
      const { startDaemon } = await import('./daemon-fixture.mjs')
      const daemon = await startDaemon({ root: ROOT, dataDir: process.env.FACTORY_DATA_DIR, name: 'daemon', env: { FACTORY_WORKERS: '0' }, attempts: 60 })
      const { port, base } = daemon
      try {
        await daemon.ready()
        const headers = { 'content-type': 'application/json', origin: base }
        const created = await fetch(`${base}/api/sessions`, { method: 'POST', headers, body: JSON.stringify({ name: 'Rotation Daemon', project: 'factory' }), signal: AbortSignal.timeout(10000) })
        assert.equal(created.status, 201, `Session HTTP ${created.status}`)
        const session = await created.json()
        assert.ok(typeof session.id === 'string' && session.id.length > 0, `Session-ID fehlt: ${JSON.stringify(session).slice(0, 200)}`)
        const started = await fetch(`${base}/api/missions`, { method: 'POST', headers, body: JSON.stringify({ goal: 'Rotation Daemon Mission.', sessionId: session.id }), signal: AbortSignal.timeout(10000) })
        const rawMission = await started.text()
        assert.equal(started.status, 201, `Mission HTTP ${started.status}: ${rawMission.slice(0, 300)}`)
        const payload = JSON.parse(rawMission)
        assert.equal(payload.mission?.state, 'running', `Mission ${payload.mission?.state}`)
        assert.equal(payload.mission?.stage, 'plan', `Stufe ${payload.mission?.stage}`)
        assert.equal(payload.mission?.stages?.length, 7, 'sieben Stufen fehlen')
        assert.equal(payload.mission?.sessionId, session.id, 'Mission hängt nicht an der HTTP-Session')
        const fetched = await fetch(`${base}/api/missions/${encodeURIComponent(payload.mission.id)}`, { signal: AbortSignal.timeout(10000) })
        assert.equal(fetched.status, 200, `Mission GET ${fetched.status}`)
        const again = await fetched.json()
        assert.equal(again.id, payload.mission.id)
        return `port=${port} session=${session.id.slice(-6)} mission=${payload.mission.stage}`
      } finally {
        await daemon.stop()
      }
    },
  },
  {
    id: 'session-budget-rebudget',
    layers: 'Session-Pruning + Digest + Rebudget + Model-Router + Job-Persistenz',
    async run() {
      const { createSession, recordSessionNote, sessionDigest, getSession, rebudgetSession } = await import('../lib/session-repo.mjs')
      const { enqueue } = await import('../lib/orchestrator.mjs')
      const { fitPromptText } = await import('../lib/orchestrator.mjs')
      const { chooseRoute } = await import('../lib/model-router.mjs')
      const { run } = await import('../lib/db.mjs')
      const session = createSession({ name: 'Rotation Budget', project: 'factory', budgetBytes: 900 })
      recordSessionNote({ sessionId: session.id, role: 'orchestrator', status: 'complete', weight: 1, contract: { summary: 'WICHTIG: Budgetentscheidung bleibt sichtbar.', evidence: ['factory/config.json:1'] } })
      for (let i = 0; i < 12; i += 1) {
        recordSessionNote({ sessionId: session.id, role: 'code-researcher', status: 'blocked', weight: 0.1, contract: { summary: `Kleiner Sammler ${i}: ${'x'.repeat(80)}`, evidence: [] } })
      }
      const stored = getSession(session.id)
      assert.ok(stored.bytes <= stored.budgetBytes, `Session ueber Budget: ${stored.bytes}/${stored.budgetBytes}`)
      const digest = sessionDigest(session.id, 500)
      assert.ok(digest.bytes <= 500 && digest.budget <= 500, `Digest ueber Budget: ${digest.bytes}/${digest.budget}`)
      assert.ok(digest.text.includes('WICHTIG'), 'wichtige Notiz wurde verdraengt')
      assert.ok(digest.dropped > 0, 'keine Verdraengung gemeldet')
      const rebudgeted = rebudgetSession(session.id, { budgetBytes: 512, modelContextWindow: 1000 })
      assert.ok(rebudgeted.budget <= 512, `Rebudget zu gross: ${rebudgeted.budget}`)
      assert.ok(rebudgeted.session.bytes <= rebudgeted.session.budgetBytes, `Rebudget nicht persistiert: ${rebudgeted.session.bytes}/${rebudgeted.session.budgetBytes}`)
      assert.ok(rebudgeted.digest.bytes <= rebudgeted.budget, `Rebudget-Digest zu gross: ${rebudgeted.digest.bytes}/${rebudgeted.budget}`)
      assert.ok(rebudgeted.digest.text.includes('WICHTIG'), 'Rebudget hat die wichtige Notiz verloren')
      const trimmed = fitPromptText('ä'.repeat(2000), 512)
      assert.ok(trimmed.trimmed && Buffer.byteLength(trimmed.text, 'utf8') <= 512, 'Prompt-Kompression ueber Budget')
      await seedMistralPool()
      const route = chooseRoute({ role: 'thinker', task: 'Rotation Budget', providerId: 'mistral', config: { routeStrategy: 'pinned' }, contextBytes: rebudgeted.digest.bytes })
      assert.ok(route?.model?.id, 'Router fand keine Route fuer den Budget-Job')
      const job = await enqueue({ role: 'thinker', task: 'Rotation Budget', model: route.model.id, sessionId: session.id })
      assert.equal(job.sessionId, session.id, 'Budget-Job haengt nicht an der Session')
      assert.equal(job.model, route.model.id, 'Router-Modell landet nicht im Budget-Job')
      // Fault-Injektion fuer den Nachweis: die persistierte Session wird nach
      // dem echten Pfad absichtlich verbogen; nur die Assertion kann das sehen.
      if (process.env.FACTORY_TEST_FAULT === 'session-budget-rebudget') {
        run('UPDATE sessions SET budget_bytes = 900 WHERE id = ?', session.id)
      }
      assert.equal(getSession(session.id).budgetBytes, rebudgeted.budget, 'persistiertes Session-Budget weicht ab')
      return `budget=${rebudgeted.budget} bytes=${rebudgeted.session.bytes} dropped=${digest.dropped}`
    },
  },
  {
    id: 'compression-rebudget',
    layers: 'Compression + Modellfenster-Rebudget + Model-Router + Job-Session',
    async run() {
      const { createSession, recordSessionNote, sessionDigest, getSession, rebudgetSession } = await import('../lib/session-repo.mjs')
      const { enqueue } = await import('../lib/orchestrator.mjs')
      const { fitPromptText } = await import('../lib/orchestrator.mjs')
      const { chooseRoute } = await import('../lib/model-router.mjs')
      const { run } = await import('../lib/db.mjs')
      const session = createSession({ name: 'Rotation Compression', project: 'factory', budgetBytes: 4000 })
      recordSessionNote({ sessionId: session.id, role: 'orchestrator', status: 'complete', weight: 1, contract: { summary: 'KERN: Diese Entscheidung muss die Kompression ueberleben.', evidence: ['factory/lib/mission.mjs:1'] } })
      for (let i = 0; i < 20; i += 1) {
        recordSessionNote({ sessionId: session.id, role: 'code-researcher', status: 'partial', weight: 0.2, contract: { summary: `Detail ${i}: ${'y'.repeat(140)}`, evidence: [] } })
      }
      const before = getSession(session.id)
      const compressed = rebudgetSession(session.id, { modelContextWindow: 700 })
      assert.ok(compressed.budget <= 2100, `Modellfenster-Rebudget zu gross: ${compressed.budget}`)
      assert.ok(compressed.session.bytes <= compressed.session.budgetBytes, `Compression nicht persistiert: ${compressed.session.bytes}/${compressed.session.budgetBytes}`)
      assert.ok(compressed.digest.text.includes('KERN'), 'Kern-Entscheidung wurde komprimiert weggeworfen')
      assert.ok(compressed.digest.bytes <= compressed.budget, `Compression-Digest zu gross: ${compressed.digest.bytes}/${compressed.budget}`)
      const tight = rebudgetSession(session.id, { budgetBytes: 700, modelContextWindow: 100000 })
      assert.equal(tight.budget, 700, 'Session-Rebudget wurde nicht auf 700 gesetzt')
      assert.ok(tight.digest.bytes <= 700 && tight.session.bytes <= 700, 'enges Rebudget verletzt')
      assert.ok(tight.digest.text.includes('KERN'), 'Kern-Entscheidung fehlt im engen Digest')
      const fitted = fitPromptText('z'.repeat(4000), 1024)
      assert.ok(fitted.trimmed && Buffer.byteLength(fitted.text, 'utf8') <= 1024, 'Prompt-Compression verletzt')
      await seedMistralPool()
      const route = chooseRoute({ role: 'compress', task: 'Rotation Compression', providerId: 'mistral', config: { routeStrategy: 'pinned' }, contextBytes: tight.digest.bytes })
      assert.ok(route?.model?.id, 'Router fand keine Route fuer den Compression-Job')
      const job = await enqueue({ role: 'compress', task: 'Rotation Compression', model: route.model.id, sessionId: session.id })
      assert.equal(job.sessionId, session.id, 'Compression-Job haengt nicht an der Session')
      assert.equal(job.model, route.model.id, 'Router-Modell landet nicht im Compression-Job')
      if (process.env.FACTORY_TEST_FAULT === 'compression-rebudget') {
        run('UPDATE sessions SET budget_bytes = 4000 WHERE id = ?', session.id)
      }
      assert.equal(getSession(session.id).budgetBytes, tight.budget, 'persistiertes Compression-Budget weicht ab')
      return `before=${before.bytes} after=${tight.session.bytes} budget=${tight.budget} digest=${tight.digest.bytes}`
    },
  },
  {
    id: '429-fallback-persisted',
    layers: 'echter Daemon + Stub-429 + Provider-Fallback + Job/Scores',
    async run() {
      const { run429Fallback } = await import('./rotation-429.mjs')
      return run429Fallback({ root: ROOT, dataDir: process.env.FACTORY_DATA_DIR, breakFallback: process.env.FACTORY_TEST_FAULT === '429-fallback-persisted' })
    },
  },
  {
    id: 'mission-blocked-child',
    layers: 'Mission + Job-Baum + Fehler-Gate',
    async run() {
      const { createSession } = await import('../lib/session-repo.mjs')
      const { startMission, advanceMissions, getMission } = await import('../lib/mission.mjs')
      const { run, get } = await import('../lib/db.mjs')
      const contract = JSON.stringify({ role: 'orchestrator', status: 'complete', summary: 'ok', evidence: ['test'], scope: 'Rotation', acceptance: 'Gate' })
      const session = createSession({ name: 'Rotation Blocked', project: 'factory' })
      const started = await startMission({ goal: 'Rotation Blocked.', sessionId: session.id })
      run(`UPDATE jobs SET state = 'complete', exit = 0, contract = ?, finished_at = ? WHERE id = ?`, contract, new Date().toISOString(), started.job.id)
      run(`INSERT INTO jobs(id, role, task, state, created_at, parent_id, session_id) VALUES ('job-rot-blocked-child', 'thinker', 'blocked', 'blocked', ?, ?, ?)`, new Date().toISOString(), started.job.id, session.id)
      await advanceMissions()
      const mission = getMission(started.mission.id)
      assert.equal(mission.state, 'blocked', `Mission ${mission.state}`)
      assert.match(mission.stages[0].error || '', /Baumfehler/)
      assert.equal(get('SELECT state FROM jobs WHERE id = ?', 'job-rot-blocked-child')?.state, 'blocked', 'Kind ist nicht blockiert')
      return `state=${mission.state} error=Baumfehler child=blocked`
    },
  },
]

// Zustand in SQLite statt JSON+Lock: BEGIN IMMEDIATE serialisiert Laeufe,
// COMMIT macht Zähler und Fehlerfall atomar. Ein Absturz rollt zurueck, statt
// einen halb geschriebenen Zähler oder einen toten Lock zu hinterlassen.
function openState() {
  mkdirSync(path.dirname(TEST_STATE), { recursive: true })
  const db = new DatabaseSync(TEST_STATE)
  try {
    db.exec('PRAGMA busy_timeout = 30000')
    db.exec('CREATE TABLE IF NOT EXISTS rotation (id INTEGER PRIMARY KEY CHECK (id = 1), idx INTEGER NOT NULL DEFAULT 0, failed INTEGER)')
    db.exec('BEGIN IMMEDIATE')
    db.exec('INSERT OR IGNORE INTO rotation(id, idx) VALUES (1, 0)')
    const row = db.prepare('SELECT idx, failed FROM rotation WHERE id = 1').get()
    const idx = Number(row?.idx)
    const failed = row?.failed === null || row?.failed === undefined ? null : Number(row.failed)
    if (!Number.isInteger(idx) || idx < 0 || idx >= CASES.length) throw new Error(`idx ungueltig: ${row?.idx}`)
    if (failed !== null && (!Number.isInteger(failed) || failed < 0 || failed >= CASES.length)) throw new Error(`failed ungueltig: ${row?.failed}`)
    let closed = false
    const finish = (next, failedIndex) => {
      if (closed) return
      db.prepare('UPDATE rotation SET idx = ?, failed = ? WHERE id = 1').run(next, failedIndex)
      db.exec('COMMIT')
      closed = true
      db.close()
    }
    return {
      chosen: failed ?? idx,
      succeed(next) { finish(next, null) },
      fail(bad) { finish(idx, bad) },
      // Testaufbau: Fehler absichtlich ignoriert
      close() { if (!closed) { try { db.exec('ROLLBACK') } catch {} closed = true; db.close() } },
    }
  } catch (error) {
    // Testaufbau: Fehler absichtlich ignoriert
    try { db.exec('ROLLBACK') } catch {}
    // Testaufbau: Fehler absichtlich ignoriert
    try { db.close() } catch {}
    throw new Error(`Rotation-State unlesbar (${TEST_STATE}): ${error.message}`)
  }
}

let state = null
let index
try {
  if (requested !== undefined && requestedId !== undefined) {
    throw new Error('FACTORY_TEST_CASE und FACTORY_TEST_CASE_ID nicht gleichzeitig setzen')
  }
  if (requestedId !== undefined) {
    index = CASES.findIndex((item) => item.id === requestedId)
    if (index < 0) throw new Error(`FACTORY_TEST_CASE_ID unbekannt: ${requestedId}`)
  } else if (requested !== undefined) {
    index = Number(requested)
    if (!Number.isInteger(index) || index < 0 || index >= CASES.length) {
      throw new Error(`FACTORY_TEST_CASE muss eine ganze Zahl von 0 bis ${CASES.length - 1} sein`)
    }
  } else {
    state = openState()
    index = state.chosen
  }
} catch (error) {
  console.error(error.message)
  process.exit(1)
}
index = ((index % CASES.length) + CASES.length) % CASES.length
const testCase = CASES[index]

const dir = mkdtempSync(path.join(os.tmpdir(), 'factory-rotation-'))
process.env.FACTORY_DB = path.join(dir, 'rotation.db')
process.env.FACTORY_DATA_DIR = dir
process.env.FACTORY_WORKERS = '0'

let failed = false
try {
  const { init } = await import('../lib/orchestrator.mjs')
  await init()
  // Nur fuer den State-Eigentest: beweist, dass ein roter Fall stehen bleibt.
  if (process.env.FACTORY_TEST_FAIL_CASE === testCase.id) throw new Error('absichtlicher Rotationsfehler')
  const detail = await testCase.run()
  // Erst nach Erfolg weiterschieben: ein roter Fall wird beim nächsten Lauf
  // wiederholt, statt still zu verschwinden.
  state?.succeed((index + 1) % CASES.length)
  console.log(`PASS  rotation.${testCase.id} — ${detail}`)
  console.log(`      Schichten: ${testCase.layers}`)
  console.log(`      Fall ${((index % CASES.length) + 1)}/${CASES.length} · nächster Lauf zieht ${CASES[(index + 1) % CASES.length].id}`)
} catch (error) {
  failed = true
  console.log(`FAIL  rotation.${testCase.id} — ${error.message}`)
  try { state?.fail(index) } catch (stateError) { console.error(`Rotation-State-Fehler: ${stateError.message}`) }
} finally {
  // Testaufbau: Fehler absichtlich ignoriert
  try { const { shutdown } = await import('../lib/orchestrator.mjs'); await shutdown() } catch {}
  // Testaufbau: Fehler absichtlich ignoriert
  try { rmSync(dir, { recursive: true, force: true }) } catch {}
  // Testaufbau: Fehler absichtlich ignoriert
  try { state?.close() } catch {}
}
process.exitCode = failed ? 1 : 0
