// Hub: spielerische Verpackung echter Factory-Daten. XP, Stufen und Upgrades
// kommen ausschliesslich aus Store und Event-Log; Freischaltungen legen echte
// Prompt-/Skill-Bausteine oder Einstellungen an, die der naechste Lauf nutzt.
import { RuntimeError } from '../runtime/errors.mjs'
import { roleLevelForXp } from '../skills/progression.mjs'

export const HUB_BUDGET_KEY = 'hub.promptBudget'
export const HUB_UNLOCK_KEY = 'hub.unlocks'
export const HUB_DEFAULT_BUDGET = 6000
export const HUB_UPGRADED_BUDGET = 7200
export const HUB_PROMPT_BLOCK_ID = 'hub-prompt-handoff'
export const HUB_SKILL_BLOCK_ID = 'hub-skill-proof'
export const HUB_SKILL_ID = 'hub-belegwaechter'

export const HUB_LEVEL_THRESHOLDS = Object.freeze([0, 50, 140, 300, 520, 820])

export const HUB_UPGRADES = Object.freeze([
  Object.freeze({
    id: 'handoff-schmiede', kind: 'prompt', title: 'Handoff-Schmiede',
    lore: 'Ein Abschluss ohne Uebergabe ist ein halber Sieg. Die Gilde schmiedet daraus eine brauchbare Spur.',
    effect: 'Legt den Prompt-Baustein „Hub: Handoff schaerfen“ fuer alle Rollen an. Er wirkt ab dem naechsten Lauf im Systemprompt.',
    requirement: Object.freeze({ stat: 'completedJobs', target: 1 }),
    requirementLabel: '1 abgeschlossene Quest',
  }),
  Object.freeze({
    id: 'beleg-waechter', kind: 'skill', title: 'Beleg-Waechter',
    lore: 'Behauptungen ohne Beleg landen in der Rumpelkammer. Der Waechter laesst nur pruefbare Spuren durch.',
    effect: 'Legt den gelernten Skill „hub-belegwaechter“ an. Die Skill-Engine waehlt ihn bei Editor, Crosscheck und Evil Twin ab dem naechsten Lauf aus.',
    requirement: Object.freeze({ stat: 'deliveries', target: 1 }),
    requirementLabel: '1 Beute-Stueck (Lieferung)',
  }),
  Object.freeze({
    id: 'weitblick', kind: 'config', title: 'Weitblick',
    lore: 'Mehr gelernte Weisheit passt in den Rucksack, ohne dass etwas herausfaellt.',
    effect: 'Hebt das Prompt-Budget von 6000 auf 7200 Zeichen. Mehr gelernte Bausteine passen ab dem naechsten Lauf in den Prompt.',
    requirement: Object.freeze({ stat: 'evolutionRuns', target: 1 }),
    requirementLabel: '1 abgeschlossener Routine-Lauf',
  }),
])

export function hubLevelForXp(xp) {
  const safe = Number.isInteger(xp) && xp >= 0 ? xp : 0
  let level = 1
  for (let index = 1; index < HUB_LEVEL_THRESHOLDS.length; index += 1) {
    if (safe >= HUB_LEVEL_THRESHOLDS[index]) level = index + 1
  }
  const levelFloor = HUB_LEVEL_THRESHOLDS[level - 1]
  const nextLevelXp = level < HUB_LEVEL_THRESHOLDS.length ? HUB_LEVEL_THRESHOLDS[level] : null
  const span = nextLevelXp === null ? 1 : Math.max(1, nextLevelXp - levelFloor)
  const into = Math.max(0, safe - levelFloor)
  const progress = nextLevelXp === null ? 100 : Math.min(100, Math.floor((into / span) * 100))
  return { level, xp: safe, levelFloor, nextLevelXp, progress }
}

const safeList = (fn) => {
  try {
    const value = fn()
    return Array.isArray(value) ? value : []
  } catch {
    return []
  }
}

export function hubStats(store) {
  const jobs = safeList(() => store.listJobs())
  let completedJobs = 0
  let partialJobs = 0
  let deliveries = 0
  let appliedDeliveries = 0
  let jobXp = 0
  for (const job of jobs) {
    if (job?.state === 'complete') {
      completedJobs += 1
      jobXp += 20
    } else if (job?.state === 'complete_with_warnings') {
      completedJobs += 1
      jobXp += 12
    } else if (job?.state === 'partial') {
      partialJobs += 1
      jobXp += 5
    }
    if (job?.deliverable) {
      deliveries += 1
      if (job.deliverable.applied === true) {
        appliedDeliveries += 1
        jobXp += 15
      }
    }
  }
  const runs = safeList(() => store.listRoutineRuns({ limit: 500 }))
  const completedRuns = runs.filter((run) => run?.status === 'complete').length
  const promptBlocks = safeList(() => store.listPromptBlocks({ status: 'active' })).length
  const skillBlocks = safeList(() => store.listSkillBlocks({ status: 'active' })).length
  const intents = safeList(() => store.listIntents({ status: 'active' })).length
  const learningXp = promptBlocks * 5 + skillBlocks * 6 + intents * 4 + completedRuns * 10
  return {
    jobs: jobs.length, completedJobs, partialJobs, deliveries, appliedDeliveries,
    evolutionRuns: completedRuns, promptBlocks, skillBlocks, intents,
    xp: jobXp + learningXp,
  }
}

function hubFigures(store) {
  const rows = safeList(() => store.listSkillProgress())
  const map = new Map()
  for (const row of rows) {
    if (!row?.role || !row?.skillId) continue
    if (!map.has(row.role)) map.set(row.role, { role: row.role, xp: 0, level: 1, skills: {} })
    const figure = map.get(row.role)
    figure.skills[row.skillId] = {
      xp: Number.isInteger(row.xp) && row.xp >= 0 ? row.xp : 0,
      level: Number.isInteger(row.level) && row.level >= 0 ? row.level : 0,
    }
  }
  for (const figure of map.values()) {
    figure.xp = Object.values(figure.skills).reduce((sum, skill) => sum + skill.xp, 0)
    figure.level = roleLevelForXp(figure.xp)
  }
  return Object.fromEntries([...map.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
}

function readUnlocked(store) {
  const raw = store && typeof store.getSetting === 'function' ? store.getSetting(HUB_UNLOCK_KEY) : null
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? [...new Set(parsed.filter((id) => typeof id === 'string'))] : []
  } catch {
    return []
  }
}

export function hubSnapshot(store) {
  const stats = hubStats(store)
  const levelInfo = hubLevelForXp(stats.xp)
  const unlocked = readUnlocked(store)
  const upgrades = HUB_UPGRADES.map((upgrade) => {
    const current = stats[upgrade.requirement.stat] ?? 0
    return {
      id: upgrade.id, kind: upgrade.kind, title: upgrade.title, lore: upgrade.lore, effect: upgrade.effect,
      requirementLabel: upgrade.requirementLabel, current, target: upgrade.requirement.target,
      eligible: current >= upgrade.requirement.target, unlocked: unlocked.includes(upgrade.id),
    }
  })
  return {
    stats, xp: stats.xp, level: levelInfo.level, levelFloor: levelInfo.levelFloor,
    nextLevelXp: levelInfo.nextLevelXp, progress: levelInfo.progress,
    figures: hubFigures(store), upgrades,
  }
}

function ensurePromptBlock(store, at) {
  const existing = safeList(() => store.listPromptBlocks({ status: 'active' }))
    .some((block) => block?.id === HUB_PROMPT_BLOCK_ID)
  if (existing) return
  try {
    store.createPromptBlock({
      id: HUB_PROMPT_BLOCK_ID, role: '*', part: 'handoff', title: 'Hub: Handoff schaerfen',
      body: 'Schliesse jeden Abschluss mit einem konkreten Handoff: naechster Schritt, offene Punkte und betroffene Pfade. Keine leeren Uebergaben.',
      weight: 8, status: 'active', source: 'hub', evidence: 'Hub-Upgrade Handoff-Schmiede', now: at,
    })
  } catch (error) {
    if (error?.code !== 'block_exists') throw error
  }
}

function ensureSkillBlock(store, at) {
  const existing = safeList(() => store.listSkillBlocks({ status: 'active' }))
    .some((block) => block?.id === HUB_SKILL_BLOCK_ID)
  if (existing) return
  try {
    store.createSkillBlock({
      id: HUB_SKILL_BLOCK_ID, skillId: HUB_SKILL_ID, title: 'Beleg-Waechter',
      body: 'Belege jede Aenderung mit Test, Pfad und Zeile. Melde fehlende Belege ausdruecklich statt sie zu erfinden.',
      roles: ['editor', 'crosscheck', 'evil-twin'], stages: ['implement', 'plan-review', 'adversarial-review'],
      weight: 8, status: 'active', source: 'hub', evidence: 'Hub-Upgrade Beleg-Waechter', now: at,
    })
  } catch (error) {
    if (error?.code !== 'block_exists') throw error
  }
}

export function unlockHubUpgrade({ store, upgradeId, now: at } = {}) {
  if (!store || typeof store.getSetting !== 'function' || typeof store.setSetting !== 'function') {
    throw new RuntimeError('runtime_error', 'Hub-Store fehlt')
  }
  const id = typeof upgradeId === 'string' ? upgradeId.trim() : ''
  const upgrade = HUB_UPGRADES.find((entry) => entry.id === id)
  if (!upgrade) throw new RuntimeError('hub_upgrade_unknown', `Hub-Upgrade unbekannt: ${id || '(leer)'}`)
  const unlocked = readUnlocked(store)
  if (unlocked.includes(id)) return hubSnapshot(store)
  const stats = hubStats(store)
  const current = stats[upgrade.requirement.stat] ?? 0
  if (current < upgrade.requirement.target) {
    throw new RuntimeError('hub_upgrade_locked', `Voraussetzung fehlt: ${upgrade.requirementLabel} (${current}/${upgrade.requirement.target})`)
  }
  const stamp = typeof at === 'function' ? at() : (Number.isInteger(at) ? at : Date.now())
  if (upgrade.kind === 'prompt') ensurePromptBlock(store, stamp)
  else if (upgrade.kind === 'skill') ensureSkillBlock(store, stamp)
  else if (upgrade.kind === 'config') store.setSetting(HUB_BUDGET_KEY, String(HUB_UPGRADED_BUDGET), { now: stamp })
  store.setSetting(HUB_UNLOCK_KEY, JSON.stringify([...unlocked, id]), { now: stamp })
  return hubSnapshot(store)
}

export function hubPromptBudget(store) {
  const raw = store && typeof store.getSetting === 'function' ? store.getSetting(HUB_BUDGET_KEY) : null
  const value = Number.parseInt(String(raw ?? ''), 10)
  return Number.isInteger(value) && value >= 1000 && value <= 20000 ? value : HUB_DEFAULT_BUDGET
}
