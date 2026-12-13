// Klassifikation und Bemessung: Arbeitsdomaene, Katalogwahl, Schwierigkeit,
// Level-Kurve, Pool-Kapazitaet und Trigger-Vorschlaege.
import { ROLE_AFFINITIES, DOMAIN_KEYWORDS, SKILL_CATALOG, DOMAIN_META } from './catalog.mjs'
import { detectWorkSpecialization } from './specializations.mjs'
import { sanitizeSkillTrigger } from './sanitize.mjs'
import { matchesKeyword, safeParse } from './shared.mjs'
export function roleAffinity(role) {
  const key = String(role || '').toLowerCase()
  return ROLE_AFFINITIES[key] || { preferred: ['planning', 'debugging', 'testing'], defaultDomain: 'planning', bonusMult: 1.25 }
}

export function preferredDirectionLabels(role) {
  const aff = roleAffinity(role)
  return aff.preferred.map((d) => DOMAIN_META[d]?.label || d)
}

export function skillNextXpForLevel(level) {
  const lvl = Math.max(1, Number(level) || 1)
  return 30 * lvl
}

export function resolvePoolCapacity(agentLevel = 1, prefRow = null) {
  if (prefRow && Number(prefRow.max_slots) >= 4) {
    return Math.max(4, Math.min(6, Number(prefRow.max_slots)))
  }
  const lvl = Math.max(1, Number(agentLevel) || 1)
  if (lvl >= 4) return 6
  if (lvl >= 3) return 5
  return 4
}

export function classifyWorkDomain({ task = '', context = '', contract = null, role = '', stage = '' } = {}) {
  // Missionsstufen beschreiben den Ablauf, nicht automatisch die Fachdomäne.
  // "implement" kann genauso API/SQLite wie UI bedeuten. Der konkrete Auftrag
  // gewinnt; die Stufe dient nur als Fallback, wenn der Inhalt nichts hergibt.
  let stageFallback = null
  if (stage) {
    const st = String(stage).toLowerCase()
    if (st === 'plan') stageFallback = 'planning'
    else if (st === 'plan-review' || st === 'adversarial-review') stageFallback = 'review'
    else if (st === 'implement') stageFallback = 'frontend'
    else if (st === 'harden') stageFallback = 'debugging'
    else if (st === 'final-gate') stageFallback = 'testing'
    else if (st === 'push') stageFallback = 'release'
  }
  const contractText = contract && typeof contract === 'object'
    ? [contract.summary, ...(Array.isArray(contract.evidence) ? contract.evidence : [])].filter(Boolean).join(' ')
    : ''
  const text = `${task} ${context} ${contractText}`

  let bestDomain = null
  let bestScore = 0
  for (const [domain, words] of Object.entries(DOMAIN_KEYWORDS)) {
    let score = 0
    for (const w of words) {
      if (matchesKeyword(text, w)) score += 1
    }
    if (score > bestScore) {
      bestScore = score
      bestDomain = domain
    }
  }
  if (bestDomain && bestScore > 0) return bestDomain
  const specialization = detectWorkSpecialization({ role, task, context, contract })
  return specialization?.defaultDomain || stageFallback || roleAffinity(role).defaultDomain
}

export function selectSkillSpec(domain, { task = '', context = '', contract = null, role = '' } = {}) {
  const text = `${task} ${context} ${contract?.summary || ''}`
  const haystack = text.toLowerCase()
  const specialization = detectWorkSpecialization({ role, task, context, contract })
  if (specialization?.coreSkills?.length) {
    let specialized = null
    let specializedScore = -1
    for (const item of specialization.coreSkills) {
      let score = item.domain === domain ? 2 : 0
      for (const keyword of item.keywords || []) {
        if (matchesKeyword(text, keyword)) score += 1
      }
      if (score > specializedScore) {
        specializedScore = score
        specialized = item
      }
    }
    if (specialized && specializedScore > 0) {
      return { ...specialized, specialization: specialization.id }
    }
  }
  const list = SKILL_CATALOG[domain] || SKILL_CATALOG.planning
  let best = list[0]
  let bestScore = -1
  for (const item of list) {
    let score = 0
    for (const kw of item.keywords) {
      if (matchesKeyword(text, kw)) score += 1
    }
    if (score > bestScore) {
      bestScore = score
      best = item
    }
  }
  // Deterministischer Tie-Breaker anhand der Auftragslaenge, damit verschiedene
  // Aufgaben im selben Bereich unterschiedliche Skills praegen koennen.
  if (bestScore <= 0 && haystack.trim()) {
    let h = 0
    for (let i = 0; i < Math.min(haystack.length, 64); i += 1) h = (h * 31 + haystack.charCodeAt(i)) | 0
    best = list[Math.abs(h) % list.length]
  }
  return { ...best, specialization: specialization?.id || '' }
}

export function computeWorkDifficulty(job = {}, { isStage = false } = {}) {
  const usage = typeof job.usage === 'string' ? safeParse(job.usage, {}) : (job.usage || {})
  const totalTok = Number(usage.prompt_tokens || 0) + Number(usage.completion_tokens || 0)
  const ctxBytes = Number(job.context_bytes || job.contextBytes || 0)
  const hasContract = Boolean(job.contract && !job.contract_error && !job.contractError)
  const isWarn = job.status === 'complete_with_errors'

  let difficulty = 1
  if (totalTok >= 900 || ctxBytes >= 6000 || isStage) difficulty = 2
  if (totalTok >= 2400 || ctxBytes >= 16000 || (isStage && hasContract)) difficulty = 3

  let baseXp = difficulty === 3 ? 28 : difficulty === 2 ? 20 : 14
  if (hasContract) baseXp += 4
  if (isStage) baseXp += 6
  if (isWarn) baseXp = Math.max(6, Math.round(baseXp * 0.5))

  return { difficulty, baseXp, totalTok, hasContract }
}

export function defaultTriggersForSkill(domain, spec = {}, extra = []) {
  const list = [
    ...(Array.isArray(extra) ? extra : []),
    ...(Array.isArray(spec.keywords) ? spec.keywords : []),
    ...(DOMAIN_KEYWORDS[domain] || []).slice(0, 4),
  ]
    .map(sanitizeSkillTrigger)
    .filter(Boolean)
  return [...new Set(list)].slice(0, 10)
}
