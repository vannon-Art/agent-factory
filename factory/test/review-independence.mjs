// Fremdpruefung: Die Runtime weist den Pruefer zu und schreibt den Nachweis.
// Dieser Test faellt, wenn Einreicher und Pruefer dasselbe Modell sind. Der
// Ein-Anbieter-Fall ist ein Vermerk, kein Fehler. Kein Netz, kein Provider.
import path from 'node:path'
import { rm, mkdir } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.review-independence')
await rm(TMP, { recursive: true, force: true })
await mkdir(TMP, { recursive: true })
process.env.FACTORY_DATA_DIR = path.relative(ROOT, TMP)
process.env.FACTORY_DB = path.relative(ROOT, path.join(TMP, 'factory.db'))
process.env.FACTORY_PROVIDER = 'agnes'
process.env.AGNES_API_KEY = 'review-independence-fixture'
process.env.FACTORY_RPM_LIMIT = '100'
delete process.env.FACTORY_MODEL
delete process.env.FACTORY_ROUTE_STRATEGY
delete process.env.FACTORY_BASE_URL

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

try {
  const { run, closeDb } = await import('../lib/db.mjs')
  const { upsertCatalogModel, removeFromPool } = await import('../lib/model-catalog.mjs')
  const { reloadProviders } = await import('../lib/providers.mjs')
  const { reloadKeys } = await import('../lib/router.mjs')
  const { chooseRoute, reviewSubmission } = await import('../lib/model-router.mjs')
  const { independenceProofFor, routesFromRows } = await import('../lib/review-independence.mjs')
  const { validateContract } = await import('../lib/domain/contract.mjs')

  // Agnes bekommt Gewicht 10. Ohne die Regel gewinnt sie jede Rangfolge —
  // damit ist ein gruener Lauf ein Beweis und kein Zufall der Sortierung.
  upsertCatalogModel('agnes', { model: 'agnes-2.5-flash', pool: true, weight: 10 })
  upsertCatalogModel('agnes', { model: 'agnes-3-flash', pool: true, weight: 10 })
  upsertCatalogModel('ollama', { model: 'gpt-oss:20b', pool: true, weight: 1 })
  reloadProviders()
  reloadKeys('agnes')
  reloadKeys('ollama')

  // Ein realer Baum: der Teamlead reicht ein, Editor und Crosscheck sind seine
  // Kinder. Der Crosscheck hat noch keine Route — die vergibt der Router.
  const at = new Date().toISOString()
  run("INSERT INTO jobs(id, role, task, state, provider, model, created_at) VALUES ('job-lead','team-lead','Slice','running','agnes','agnes-2.5-flash',?)", at)
  run("INSERT INTO jobs(id, role, task, state, provider, model, parent_id, created_at) VALUES ('job-edit','editor','Code','complete','agnes','agnes-2.5-flash','job-lead',?)", at)
  run("INSERT INTO jobs(id, role, task, state, parent_id, created_at) VALUES ('job-review','crosscheck','Pruefung','queued','job-lead',?)", at)

  const submission = reviewSubmission('job-review')
  ok('review.submission_from_tree',
    submission.length === 1 && submission[0].provider === 'agnes' && submission[0].model === 'agnes-2.5-flash',
    JSON.stringify(submission))

  // Ein Pruefer ist keine Einreichung: zwei Reviewer bestaetigen sich nicht.
  const filtered = routesFromRows([
    { id: 'a', role: 'editor', provider: 'p1', model: 'm1' },
    { id: 'b', role: 'crosscheck', provider: 'p2', model: 'm2' },
    { id: 'c', role: 'red-team', provider: 'p3', model: 'm3' },
  ], 'x')
  ok('review.review_siblings_ignored',
    filtered.length === 1 && filtered[0].provider === 'p1',
    JSON.stringify(filtered))

  const chosen = chooseRoute({ role: 'crosscheck', task: 'Pruefung', jobId: 'job-review', contextBytes: 0, config: { routeStrategy: 'spread' } })
  ok('review.route_is_independent',
    Boolean(chosen) && chosen.providerId !== 'agnes' && chosen.model?.id !== 'agnes-2.5-flash' && chosen.independence?.independent === true,
    JSON.stringify({ provider: chosen?.providerId, model: chosen?.model?.id, independence: chosen?.independence }))

  const proof = independenceProofFor({ reviewerModel: chosen?.model?.id, reviewerProvider: chosen?.providerId, submission })
  ok('review.proof_complete',
    proof.diverse === true && proof.note === null &&
      proof.reviewerModel === chosen?.model?.id && proof.reviewerProvider === chosen?.providerId &&
      proof.submitterModel === 'agnes-2.5-flash' && proof.submitterProvider === 'agnes',
    JSON.stringify(proof))

  // Nur ein Anbieter im Pool: kein Abbruch, aber ein ausdruecklicher Vermerk.
  removeFromPool('ollama', 'gpt-oss:20b')
  reloadProviders()
  const single = chooseRoute({ role: 'crosscheck', task: 'Pruefung', jobId: 'job-review', contextBytes: 0, config: { routeStrategy: 'spread' } })
  const singleProof = single
    ? independenceProofFor({ reviewerModel: single.model?.id, reviewerProvider: single.providerId, submission })
    : null
  ok('review.single_provider_keeps_running',
    Boolean(single) && single.independence?.independent === false && single.independence?.reason === 'single_provider' &&
      singleProof?.note === 'single_provider' && singleProof?.diverse === false,
    JSON.stringify({ provider: single?.providerId, model: single?.model?.id, independence: single?.independence, note: singleProof?.note }))

  const catalog = JSON.parse(readFileSync(new URL('../contracts/output.json', import.meta.url), 'utf8'))
  const board = { state: 'done', summary: 'Pruefung fertig', openTasks: [], knownIssues: [], checked: ['orchestrator'], handoff: 'keine' }
  const reviewContract = (extra = {}) => ({
    role: 'crosscheck',
    status: 'complete',
    summary: 'Geprueft',
    evidence: ['factory/lib/review-independence.mjs:1'],
    verdict: 'pass',
    findings: [],
    board,
    ...extra,
  })

  const missing = validateContract(catalog, 'crosscheck', reviewContract(), [])
  ok('review.proof_missing_rejected', /Fremdpruefung/.test(String(missing)), String(missing))

  const forged = validateContract(catalog, 'crosscheck', reviewContract({
    independence: { ...proof, reviewerModel: 'agnes-2.5-flash', reviewerProvider: 'agnes', diverse: true },
  }), [])
  ok('review.proof_forged_rejected', /widerspricht/.test(String(forged)), String(forged))

  const accepted = validateContract(catalog, 'crosscheck', reviewContract({ independence: proof }), [])
  ok('review.proof_accepted', accepted === null, String(accepted))

  const noted = validateContract(catalog, 'crosscheck', reviewContract({ independence: singleProof }), [])
  ok('review.single_provider_is_note_not_error',
    noted === null && singleProof?.note === 'single_provider',
    `${noted || 'ok'} / ${singleProof?.note}`)

  // Ohne Einreichung gibt es nichts zu praefieren: die Pruefung laeuft, der
  // Vermerk nennt den Grund. Ein fehlendes Feld bleibt trotzdem ein Fehler.
  const noSubmission = independenceProofFor({ reviewerModel: 'agnes-2.5-flash', reviewerProvider: 'agnes', submission: [] })
  const notedOnly = validateContract(catalog, 'crosscheck', reviewContract({ independence: noSubmission }), [])
  ok('review.no_submission_is_note_not_error',
    notedOnly === null && noSubmission.note === 'no_submission' && noSubmission.submitterModel === '',
    `${notedOnly || 'ok'} / ${noSubmission.note}`)

  const unknownReviewer = validateContract(catalog, 'crosscheck', reviewContract({
    independence: { ...noSubmission, reviewerModel: '', note: 'no_submission' },
  }), [])
  ok('review.proof_without_reviewer_rejected', /reviewerModel/.test(String(unknownReviewer)), String(unknownReviewer))
} finally {
  try {
    const { closeDb } = await import('../lib/db.mjs')
    closeDb()
  // Testaufbau: Fehler absichtlich ignoriert
  } catch {}
  await rm(TMP, { recursive: true, force: true })
}

if (failed) process.exit(1)
console.log('Fremdpruefung: Route unabhaengig, Ein-Anbieter-Fall mit Vermerk statt Fehler')
