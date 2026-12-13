// Kontext-Lebenszyklus (B5): Herkunft, ehrlicher Drop-Marker, Archiv statt
// Loeschen, Nachlesen per Werkzeug — am Laufzeitpfad, nicht als Konstanten-Test.
// Der Prompt-Marker wird ueber `routeUserPrompt()` geprueft, also die Funktion,
// die der Orchestrator wirklich benutzt.
import path from 'node:path'
import { mkdir, rm } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.context-lifecycle-test')
await rm(TMP, { recursive: true, force: true })
await mkdir(TMP, { recursive: true })
process.env.FACTORY_DATA_DIR = path.relative(ROOT, TMP)
process.env.FACTORY_DB = path.relative(ROOT, path.join(TMP, 'factory.db'))
process.env.FACTORY_WORKERS = '0'

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

try {
  const {
    createSession, recordSessionNote, sessionDigest, rebudgetSession, getSession, readSessionNote,
  } = await import('../lib/session-repo.mjs')
  const { routeUserPrompt } = await import('../lib/board-context.mjs')
  const { toolDefsFor } = await import('../lib/tools/defs.mjs')
  const { execTool } = await import('../lib/tools.mjs')
  const { PROMPT_TIERS, promptPlan, weightCoverage } = await import('../lib/weighting.mjs')
  const { closeDb, get, run } = await import('../lib/db.mjs')

  const session = createSession({ name: 'Kontext-Beweis', project: 'factory', budgetBytes: 64000 })
  const body = 'BEFUND: ' + 'x'.repeat(380) + ' | factory/lib/session-repo.mjs:120'
  const low = recordSessionNote({
    sessionId: session.id,
    role: 'code-searcher',
    status: 'partial',
    weight: 0.1,
    source: 'worker',
    revision: 3,
    contract: { summary: body, evidence: ['factory/lib/session-repo.mjs:120'], revision: 3 },
  })
  const high = recordSessionNote({
    sessionId: session.id,
    role: 'orchestrator',
    status: 'complete',
    weight: 0.9,
    contract: { summary: 'ENTSCHEIDUNG: Archiv statt Loeschen.', evidence: ['factory/lib/session-repo.mjs:230'] },
  })

  // 1. Herkunft steht in der Zeile, nicht nur im Kopf des Autors.
  ok('context.note_origin',
    low.source === 'worker' && Number(low.trust) === 0.1 && Number(low.revision) === 3,
    `${low.source}/${low.trust}/${low.revision}`)

  // 2. Der Digest sagt, was er auslaesst — mit IDs, im Budget.
  const small = sessionDigest(session.id, 320)
  const marker = /ausgelassen: (\d+) Notiz/.exec(small.text)
  ok('context.digest_drop_marker',
    small.dropped >= 1 && Boolean(marker) && Number(marker[1]) === small.dropped,
    `dropped=${small.dropped} marker=${marker?.[0]}`)
  ok('context.digest_drop_ids',
    small.droppedIds.length === small.dropped
      && small.droppedIds.every((id) => small.text.includes(id)),
    JSON.stringify(small.droppedIds))
  ok('context.digest_budget_kept', Buffer.byteLength(small.text, 'utf8') <= 320, `${small.bytes}/${small.budget} B`)

  // Ein langer Header darf den Marker nicht verdraengen: die Zahl bleibt,
  // auch wenn die ID-Liste gekuerzt werden muss.
  const tinySession = createSession({
    name: 'S'.repeat(80),
    project: 'P'.repeat(240),
    budgetBytes: 64000,
  })
  for (let index = 0; index < 2; index += 1) {
    recordSessionNote({
      sessionId: tinySession.id,
      role: 'editor',
      status: 'partial',
      contract: { summary: 'Y'.repeat(300) },
    })
  }
  const tight = sessionDigest(tinySession.id, 256)
  ok('context.marker_survives_long_header',
    tight.dropped === 2 && /\[ausgelassen: 2 Notiz/.test(tight.text)
      && Buffer.byteLength(tight.text, 'utf8') <= 256,
    `${tight.dropped} dropped, ${tight.bytes}/${tight.budget} B`)
  ok('context.marker_ids_honest',
    tight.droppedIds.length === 2 && (/ids:/.test(tight.text) ? tight.text.includes(tight.droppedIds[0]) : true),
    tight.droppedIds.join(','))

  // 3. Der Prompt, den der Orchestrator baut, traegt den Marker.
  const prompt = routeUserPrompt({ role: 'orchestrator', task: 'Bau was', context: '', approvals: [] }, small.text)
  ok('context.prompt_has_marker', /ausgelassen: \d+ Notiz/.test(prompt), prompt.slice(0, 80).replace(/\n/g, ' '))

  // 4. Verdraengung archiviert (Reihenfolge ueber noteScore), sie loescht nicht.
  rebudgetSession(session.id, { budgetBytes: 512 })
  const lowRow = get('SELECT archived_at FROM session_notes WHERE id = ?', low.id)
  const highRow = get('SELECT archived_at FROM session_notes WHERE id = ?', high.id)
  ok('context.prune_archives_low', Boolean(lowRow?.archived_at), String(lowRow?.archived_at))
  ok('context.prune_keeps_high', Boolean(highRow) && highRow.archived_at === null)
  ok('context.archive_count', getSession(session.id).notes === 1, `notes=${getSession(session.id).notes}`)

  // 5. Nachlesen: archivierte Notiz bleibt lesbar, fremde Session nicht.
  const read = readSessionNote(low.id, { sessionId: session.id })
  ok('context.readback_archived',
    read.id === low.id && read.body === low.body && Boolean(read.archived_at),
    `${read.id}/${read.bytes} B`)

  run('INSERT INTO jobs(id, role, task, state, session_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    'job-own', 'orchestrator', 'eigene Session', 'queued', session.id, new Date().toISOString())
  const tool = await execTool('read_session_note', { note_id: low.id }, { jobId: 'job-own', role: 'orchestrator' })
  ok('context.tool_reads_archived',
    tool.noteId === low.id && tool.text.includes('BEFUND') && tool.archived === true,
    `${tool.noteId}/${tool.chars} Zeichen`)

  const foreign = createSession({ name: 'Fremd', project: 'factory' })
  run('INSERT INTO jobs(id, role, task, state, session_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    'job-foreign', 'orchestrator', 'fremde Session', 'queued', foreign.id, new Date().toISOString())
  let denied = null
  try {
    await execTool('read_session_note', { note_id: low.id }, { jobId: 'job-foreign', role: 'orchestrator' })
  } catch (error) {
    denied = error
  }
  ok('context.tool_denies_foreign', denied?.code === 'not_found', String(denied?.message || 'kein Fehler'))

  // 6. P3 ist gestrichen, nicht tot deklariert; Kontext-Budget ist der Digest.
  ok('context.no_p3_tier', PROMPT_TIERS.length === 3 && !PROMPT_TIERS.some((tier) => tier.id === 'P3'),
    PROMPT_TIERS.map((tier) => `${tier.id}:${tier.share}`).join(','))
  const legacy = promptPlan([{ id: 'alt', tier: 'P3', tokens: 20 }], { budgetTokens: 40 })
  ok('context.legacy_tier_capped', legacy.dropped.length === 1 && legacy.dropped[0].tier === 'P2',
    JSON.stringify(legacy.dropped))
  const budgetSpot = weightCoverage().find((spot) => spot.id === 'prompt.budget')
  ok('context.budget_connected', budgetSpot?.state === 'connected' && !/P3/.test(budgetSpot?.gap || ''),
    `${budgetSpot?.state}`)
  const doc = readFileSync(path.join(ROOT, 'docs', 'weights.md'), 'utf8')
  ok('context.doc_no_p3', !/^\| P3 \|/m.test(doc) && /sessionDigest|Kontext/.test(doc))

  ok('context.tool_def_all_roles',
    toolDefsFor('editor').some((def) => def.function.name === 'read_session_note')
      && toolDefsFor('test-agent').some((def) => def.function.name === 'read_session_note'))
} finally {
  // Testaufbau: Fehler absichtlich ignoriert
  try { (await import('../lib/db.mjs')).closeDb() } catch {}
  await rm(TMP, { recursive: true, force: true })
}

console.log(failed === 0 ? '\nKontext-Lebenszyklus: grün' : `\nKontext-Lebenszyklus: ${failed} rot`)
process.exit(failed === 0 ? 0 : 1)
