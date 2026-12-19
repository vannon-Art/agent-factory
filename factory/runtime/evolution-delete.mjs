// Loescht Prompt-/Skill-Bloecke gezielt per ID. Die Duplikatlogik liegt in
// factory/evolution/duplicates.mjs; hier bleibt nur die SQL-Ausfuehrung.
import { RuntimeError } from './errors.mjs'

function cleanIds(ids) {
  if (!Array.isArray(ids)) throw new RuntimeError('bad_request', 'ids muss ein Array sein')
  const out = []
  const seen = new Set()
  for (const entry of ids) {
    if (typeof entry !== 'string' || !entry.trim()) {
      throw new RuntimeError('bad_request', 'ids enthaelt keine gueltige ID')
    }
    const id = entry.trim()
    if (seen.has(id)) continue
    seen.add(id)
    out.push(id)
  }
  return out
}

export function createEvolutionDelete({ db } = {}) {
  if (!db || typeof db.prepare !== 'function') {
    throw new RuntimeError('runtime_error', 'Evolution-Delete braucht eine DB')
  }
  const deletePrompt = db.prepare('DELETE FROM prompt_blocks WHERE id = ?')
  const deleteSkill = db.prepare('DELETE FROM skill_blocks WHERE id = ?')
  const remove = (statement, ids) => {
    let removed = 0
    for (const id of cleanIds(ids)) removed += Number(statement.run(id).changes || 0)
    return removed
  }
  return {
    deletePromptBlocks: (ids) => remove(deletePrompt, ids),
    deleteSkillBlocks: (ids) => remove(deleteSkill, ids),
  }
}
