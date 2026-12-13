// Eingabeklassifikation (B4.2): jede Nutzereingabe bekommt eine persistierte
// Klasse; nur Entscheidung/Freigabe parkt den Nutzer, Scope/Korrektur markiert
// nur betroffene Arbeit. Eigene Temp-DB, kein Netz, kein Provider.
import { mkdtempSync, rmSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const dir = mkdtempSync(path.join(tmpdir(), 'factory-inbox-'))
process.env.FACTORY_DATA_DIR = dir
process.env.FACTORY_DB = path.join(dir, 'inbox.db')
process.env.FACTORY_WORKERS = '0'

const { run, get, all, closeDb } = await import('../lib/db.mjs')
const { classifyInput, inboxProblem, KINDS } = await import('../lib/domain/inbox.mjs')
const { classifyForJob, impactFor } = await import('../lib/inbox.mjs')
const { messageJob, jobDetail } = await import('../lib/orchestrator/api.mjs')
const { inboxTextFrom } = await import('../lib/orchestrator/manager.mjs')

const results = []
const check = (name, faults, detail = '') => results.push({ name, ok: faults.length === 0, faults, detail })
const at = '2026-12-06T00:00:00Z'

function mission(id, revision) {
  run(
    `INSERT INTO missions(id, session_id, goal, state, stage, stage_index, scope, acceptance, revision, created_at, updated_at)
     VALUES (?, 'session-inbox', 'Ziel', 'running', 'plan', 0, 'scope', 'abnahme', ?, ?, ?)`,
    id, revision, at, at,
  )
}
function job(id, { state = 'queued', missionId = null, revision = null } = {}) {
  run(
    `INSERT INTO jobs(id, role, task, state, created_at, mission_id, revision)
     VALUES (?, 'department-manager', 'Auftrag', ?, ?, ?, ?)`,
    id, state, at, missionId, revision,
  )
}
const kindOf = (id) => get('SELECT kind FROM job_inbox WHERE id = ?', id)?.kind
const inboxCount = (jobId) => Number(get('SELECT COUNT(*) AS n FROM job_inbox WHERE job_id = ?', jobId).n)
const eventsOf = (type, jobId) => all("SELECT data FROM events WHERE type = ?", type)
  .map((row) => { try { return JSON.parse(row.data) } catch { return {} } })
  .filter((data) => data.jobId === jobId)

// --- 1. Alle sechs Klassen, explizit und heuristisch ----------------------
{
  const explicit = ['info', 'correction', 'priority', 'scope', 'approval', 'decision']
  const faults = explicit.filter((kind) => classifyInput({ kind, body: 'x' }) !== kind)
  check('inbox.classify_all', [
    ...(faults.length === 0 ? [] : [`explizit falsch: ${faults.join(',')}`]),
    ...(classifyInput({ body: 'Bitte korrigiere den Pfad.' }) === 'correction' ? [] : ['Korrektur nicht erkannt']),
    ...(classifyInput({ body: 'Entscheidung: A oder B?' }) === 'decision' ? [] : ['Entscheidung nicht erkannt']),
    ...(classifyInput({ body: 'Nur zur Kenntnis.' }) === null ? [] : ['unklare Eingabe wurde still klassifiziert']),
    ...(inboxProblem({ kind: 'quatsch', body: 'x', source: 'user' }) === 'kind' ? [] : ['ungueltige Klasse akzeptiert']),
    ...(KINDS.size === 6 ? [] : [`Klassen=${KINDS.size}`]),
  ])
}

// --- 2. Nur Entscheidung/Freigabe parkt, die anderen nicht ---------------
{
  const cases = [
    ['job-info', 'info', 'Nur zur Kenntnis.'],
    ['job-correction', 'correction', 'Bitte korrigiere den Pfad.'],
    ['job-priority', 'priority', 'Zuerst die Tests.'],
    ['job-scope', 'scope', 'Scope aendert sich.'],
    ['job-approval', 'approval', 'Freigabe erteilt.'],
    ['job-decision', 'decision', 'Entscheidung: A oder B?'],
  ]
  for (const [id, kind, body] of cases) job(id)
  const seen = []
  for (const [id, kind, body] of cases) {
    const out = await messageJob(id, { body, kind, source: 'user' })
    seen.push({ id, kind, state: get('SELECT state FROM jobs WHERE id = ?', id).state, parked: out.parked })
  }
  const wrong = seen.filter((row) => ['decision', 'approval'].includes(row.kind)
    ? row.state !== 'waiting' || row.parked !== true
    : row.state !== 'queued' || row.parked !== false)
  check('inbox.parking', [
    ...(wrong.length === 0 ? [] : wrong.map((row) => `${row.kind}:${row.state}/${row.parked}`)),
    ...(seen.every((row) => kindOf(get('SELECT id FROM job_inbox WHERE job_id = ?', row.id)?.id) === row.kind)
      ? [] : ['Klasse nicht persistiert']),
  ])
}

// --- 3. Doppelte Zustellung: eine Zeile, ein Event, keine Nebenwirkung ----
{
  job('job-dupe')
  const first = await messageJob('job-dupe', { body: 'Bitte korrigiere X.', kind: 'correction', source: 'user' })
  const second = await messageJob('job-dupe', { body: 'Bitte korrigiere X.', kind: 'correction', source: 'user' })
  check('inbox.idempotent', [
    ...(first.inboxId === second.inboxId ? [] : ['zweite Zeile angelegt']),
    ...(second.created === false ? [] : ['Duplikat als neu gemeldet']),
    ...(inboxCount('job-dupe') === 1 ? [] : [`Zeilen=${inboxCount('job-dupe')}`]),
    ...(eventsOf('input.classified', 'job-dupe').length === 1 ? [] : ['mehr als ein classified-Event']),
    ...(get('SELECT state FROM jobs WHERE id = ?', 'job-dupe').state === 'queued' ? [] : ['Korrektur hat geparkt']),
  ])
}

// --- 4. Unklassifizierbar: Zeile bleibt, Fall mit Owner und Aktion --------
{
  job('job-unclear')
  const out = await messageJob('job-unclear', { body: 'Bitte einmal drueber schauen.', source: 'user' })
  const esc = get("SELECT * FROM escalations WHERE job_id = 'job-unclear' AND state = 'open'")
  check('inbox.unclassified', [
    ...(out.classified === false ? [] : ['unklare Eingabe als klassifiziert gemeldet']),
    ...(inboxCount('job-unclear') === 1 ? [] : [`Zeilen=${inboxCount('job-unclear')}`]),
    ...(esc?.owner === 'orchestrator' ? [] : [`owner=${esc?.owner}`]),
    ...(String(esc?.next_action || '').trim().length > 0 ? [] : ['keine naechste Aktion']),
    ...(String(esc?.evidence || '').includes('job-unclear') || String(esc?.evidence || '').includes('msg') ? [] : ['keine Evidenz']),
  ])

  // Zwei unklare Eingaben sind zwei Faelle, nicht einer. Der Fall-Schluessel
  // traegt die Inbox-ID; pro Mission+cause wuerde die zweite Nachricht
  // verschwinden.
  const before = Number(get("SELECT COUNT(*) AS n FROM escalations WHERE cause LIKE 'input_unclassified%'").n)
  job('job-unclear-2')
  await messageJob('job-unclear-2', { body: 'Bitte einmal drueber schauen.', source: 'user' })
  const after = Number(get("SELECT COUNT(*) AS n FROM escalations WHERE cause LIKE 'input_unclassified%'").n)
  check('inbox.unclassified_per_message', [
    ...(before === 1 ? [] : [`vorher=${before}`]),
    ...(after === 2 ? [] : [`nachher=${after}`]),
  ])
}

// --- 5. Impact: nur alte Revision, nichts geloescht ------------------------
{
  mission('mission-impact', 3)
  job('job-old-a', { missionId: 'mission-impact', revision: 1 })
  job('job-old-b', { missionId: 'mission-impact', revision: 2 })
  job('job-new', { missionId: 'mission-impact', revision: 3 })
  const impact = impactFor({ missionId: 'mission-impact', revision: 3, kind: 'scope' })
  const rows = all("SELECT id, state FROM jobs WHERE mission_id = 'mission-impact'")
  check('inbox.impact_scope', [
    ...(impact.affected.length === 2 ? [] : [`betroffen=${impact.affected.length}`]),
    ...(impact.affected.join(',') === 'job-old-a,job-old-b' ? [] : [`ids=${impact.affected.join(',')}`]),
    ...(impact.criterion.includes('revision') ? [] : ['kein Kriterium']),
    ...(rows.length === 3 ? [] : ['Job geloescht']),
    ...(rows.every((row) => row.state === 'queued') ? [] : ['Job-State veraendert']),
    ...(all("SELECT data FROM events WHERE type = 'input.impact'").some((row) => row.data.includes('mission-impact')) ? [] : ['kein impact-Event']),
  ])

  // Persistiert, nicht abgeleitet: die Spalte traegt die Invalidierung, auch
  // wenn die Mission-Revision spaeter zurueckfaellt oder der Prozess neu startet.
  const persisted = new Map(all("SELECT id, superseded_by, superseded_at FROM jobs WHERE mission_id = 'mission-impact'").map((row) => [row.id, row]))
  const firstAt = persisted.get('job-old-a')?.superseded_at
  check('inbox.impact_persisted', [
    ...(Number(persisted.get('job-old-a')?.superseded_by) === 3 ? [] : [`old-a=${persisted.get('job-old-a')?.superseded_by}`]),
    ...(Number(persisted.get('job-old-b')?.superseded_by) === 3 ? [] : [`old-b=${persisted.get('job-old-b')?.superseded_by}`]),
    ...(persisted.get('job-new')?.superseded_by === null ? [] : ['neuer Job wurde markiert']),
    ...(jobDetail('job-old-a')?.superseded === true && jobDetail('job-new')?.superseded === false
      ? [] : [`detail=${jobDetail('job-old-a')?.superseded}/${jobDetail('job-new')?.superseded}`]),
  ])
  impactFor({ missionId: 'mission-impact', revision: 3, kind: 'scope' })
  const secondAt = get("SELECT superseded_at FROM jobs WHERE id = 'job-old-a'").superseded_at
  check('inbox.superseded_idempotent', [
    ...(secondAt === firstAt ? [] : [`at ${firstAt} -> ${secondAt}`]),
  ])

  // Scope und Korrektur unter derselben Revision sind zwei Vorgaenge: sonst
  // schluckt der Dispatcher den zweiten Impact als Duplikat.
  impactFor({ missionId: 'mission-impact', revision: 3, kind: 'correction' })
  const keys = new Set(all("SELECT dedupe_key FROM events WHERE type = 'input.impact'")
    .map((row) => row.dedupe_key).filter(Boolean))
  check('inbox.impact_kind_is_identity', [
    ...(keys.size >= 2 ? [] : [`dedupe_keys=${keys.size}`]),
  ])
}

// --- 5b. Unabhaengige Zweige laufen weiter, alter Zweig wird sichtbar alt ---
{
  mission('mission-branch', 2)
  job('job-branch-old', { missionId: 'mission-branch', revision: 1, state: 'running' })
  job('job-branch-new', { missionId: 'mission-branch', revision: 2, state: 'running' })
  const impact = impactFor({ missionId: 'mission-branch', revision: 2, kind: 'scope' })
  check('inbox.impact_branch_survives', [
    ...(impact.affected.join(',') === 'job-branch-old' ? [] : [`betroffen=${impact.affected.join(',')}`]),
    ...(get('SELECT state FROM jobs WHERE id = ?', 'job-branch-old').state === 'running'
      ? [] : ['alter Zweig wurde gestoppt statt markiert']),
    ...(get('SELECT state FROM jobs WHERE id = ?', 'job-branch-new').state === 'running'
      ? [] : ['unabhaengiger Zweig wurde gestoppt']),
    ...(jobDetail('job-branch-old')?.stale === true ? [] : ['alter Zweig nicht stale']),
    ...(jobDetail('job-branch-new')?.stale === false ? [] : ['neuer Zweig faelschlich stale']),
  ])
}

// --- 5c. Ein geparkter Job wird durch die naechste Nachricht wieder wach ----
{
  job('job-resume', { state: 'running' })
  const first = await messageJob('job-resume', { body: 'Entscheidung: A oder B?', kind: 'decision', source: 'user' })
  const parked = get('SELECT state FROM jobs WHERE id = ?', 'job-resume').state
  const second = await messageJob('job-resume', { body: 'A.', kind: 'decision', source: 'user' })
  const after = get('SELECT state FROM jobs WHERE id = ?', 'job-resume').state
  check('inbox.resume_after_decision', [
    ...(first.parked === true && parked === 'waiting' ? [] : [`parked=${first.parked}/${parked}`]),
    ...(second.woken === true ? [] : ['waiting-Job wurde nicht geweckt']),
    ...(after === 'queued' ? [] : [`state=${after}`]),
  ])
}

// --- 6. Neustart: Klasse kommt aus der DB, nicht aus dem Speicher ---------
{
  job('job-restart')
  await messageJob('job-restart', { body: 'Bitte priorisiere das.', kind: 'priority', source: 'user' })
  const inboxId = get("SELECT id FROM job_inbox WHERE job_id = 'job-restart'").id
  closeDb()
  const child = spawnSync(process.execPath, ['--input-type=module', '-e',
    `import { get } from ${JSON.stringify(pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'lib', 'db.mjs')).href)};
     console.log(get('SELECT kind FROM job_inbox WHERE id = ?', ${JSON.stringify(inboxId)}).kind)`],
  { encoding: 'utf8', env: process.env })
  check('inbox.restart', [
    ...(child.stdout.trim() === 'priority' ? [] : [`kind=${child.stdout.trim() || child.stderr.trim()}`]),
  ])

  // B4.3: Invalidierung ist persistiert, nicht abgeleitet — ein frischer
  // Prozess liest sie aus der Spalte, nicht aus der Mission-Revision.
  const sup = spawnSync(process.execPath, ['--input-type=module', '-e',
    `import { get } from ${JSON.stringify(pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'lib', 'db.mjs')).href)};
     console.log(get('SELECT superseded_by FROM jobs WHERE id = ?', 'job-old-a').superseded_by)`],
  { encoding: 'utf8', env: process.env })
  check('inbox.superseded_restart', [
    ...(sup.stdout.trim() === '3' ? [] : [`superseded_by=${sup.stdout.trim() || sup.stderr.trim()}`]),
  ])
}

// --- 7. Prompt-Text etikettiert nicht alles als Scope-Korrektur ----------
{
  const rows = [
    { kind: 'info', source: 'user', created_at: at, body: 'Status?' },
    { kind: 'decision', source: 'user', created_at: at, body: 'A oder B?' },
  ]
  const text = inboxTextFrom(rows)
  check('inbox.prompt_labels', [
    ...(text.includes('[info') && text.includes('[decision') ? [] : ['Klasse fehlt im Prompt']),
    ...(text.includes('verbindliche Aenderung') ? ['Info/Entscheidung als Scope-Korrektur etikettiert'] : []),
  ])
}

let failed = 0
for (const result of results) {
  if (result.ok) console.log(`PASS  ${result.name}${result.detail ? ` — ${result.detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${result.name}`)
    for (const fault of result.faults) console.log(`      ${fault}`)
  }
}
console.log(`\nInbox: ${results.length - failed}/${results.length} PASS`)
// Testaufbau: Fehler absichtlich ignoriert
try { closeDb() } catch {}
// Testaufbau: Fehler absichtlich ignoriert
try { rmSync(dir, { recursive: true, force: true }) } catch {}
process.exit(failed === 0 ? 0 : 1)
