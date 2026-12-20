// Training: die Learnings aus der History-Pipeline, gelesen aus echten
// Bausteinen mit source "history" und ihren Routine-Notizen. Keine erfundenen
// Punkte, keine Prozentwerte; leere Listen bleiben leer.
const asArray = (value) => (Array.isArray(value) ? value : [])
const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const clean = (value) => (typeof value === 'string' ? value.trim() : '')

export function trainingSummary(view = {}) {
  const prompts = asArray(view?.promptBlocks).filter(isRecord).filter((block) => clean(block.source) === 'history')
  const skills = asArray(view?.skillBlocks).filter(isRecord).filter((block) => clean(block.source) === 'history')
  const notes = asArray(view?.notes).filter(isRecord).filter((note) => clean(note.kind) === 'history')
  const learnings = [...prompts, ...skills].map((block) => ({
    id: clean(block.id) || clean(block.skillId),
    title: clean(block.title) || clean(block.skillId) || 'Learning',
    body: clean(block.body),
    role: clean(block.role) || clean(block.skillId) || '*',
    weight: Number.isInteger(block.weight) ? block.weight : null,
    evidence: clean(block.evidence),
  }))
  return { learnings, notes, count: learnings.length, lastNote: notes[0] || null }
}
