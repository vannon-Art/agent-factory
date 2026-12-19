// Duplikate in Prompt-/Skill-Bloecken: normale Inhalte werden auf einen
// kanonischen Block reduziert und bei Routine-Laeufen wiederverwendet.
// Versionsreihen (Titel mit "v2", "v3", ... oder gleicher Skill-Stamm) ziehen
// auf die aktuelle Fassung zusammen, damit alte Staende den Prompt nicht fluten.
import { RuntimeError } from '../runtime/errors.mjs'

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const norm = (value) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').toLowerCase() : '')
const VERSION_SUFFIX = /(?:^|[\s\-_:([])[\s\-_:]*[\(\[]?\s*(?:v|version|rev|revision)\.?\s*\d+(?:\.\d+)*\s*[\)\]]?\s*$/i

const versionStem = (title) => norm(title).replace(VERSION_SUFFIX, '').trim()

function normList(value) {
  if (!Array.isArray(value)) return ''
  return [...new Set(value.map(norm).filter(Boolean))].sort().join(',')
}

export function promptBlockKey(block) {
  if (!isObject(block)) return ''
  return [norm(block.role), norm(block.part), norm(block.title), norm(block.body)].join('\u0000')
}

export function skillBlockKey(block) {
  if (!isObject(block)) return ''
  return [
    norm(block.skillId), norm(block.title), norm(block.body),
    normList(block.roles), normList(block.stages),
  ].join('\u0000')
}

// Versionsschluessel ignorieren den Versionssuffix im Titel: "Belegregel v2"
// und "Belegregel v3" sind dieselbe Regel, nur unterschiedlich alt.
export function promptVersionKey(block) {
  if (!isObject(block)) return ''
  return [norm(block.role), norm(block.part), versionStem(block.title)].join('\u0000')
}

export function skillVersionKey(block) {
  if (!isObject(block)) return ''
  return [norm(block.skillId), versionStem(block.title)].join('\u0000')
}

export function uniqueByKey(items, keyOf) {
  if (!Array.isArray(items)) return []
  const seen = new Set()
  const out = []
  for (const item of items) {
    const key = keyOf(item)
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push(item)
  }
  return out
}

function duplicateIds(blocks, keyOf) {
  if (!Array.isArray(blocks)) return []
  const seen = new Set()
  const duplicates = []
  for (const block of blocks) {
    const key = keyOf(block)
    if (!key) continue
    if (seen.has(key)) duplicates.push(block.id)
    else seen.add(key)
  }
  return duplicates
}

function newestFirst(a, b) {
  return (Number(b.weight) || 0) - (Number(a.weight) || 0)
    || (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0)
    || (String(b.id) > String(a.id) ? 1 : String(b.id) < String(a.id) ? -1 : 0)
}

// Innerhalb einer Versionsreihe bleibt die aktuelle Fassung stehen: hoeheres
// Gewicht zuerst, bei Gleichstand der neueste Block.
function supersededIds(blocks, versionKeyOf) {
  const groups = new Map()
  for (const block of Array.isArray(blocks) ? blocks : []) {
    const key = versionKeyOf(block)
    if (!key) continue
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(block)
  }
  const out = []
  for (const group of groups.values()) {
    if (group.length < 2) continue
    const [keep, ...older] = group.slice().sort(newestFirst)
    for (const block of older) if (block.id !== keep.id) out.push(block.id)
  }
  return out
}

// Die Listen kommen bereits sortiert (Gewicht absteigend, aeltester zuerst);
// der erste Block je Inhalt bleibt als kanonische Fassung stehen. Danach
// fliegen ueberholte Versionsstaende mit demselben Titel-Stamm raus.
export function dedupeEvolutionBlocks({ store } = {}) {
  if (!store || typeof store.listPromptBlocks !== 'function' || typeof store.listSkillBlocks !== 'function'
    || typeof store.deletePromptBlocks !== 'function' || typeof store.deleteSkillBlocks !== 'function') {
    throw new RuntimeError('runtime_error', 'Duplikatbereinigung braucht einen Evolution-Store')
  }
  const removedPromptIds = []
  const removedSkillIds = []
  for (const status of ['active', 'retired']) {
    const prompts = store.listPromptBlocks({ status })
    const exactPrompts = new Set(duplicateIds(prompts, promptBlockKey))
    const oldPrompts = supersededIds(prompts.filter((block) => !exactPrompts.has(block.id)), promptVersionKey)
    removedPromptIds.push(...exactPrompts, ...oldPrompts)
    const skills = store.listSkillBlocks({ status })
    const exactSkills = new Set(duplicateIds(skills, skillBlockKey))
    const oldSkills = supersededIds(skills.filter((block) => !exactSkills.has(block.id)), skillVersionKey)
    removedSkillIds.push(...exactSkills, ...oldSkills)
  }
  if (removedPromptIds.length > 0) store.deletePromptBlocks(removedPromptIds)
  if (removedSkillIds.length > 0) store.deleteSkillBlocks(removedSkillIds)
  return {
    removedPromptIds,
    removedSkillIds,
    removedCount: removedPromptIds.length + removedSkillIds.length,
  }
}
