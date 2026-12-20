// Review-Unabhaengigkeit (D4): eine Rollenliste, eine Familienregel, ein
// Pflichtnachweis. Rein, ohne DB oder Netz, damit Routing, Vertrag und Tests
// dieselbe Wahrheit teilen.
export const REVIEW_ROLES = Object.freeze(['crosscheck', 'evil-twin', 'test-agent', 'gate', 'red-team'])
export const PROOF_FIELD = 'independence'
export const PROOF_FIELDS = Object.freeze([
  'decidedBy', 'reviewerProvider', 'reviewerModel', 'submitterProvider', 'submitterModel',
  'submittedProviders', 'submittedModels', 'reviewerFamily', 'submittedFamilies', 'diverse', 'note',
])
export const INDEPENDENCE_NOTES = Object.freeze(['single_provider', 'no_independent_candidate', 'no_submission'])

export function isReviewRole(role) {
  return REVIEW_ROLES.includes(String(role ?? ''))
}

// Familie ist bewusst grob: Vendor-Pfad, :tag und Version fallen weg, der
// erste Namensteil bleibt. Im Zweifel gilt "gleiche Familie = nicht unabhaengig".
export function modelFamily(modelId) {
  const raw = String(modelId ?? '').trim().toLowerCase()
  if (!raw) return ''
  const base = raw.split('/').pop()
  const noTag = base.split(':')[0]
  return noTag.split('-')[0] || noTag
}

export function routeProviderId(route) {
  return String(route?.provider?.id ?? route?.providerId ?? '')
}

const unique = (list) => [...new Set(list.filter(Boolean))]
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const text = (value) => (typeof value === 'string' ? value.trim() : '')

export function normalizeSubmissions(submissions = []) {
  return (Array.isArray(submissions) ? submissions : [])
    .map((entry) => ({ providerId: routeProviderId(entry), model: String(entry?.model ?? '') }))
    .filter((entry) => entry.model)
}

// Unabhaengig heisst: anderer Anbieter UND andere Modellfamilie als jede
// Einreichung. Eine leere Einreichungsliste ist nie "unabhaengig geprueft".
export function isIndependentRoute(route, submissions = []) {
  const providerId = routeProviderId(route)
  const family = modelFamily(route?.model)
  if (!providerId || !family) return false
  const clean = normalizeSubmissions(submissions)
  if (clean.length === 0) return false
  return clean.every((entry) => {
    if (entry.providerId && providerId === entry.providerId) return false
    return family !== modelFamily(entry.model)
  })
}

export function pickIndependentRoute(routes, submissions = []) {
  const list = Array.isArray(routes) ? routes : []
  return list.find((route) => isIndependentRoute(route, submissions)) || null
}

function fallbackNote(submittedProviders, pool) {
  const providers = unique((Array.isArray(pool) ? pool : []).map(routeProviderId))
  const single = providers.length === 1 && submittedProviders.includes(providers[0])
  return single ? 'single_provider' : 'no_independent_candidate'
}

// Nachweis, den die Runtime nach dem erfolgreichen Turn schreibt.
export function independenceProofFor({ reviewer = {}, submissions = [], pool = [] } = {}) {
  const reviewerProvider = routeProviderId(reviewer)
  const reviewerModel = String(reviewer?.model ?? '')
  const clean = normalizeSubmissions(submissions)
  const submittedProviders = unique(clean.map((entry) => entry.providerId))
  const submittedModels = unique(clean.map((entry) => entry.model))
  const submittedFamilies = unique(submittedModels.map(modelFamily))
  const reviewerFamily = modelFamily(reviewerModel)
  const diverse = isIndependentRoute({ providerId: reviewerProvider, model: reviewerModel }, clean)
  let note = null
  if (clean.length === 0) note = 'no_submission'
  else if (!diverse) note = fallbackNote(submittedProviders, pool)
  return {
    decidedBy: 'runtime',
    reviewerProvider,
    reviewerModel,
    submitterProvider: submittedProviders.join(','),
    submitterModel: submittedModels.join(','),
    submittedProviders,
    submittedModels,
    reviewerFamily,
    submittedFamilies,
    diverse,
    note,
  }
}

const problem = (code, field, message) => ({ code, field, message })

// Prueft Form und Konsistenz des Nachweises. Die Echtheit von decidedBy kann
// der Validator nicht kryptografisch beweisen; im Turn-Pfad erzwingt die
// Runtime den Nachweis und reicht die tatsaechliche Route als Sollwert durch.
export function reviewIndependenceProblem(contract, options = {}) {
  const role = String(options.role ?? contract?.role ?? '')
  if (!isReviewRole(role)) return null
  const proof = contract?.[PROOF_FIELD]
  if (proof === undefined || proof === null) {
    return problem('independence_missing', PROOF_FIELD, 'Pruefnachweis independence fehlt')
  }
  if (!isObject(proof)) {
    return problem('independence_incomplete', PROOF_FIELD, 'independence muss ein Objekt sein')
  }
  for (const field of PROOF_FIELDS) {
    if (!Object.hasOwn(proof, field)) {
      return problem('independence_incomplete', `${PROOF_FIELD}.${field}`, `${field} fehlt im Nachweis`)
    }
  }
  const lists = ['submittedProviders', 'submittedModels', 'submittedFamilies']
  for (const field of lists) {
    if (!Array.isArray(proof[field]) || proof[field].some((entry) => typeof entry !== 'string')) {
      return problem('independence_incomplete', `${PROOF_FIELD}.${field}`, `${field} muss ein String-Array sein`)
    }
  }
  for (const field of ['reviewerProvider', 'reviewerModel', 'submitterProvider', 'submitterModel', 'reviewerFamily']) {
    if (typeof proof[field] !== 'string') {
      return problem('independence_incomplete', `${PROOF_FIELD}.${field}`, `${field} muss Text sein`)
    }
  }
  if (typeof proof.diverse !== 'boolean') {
    return problem('independence_incomplete', `${PROOF_FIELD}.diverse`, 'diverse muss ein Wahrheitswert sein')
  }
  if (proof.decidedBy !== 'runtime') {
    return problem('independence_inconsistent', `${PROOF_FIELD}.decidedBy`, 'Nachweis muss von der Runtime stammen')
  }
  if (proof.note !== null && !INDEPENDENCE_NOTES.includes(proof.note)) {
    return problem('independence_inconsistent', `${PROOF_FIELD}.note`, `unbekannter Vermerk: ${JSON.stringify(proof.note)}`)
  }
  if (!proof.reviewerProvider || !proof.reviewerModel || !proof.reviewerFamily) {
    return problem('independence_incomplete', PROOF_FIELD, 'Pruefer-Route fehlt im Nachweis')
  }
  const noSubmission = proof.note === 'no_submission'
  if (noSubmission) {
    if (proof.submittedProviders.length || proof.submittedModels.length || proof.submittedFamilies.length) {
      return problem('independence_inconsistent', `${PROOF_FIELD}.note`, 'no_submission vertraegt keine Einreichung')
    }
  } else if (!proof.submitterProvider || !proof.submitterModel || proof.submittedModels.length === 0) {
    return problem('independence_incomplete', PROOF_FIELD, 'Einreicher fehlt im Nachweis')
  }
  if (proof.submitterProvider !== proof.submittedProviders.join(',')) {
    return problem('independence_inconsistent', `${PROOF_FIELD}.submitterProvider`, 'submitterProvider widerspricht der Liste')
  }
  if (proof.submitterModel !== proof.submittedModels.join(',')) {
    return problem('independence_inconsistent', `${PROOF_FIELD}.submitterModel`, 'submitterModel widerspricht der Liste')
  }
  if (proof.reviewerFamily !== modelFamily(proof.reviewerModel)) {
    return problem('independence_inconsistent', `${PROOF_FIELD}.reviewerFamily`, 'reviewerFamily passt nicht zum Modell')
  }
  const familySet = unique(proof.submittedModels.map(modelFamily)).sort()
  const claimed = unique(proof.submittedFamilies).sort()
  if (familySet.join(',') !== claimed.join(',') || claimed.length !== proof.submittedFamilies.length) {
    return problem('independence_inconsistent', `${PROOF_FIELD}.submittedFamilies`, 'submittedFamilies passt nicht zu den Modellen')
  }
  if (proof.diverse) {
    if (proof.note !== null) {
      return problem('independence_inconsistent', `${PROOF_FIELD}.note`, 'diverse vertraegt keinen Vermerk')
    }
    const contradicts = proof.submittedProviders.includes(proof.reviewerProvider)
      || proof.submittedModels.includes(proof.reviewerModel)
      || proof.submittedFamilies.includes(proof.reviewerFamily)
    if (contradicts) {
      return problem('independence_inconsistent', PROOF_FIELD, 'diverse widerspricht Anbieter- oder Familienregel')
    }
  } else if (proof.note === null) {
    return problem('independence_inconsistent', `${PROOF_FIELD}.note`, 'ohne Unabhaengigkeit braucht der Nachweis einen Vermerk')
  }
  const actualProvider = text(options.actualProvider)
  const actualModel = text(options.actualModel)
  if (actualProvider && proof.reviewerProvider !== actualProvider) {
    return problem('independence_inconsistent', `${PROOF_FIELD}.reviewerProvider`, 'reviewerProvider widerspricht der tatsaechlichen Route')
  }
  if (actualModel && proof.reviewerModel !== actualModel) {
    return problem('independence_inconsistent', `${PROOF_FIELD}.reviewerModel`, 'reviewerModel widerspricht der tatsaechlichen Route')
  }
  return null
}
