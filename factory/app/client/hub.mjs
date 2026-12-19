// Anzeigehelfer des Hubs: normalisieren, beschriften, Fehler uebersetzen und
// echte Figuren-Spuren mit der Besetzung mischen. Keine erfundenen Werte.
import { extraProgressRoles, figureProgressView } from './honest.mjs'

const isRecord = (value) => Boolean(value && typeof value === 'object' && !Array.isArray(value))
const cleanText = (value) => (typeof value === 'string' ? value.trim() : '')
const cleanInt = (value) => (Number.isInteger(value) && value >= 0 ? value : 0)

function cleanFigures(raw) {
  const out = {}
  if (!isRecord(raw)) return out
  for (const [role, entry] of Object.entries(raw)) {
    const cleanRole = cleanText(role)
    if (!cleanRole || !isRecord(entry)) continue
    const skills = {}
    if (isRecord(entry.skills)) {
      for (const [skillId, skill] of Object.entries(entry.skills)) {
        const cleanSkill = cleanText(skillId)
        if (cleanSkill && isRecord(skill)) skills[cleanSkill] = { xp: cleanInt(skill.xp), level: cleanInt(skill.level) }
      }
    }
    out[cleanRole] = {
      xp: cleanInt(entry.xp),
      level: Number.isInteger(entry.level) && entry.level >= 1 ? entry.level : 1,
      skills,
    }
  }
  return out
}

export function normalizeHub(raw) {
  const source = isRecord(raw?.hub) ? raw.hub : (isRecord(raw) ? raw : {})
  const rawStats = isRecord(source.stats) ? source.stats : {}
  const stats = {
    jobs: cleanInt(rawStats.jobs), completedJobs: cleanInt(rawStats.completedJobs),
    partialJobs: cleanInt(rawStats.partialJobs), deliveries: cleanInt(rawStats.deliveries),
    appliedDeliveries: cleanInt(rawStats.appliedDeliveries), evolutionRuns: cleanInt(rawStats.evolutionRuns),
    promptBlocks: cleanInt(rawStats.promptBlocks), skillBlocks: cleanInt(rawStats.skillBlocks),
    intents: cleanInt(rawStats.intents),
  }
  const upgrades = (Array.isArray(source.upgrades) ? source.upgrades : [])
    .filter(isRecord)
    .map((entry) => {
      const id = cleanText(entry.id)
      if (!id) return null
      return {
        id, kind: cleanText(entry.kind) || 'upgrade', title: cleanText(entry.title) || id,
        lore: cleanText(entry.lore), effect: cleanText(entry.effect),
        requirementLabel: cleanText(entry.requirementLabel),
        current: cleanInt(entry.current), target: cleanInt(entry.target),
        eligible: entry.eligible === true, unlocked: entry.unlocked === true,
      }
    })
    .filter(Boolean)
  return {
    stats,
    xp: cleanInt(source.xp),
    level: Number.isInteger(source.level) && source.level >= 1 ? source.level : 1,
    levelFloor: cleanInt(source.levelFloor),
    nextLevelXp: Number.isInteger(source.nextLevelXp) && source.nextLevelXp > 0 ? source.nextLevelXp : null,
    progress: Number.isInteger(source.progress) ? Math.max(0, Math.min(100, source.progress)) : 0,
    upgrades,
    figures: cleanFigures(source.figures),
  }
}

export function hubKindLabel(kind) {
  if (kind === 'prompt') return 'Prompt'
  if (kind === 'skill') return 'Skill'
  if (kind === 'config') return 'Konfiguration'
  return 'Verbesserung'
}

export function hubLevelTitle(level) {
  if (Number.isInteger(level) && level >= 6) return 'Legende'
  const titles = { 1: 'Neuankoemmling', 2: 'Lehrling', 3: 'Gesellin', 4: 'Meisterin', 5: 'Veteranin' }
  return titles[level] || titles[1]
}

export function hubUpgradeProgress(upgrade) {
  const current = cleanInt(upgrade?.current)
  const target = cleanInt(upgrade?.target)
  const capped = Math.min(current, target)
  const percent = target > 0 ? Math.max(0, Math.min(100, Math.floor((capped / target) * 100))) : 0
  return { current, target, percent, label: `${capped}/${target}` }
}

export function hubError(error) {
  const code = cleanText(error?.code)
  if (code === 'hub_disabled') return 'Der Hub braucht die aktive Evolution-Routine.'
  if (code === 'hub_upgrade_locked') return cleanText(error?.message) || 'Voraussetzung noch nicht erfuellt.'
  if (code === 'hub_upgrade_unknown') return 'Diese Verbesserung kennt der Hub nicht.'
  if (code === 'unauthorized' || error?.status === 401) return 'Token fehlt oder ist ungueltig.'
  if (code === 'invalid_response') return 'Hub-Antwort war unlesbar.'
  if (code === 'internal_error' || error?.status >= 500) return 'Hub-Server meldet einen Fehler.'
  return cleanText(error?.message) || 'Hub konnte nicht geladen werden.'
}

export function hubFigureCards(figures, cast) {
  const source = isRecord(figures) ? figures : {}
  const members = Array.isArray(cast) ? cast.filter(isRecord) : []
  const cards = members.map((member) => {
    const role = cleanText(member.role)
    return {
      id: cleanText(member.id) || role, role, name: cleanText(member.name),
      accent: cleanText(member.accent), perspective: cleanText(member.perspective),
      known: true, progress: figureProgressView(source[role]),
    }
  })
  const knownRoles = members.map((member) => cleanText(member.role))
  for (const role of extraProgressRoles(source, knownRoles)) {
    cards.push({
      id: role, role, name: '', accent: '#c8b07a', perspective: 'Weitere Rolle',
      known: false, progress: figureProgressView(source[role]),
    })
  }
  return cards
}
