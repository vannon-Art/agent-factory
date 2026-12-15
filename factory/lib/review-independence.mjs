// Fremdpruefung: Wer prueft, darf nicht derselbe sein, der eingereicht hat.
// Gleiche Gewichte heissen gleiche Blindstellen. Ein Modell, das seine eigene
// Arbeit abnimmt, bestaetigt sich selbst — und genau das ist keine Pruefung.
//
// Deshalb entscheidet die Runtime ueber die Route des Pruefers und schreibt den
// Nachweis in den Contract. Der Prompt bittet nicht darum; der Rollentext
// behauptet die Regel nicht. Eine Bitte an das Modell waere kein Zwang.
//
// Dieses Modul bleibt ohne DB und ohne Seiteneffekt: die reinen Funktionen
// liest auch `domain/contract.mjs` beim Laden. Wer Zeilen braucht, reicht die
// DB-Fassade herein (`submissionRoutesFor`).
import { REVIEW_ROLES, isReviewRole } from './role-truth.mjs'
import { sha256Hex } from './domain/integrity.mjs'

// Rollen, die fremde Arbeit abnehmen. Die Liste steht in `lib/role-truth.mjs`;
// hier wird sie nur gelesen. `reviewer` und `auditor` sind entfallen: sie
// hatten keine Rollendatei, keinen Sitz und keinen Auftraggeber.
export { REVIEW_ROLES, isReviewRole }

export const PROOF_FIELD = 'independence'

// Die vier Felder, ohne die der Nachweis nichts belegt: wer geprueft hat
// (Modell und Anbieter) und wer eingereicht hat.
export const PROOF_FIELDS = Object.freeze(['reviewerModel', 'reviewerProvider', 'submitterModel', 'submitterProvider'])


// Einreichung ist Arbeit, keine Meinung. Der Pruefer selbst und andere
// Pruefer zaehlen nicht: zwei Reviewer bestaetigen sich nicht gegenseitig als
// Vorlage. Alles andere unter demselben Auftrag zaehlt.
export function routesFromRows(rows = [], jobId = '') {
  const out = []
  const seen = new Set()
  for (const row of rows || []) {
    if (!row || !row.provider || !row.model) continue
    if (jobId && String(row.id || '') === String(jobId)) continue
    if (isReviewRole(row.role)) continue
    const key = `${row.provider}:${row.model}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ provider: String(row.provider), model: String(row.model) })
  }
  return out
}

// Was unter dieser Pruefung liegt: der Parent (der den Auftrag vergibt), die
// Nicht-Review-Geschwister unter demselben Parent (die Arbeit im selben Slice)
// und alle frueheren Jobs derselben Mission (die Einreichung der Vorstufe).
// Ohne diese drei Quellen waere "Einreicher" ein Wort ohne Zeile.
export function submissionRoutesFor(jobId, db = {}) {
  const get = db.get
  const all = db.all
  if (!jobId || typeof get !== 'function' || typeof all !== 'function') return []
  const job = get('SELECT id, parent_id, mission_id FROM jobs WHERE id = ?', jobId)
  if (!job) return []
  const rows = []
  if (job.parent_id) {
    rows.push(...all(
      `SELECT id, role, provider, model FROM jobs
        WHERE (id = ? OR parent_id = ?) AND provider IS NOT NULL AND provider <> ''
          AND model IS NOT NULL AND model <> ''
        ORDER BY rowid ASC`,
      job.parent_id, job.parent_id,
    ))
  }
  if (job.mission_id) {
    rows.push(...all(
      `SELECT id, role, provider, model FROM jobs
        WHERE mission_id = ? AND rowid < (SELECT rowid FROM jobs WHERE id = ?)
          AND provider IS NOT NULL AND provider <> '' AND model IS NOT NULL AND model <> ''
        ORDER BY rowid ASC`,
      job.mission_id, job.id,
    ))
  }
  return routesFromRows(rows, job.id)
}

// Die Rangfolge des Routers, gefiltert auf unabhaengige Kandidaten. Ist keiner
// dabei, bleibt die bestehende Rangfolge: der Job laeuft weiter und traegt den
// Grund als Vermerk. Ein Abbruch waere keine Diversitaet, sondern Stillstand.
export function pickIndependentRoute(ranked = [], submission = []) {
  const routes = Array.isArray(ranked) ? ranked.filter(Boolean) : []
  if (!routes.length) return { route: null, routes: [], independent: false, reason: 'no_candidate' }
  const submit = (Array.isArray(submission) ? submission : []).filter((entry) => entry?.provider && entry?.model)
  if (!submit.length) return { route: routes[0], routes, independent: false, reason: 'no_submission' }
  const independent = routes.filter((route) =>
    submit.every((entry) => entry.provider !== route.providerId && entry.model !== route.model.id))
  if (independent.length) {
    // Unabhaengige Routen bleiben zuerst; die uebrigen stehen als Notfall-
    // Fallback dahinter, wenn alle unabhaengigen Keys im Cooldown sind. Der
    // Runtime-Nachweis setzt dann diverse:false mit Vermerk, statt den Job an
    // einem 429-Loch des einzigen unabhaengigen Anbieters scheitern zu lassen.
    const fallback = routes.filter((route) => !independent.includes(route))
    return { route: independent[0], routes: [...independent, ...fallback], independent: true, reason: null }
  }
  const providers = new Set(submit.map((entry) => entry.provider))
  const onlySubmitter = providers.size === 1 && routes.every((route) => providers.has(route.providerId))
  return {
    route: routes[0],
    routes,
    independent: false,
    reason: onlySubmitter ? 'single_provider' : 'no_independent_candidate',
  }
}

// Der Nachweis, den die Runtime in den Contract schreibt. `diverse` ist das
// Urteil, `note` der Vermerk. Beides ist wahr, auch wenn die Diversitaet fehlt.
export function independenceProofFor({ reviewerModel = '', reviewerProvider = '', submission = [] } = {}) {
  const submit = (Array.isArray(submission) ? submission : []).filter((entry) => entry?.provider && entry?.model)
  const models = [...new Set(submit.map((entry) => String(entry.model)))]
  const providers = [...new Set(submit.map((entry) => String(entry.provider)))]
  const proof = {
    decidedBy: 'runtime',
    reviewerModel: String(reviewerModel || ''),
    reviewerProvider: String(reviewerProvider || ''),
    submitterModel: models.join(','),
    submitterProvider: providers.join(','),
    submittedModels: models,
    submittedProviders: providers,
    diverse: false,
    note: null,
  }
  if (!submit.length) {
    proof.note = 'no_submission'
    return proof
  }
  if (!proof.reviewerModel || !proof.reviewerProvider) {
    proof.note = 'reviewer_unknown'
    return proof
  }
  proof.diverse = !models.includes(proof.reviewerModel) && !providers.includes(proof.reviewerProvider)
  if (!proof.diverse) {
    proof.note = providers.length === 1 && providers[0] === proof.reviewerProvider
      ? 'single_provider'
      : 'no_independent_candidate'
  }
  return proof
}

// Maschinenlesbare Pruefzuordnung: WELCHE Ergebnisse hat dieser Pruefer
// bekommen, unter welcher Revision, und unveraendert? Die Runtime kennt die
// Zeilen; das Modell darf diese Referenz nicht erfinden. Reine Lesefunktion.
export function reviewReferencesFor(jobId, db = {}) {
  const all = db.all
  if (!jobId || typeof all !== 'function') return []
  const placeholders = REVIEW_ROLES.map(() => '?').join(',')
  const rows = all(
    `SELECT id, role, mission_id, revision, contract, result_preview, state, finished_at
       FROM jobs
      WHERE parent_id = (SELECT parent_id FROM jobs WHERE id = ?)
        AND id <> ?
        AND LOWER(role) NOT IN (${placeholders})
      ORDER BY rowid DESC LIMIT 20`,
    jobId, jobId, ...REVIEW_ROLES,
  )
  return (rows || [])
    .filter((row) => row && !['queued', 'running', 'waiting'].includes(String(row.state)))
    .map((row) => ({
      jobId: String(row.id),
      role: String(row.role || ''),
      missionId: row.mission_id ?? null,
      revision: row.revision ?? null,
      finishedAt: row.finished_at ?? null,
      resultHash: sha256Hex({ contract: String(row.contract ?? ''), preview: String(row.result_preview ?? '') }),
    }))
}

// Die eine Stelle, an der "Nachweis fehlt" ein Fehler ist. Der Katalog nennt
// Rollen und Felder (`contracts/output.json`); fehlt er, gilt die Codeliste.
export function reviewIndependenceProblem(schema, role, contract) {
  const spec = schema?.reviewIndependence && typeof schema.reviewIndependence === 'object' ? schema.reviewIndependence : {}
  const roles = (Array.isArray(spec.roles) && spec.roles.length ? spec.roles : REVIEW_ROLES)
    .map((entry) => String(entry).trim().toLowerCase())
  if (!roles.includes(String(role || '').trim().toLowerCase())) return null
  const field = String(spec.proofField || PROOF_FIELD)
  const proof = contract?.[field]
  if (!proof || typeof proof !== 'object' || Array.isArray(proof)) {
    return `Nachweis der Fremdpruefung fehlt: Feld ${field} (die Runtime schreibt Pruefer, Anbieter und Einreicher)`
  }
  // Eine Pruefung ohne Einreichung (freier Schwarm-Slice) kann niemanden
  // praefieren. Der Vermerk der Runtime ist dann der Nachweis: er nennt den
  // Grund, statt eine leere Zeile zu hinterlassen. Nur die Runtime darf ihn
  // setzen — ein Modell schreibt dieses Feld nie.
  const noSubmission = proof.note === 'no_submission' && proof.decidedBy === 'runtime'
  const required = (Array.isArray(spec.requiredFields) && spec.requiredFields.length ? spec.requiredFields : PROOF_FIELDS)
    .filter((key) => !(noSubmission && (key === 'submitterModel' || key === 'submitterProvider')))
  for (const key of required) {
    if (typeof proof[key] !== 'string' || !proof[key].trim()) {
      return `Nachweis der Fremdpruefung unvollstaendig: ${key} fehlt`
    }
  }
  // Ein Nachweis ist kein Etikett. Wer "diverse: true" behauptet und dabei das
  // eingereichte Modell oder den eingereichten Anbieter selbst nennt, hat sich
  // selbst geprueft — der Widerspruch ist der Befund.
  if (proof.diverse === true) {
    const models = String(proof.submitterModel || '').split(',').map((entry) => entry.trim()).filter(Boolean)
    const providers = String(proof.submitterProvider || '').split(',').map((entry) => entry.trim()).filter(Boolean)
    if (models.includes(String(proof.reviewerModel).trim()) || providers.includes(String(proof.reviewerProvider).trim())) {
      return `Nachweis der Fremdpruefung widerspricht sich: Pruefer ${proof.reviewerProvider}/${proof.reviewerModel} ist Einreicher`
    }
  }
  return null
}
