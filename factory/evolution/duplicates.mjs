// Duplikate in Prompt-/Skill-Bloecken: normale Inhalte werden auf einen
// kanonischen Block reduziert und bei Routine-Laeufen wiederverwendet.
import { RuntimeError } from '../runtime/errors.mjs'

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const norm = (value) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').toLowerCase() : '')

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

// Die Listen kommen bereits sortiert (Gewicht absteigend, aeltester zuerst);
// der erste Block je Inhalt bleibt als kanonische Fassung stehen.
export function dedupeEvolutionBlocks({ store } = {}) {
  if (!store || typeof store.listPromptBlocks !== 'function' || typeof store.listSkillBlocks !== 'function'
    || typeof store.deletePromptBlocks !== 'function' || typeof store.deleteSkillBlocks !== 'function') {
    throw new RuntimeError('runtime_error', 'Duplikatbereinigung braucht einen Evolution-Store')
  }
  const removedPromptIds = []
  const removedSkillIds = []
  for (const status of ['active', 'retired']) {
    removedPromptIds.push(...duplicateIds(store.listPromptBlocks({ status }), promptBlockKey))
    removedSkillIds.push(...duplicateIds(store.listSkillBlocks({ status }), skillBlockKey))
  }
  if (removedPromptIds.length > 0) store.deletePromptBlocks(removedPromptIds)
  if (removedSkillIds.length > 0) store.deleteSkillBlocks(removedSkillIds)
  return {
    removedPromptIds,
    removedSkillIds,
    removedCount: removedPromptIds.length + removedSkillIds.length,
  }
}
