// Laufdauer (Effort): drei monotone Profile plus Auto-Modus. Auto schaetzt
// die Aufgabengroesse deterministisch aus strukturellen Signalen und waehlt
// ein Profil; ein einfaches Ziel bekommt weniger Raum, kein pauschales Maximum.
import { RuntimeError } from './errors.mjs'

export const EFFORT_MODES = Object.freeze(['auto', 'quick', 'balanced', 'thorough'])
export const EFFORT_LABELS = Object.freeze({
  auto: 'Auto', quick: 'Schnell', balanced: 'Ausgewogen', thorough: 'Gruendlich',
})

const MANUAL_MODES = Object.freeze(['quick', 'balanced', 'thorough'])
const ROLE_WEIGHTS = Object.freeze({
  orchestrator: 2, 'team-lead': 2, 'department-manager': 2, thinker: 2,
  crosscheck: 1, 'evil-twin': 1, 'test-agent': 1, gate: 1, 'red-team': 1,
})
const SMALL_MAX = 3
const MEDIUM_MAX = 7

const cleanText = (value) => (typeof value === 'string' ? value.trim() : '')

export function normalizeEffortMode(value, { fallback = 'balanced' } = {}) {
  const empty = value === undefined || value === null || (typeof value === 'string' && !value.trim())
  if (empty) {
    if (fallback === null || fallback === undefined) {
      throw new RuntimeError('bad_request', `effort fehlt; erlaubt: ${EFFORT_MODES.join(', ')}`)
    }
    return normalizeEffortMode(fallback, { fallback: null })
  }
  const raw = typeof value === 'string' ? value.trim().toLowerCase() : ''
  if (!raw || !EFFORT_MODES.includes(raw)) {
    throw new RuntimeError('bad_request', `effort muss ${EFFORT_MODES.join(', ')} sein`)
  }
  return raw
}

function cleanBase(base) {
  const maxSteps = Number.isInteger(base?.maxSteps) && base.maxSteps >= 1 ? base.maxSteps : 6
  const timeoutMs = Number.isInteger(base?.timeoutMs) && base.timeoutMs >= 1000 ? base.timeoutMs : 120000
  return { maxSteps, timeoutMs }
}

export function profileLimits(profile, base = {}) {
  if (!MANUAL_MODES.includes(profile)) {
    throw new RuntimeError('bad_request', `Effort-Profil unbekannt: ${String(profile)}`)
  }
  const { maxSteps: baseSteps, timeoutMs: baseTimeout } = cleanBase(base)
  if (profile === 'quick') {
    const maxSteps = Math.max(1, Math.ceil(baseSteps * 0.5))
    return {
      profile, maxSteps, maxGenerations: 1,
      timeoutMs: Math.max(1000, Math.floor(baseTimeout * 0.5)),
      chainSteps: maxSteps,
    }
  }
  if (profile === 'balanced') {
    return {
      profile, maxSteps: baseSteps, maxGenerations: 3,
      timeoutMs: baseTimeout, chainSteps: baseSteps * 2,
    }
  }
  const maxSteps = Math.min(100, Math.max(baseSteps + 2, baseSteps * 2))
  return {
    profile, maxSteps, maxGenerations: 5,
    timeoutMs: Math.min(3600000, baseTimeout * 2),
    chainSteps: maxSteps * 4,
  }
}

function pathReferenceCount(text) {
  const found = new Set()
  const pattern = /(?:^|[\s(])((?:\.{0,2}\/)?(?:[\w.-]+\/)+[\w./-]+|[\w-]+\.(?:mjs|js|jsx|ts|tsx|json|md|txt|css|html|yml|yaml|sh|py))\b/g
  let match = pattern.exec(text)
  while (match) {
    found.add(match[1])
    match = pattern.exec(text)
  }
  return found.size
}

export function estimateGoalSize(goal, { role = '', stage = '', mission = false } = {}) {
  const text = cleanText(goal)
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  const listItems = lines.filter((line) => /^(?:[-*+]|\d+[.)])\s+/.test(line)).length
  const clauses = text.split(/[.!?;:\n]+/).map((part) => part.trim()).filter(Boolean).length
  const pathRefs = pathReferenceCount(text)
  const roleWeight = ROLE_WEIGHTS[cleanText(role).toLowerCase()] ?? 0
  const missionBonus = mission ? 2 : 0
  const score = Math.ceil(text.length / 120)
    + Math.min(6, listItems * 2)
    + Math.min(4, Math.max(0, clauses - 1))
    + Math.min(4, pathRefs)
    + roleWeight
    + missionBonus
  const size = score <= SMALL_MAX ? 'small' : (score <= MEDIUM_MAX ? 'medium' : 'large')
  const profile = size === 'small' ? 'quick' : (size === 'medium' ? 'balanced' : 'thorough')
  return {
    size,
    score,
    factors: {
      chars: text.length,
      lines: lines.length,
      listItems,
      clauses,
      pathRefs,
      roleWeight,
      mission: Boolean(mission),
    },
    profile,
  }
}

export function resolveEffort({ mode = 'balanced', goal = '', role = '', stage = '', mission = false, base = {} } = {}) {
  const normalized = normalizeEffortMode(mode)
  if (normalized === 'auto') {
    const estimate = estimateGoalSize(goal, { role, stage, mission })
    const limits = profileLimits(estimate.profile, base)
    return {
      mode: 'auto',
      requested: 'auto',
      source: 'auto',
      profile: limits.profile,
      label: EFFORT_LABELS[limits.profile],
      size: estimate.size,
      score: estimate.score,
      factors: estimate.factors,
      maxSteps: limits.maxSteps,
      maxGenerations: limits.maxGenerations,
      chainSteps: limits.chainSteps,
      timeoutMs: limits.timeoutMs,
    }
  }
  const limits = profileLimits(normalized, base)
  return {
    mode: normalized,
    requested: normalized,
    source: 'manual',
    profile: limits.profile,
    label: EFFORT_LABELS[limits.profile],
    size: null,
    score: null,
    factors: null,
    maxSteps: limits.maxSteps,
    maxGenerations: limits.maxGenerations,
    chainSteps: limits.chainSteps,
    timeoutMs: limits.timeoutMs,
  }
}

export function describeEffort(base = {}) {
  const profiles = {}
  for (const profile of MANUAL_MODES) {
    profiles[profile] = { label: EFFORT_LABELS[profile], ...profileLimits(profile, base) }
  }
  return {
    modes: EFFORT_MODES.map((id) => ({ id, label: EFFORT_LABELS[id], auto: id === 'auto' })),
    profiles,
    auto: {
      thresholds: { smallMax: SMALL_MAX, mediumMax: MEDIUM_MAX },
      sizes: [
        { id: 'small', label: 'Klein', profile: 'quick' },
        { id: 'medium', label: 'Mittel', profile: 'balanced' },
        { id: 'large', label: 'Gross', profile: 'thorough' },
      ],
    },
  }
}
