// Prompt-Assembler: Der feste Rollentext bleibt die Identitaet, wird aber in
// Teile zerlegt. Die Runtime verbindet Basisteile, ausgewaehlte Skills und
// gelernte Prompt-Bloecke nach strukturierter Notwendigkeit (Rolle, Stufe,
// Skills, Intents, Gewicht, Budget) — nie per Regex auf dem Auftragstext.
export const PROMPT_BUDGET_CHARS = 6000

function invalid(message) {
  const error = new Error(`Prompt ungueltig: ${message}`)
  error.code = 'prompt_invalid'
  return error
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const clean = (value) => (typeof value === 'string' ? value.trim() : '')
const compareId = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

export function splitBasePrompt(rolePrompt) {
  if (typeof rolePrompt !== 'string') throw invalid('rolePrompt muss Text sein')
  if (!rolePrompt) throw invalid('rolePrompt ist leer')
  const normalized = rolePrompt.replace(/\r\n?/g, '\n').trim()
  if (!normalized) return []
  const parts = []
  let identitySeen = false
  let directive = 0
  for (const raw of normalized.split(/\n\s*\n/)) {
    const body = raw.trim()
    if (!body) continue
    let key
    if (body.startsWith('SKILLS:')) key = 'refs'
    else if (body === '{{"Skillinhalt"}}') key = 'skills'
    else if (!identitySeen) {
      key = 'identity'
      identitySeen = true
    } else {
      directive += 1
      key = `directive-${directive}`
    }
    parts.push({ key, body })
  }
  return parts
}

function renderSkills(selectedSkills) {
  if (!Array.isArray(selectedSkills)) throw invalid('selectedSkills muss ein Array sein')
  const rendered = []
  for (const skill of selectedSkills) {
    if (!isObject(skill) || !clean(skill.id) || !clean(skill.name)) throw invalid('Skill braucht id und name')
    const guidance = clean(skill.guidance) || clean(skill.description)
    rendered.push(`### Skill ${clean(skill.id)} (${clean(skill.name)})\n${guidance}`.trim())
  }
  return rendered.join('\n\n')
}

function matchIntents(intents, { role, stage, selectedIds }) {
  if (!Array.isArray(intents)) throw invalid('intents muss ein Array sein')
  const matched = []
  for (const intent of intents) {
    if (!isObject(intent)) throw invalid('Intent ist kein Objekt')
    const status = intent.status ?? 'active'
    if (status !== 'active') continue
    const id = clean(intent.id)
    if (!id) throw invalid('Intent ohne id')
    const iRole = clean(intent.role).toLowerCase()
    const iStage = clean(intent.stage).toLowerCase()
    const iSkill = clean(intent.skillId).toLowerCase()
    if (iRole && iRole !== role) continue
    if (iStage && iStage !== stage) continue
    if (iSkill && !selectedIds.has(iSkill)) continue
    const weight = Number.isInteger(intent.weight) && intent.weight > 0 ? intent.weight : 1
    const score = weight * (
      1 + (iRole && iRole === role ? 2 : 0) + (iStage && iStage === stage ? 2 : 0) + (iSkill && selectedIds.has(iSkill) ? 3 : 0)
    )
    matched.push({ id, part: clean(intent.part).toLowerCase(), weight, score })
  }
  matched.sort((a, b) => b.score - a.score || compareId(a.id, b.id))
  return matched
}

function selectBlocks(blocks, { role, matchedIntents }) {
  if (!Array.isArray(blocks)) throw invalid('blocks muss ein Array sein')
  const candidates = []
  for (const block of blocks) {
    if (!isObject(block)) throw invalid('Prompt-Baustein ist kein Objekt')
    const status = block.status ?? 'active'
    if (status !== 'active') continue
    const id = clean(block.id)
    const title = clean(block.title)
    const body = clean(block.body)
    const blockRole = clean(block.role).toLowerCase()
    if (!id || !title || !body || !blockRole) throw invalid('Prompt-Baustein braucht id, role, title und body')
    if (blockRole !== '*' && blockRole !== role) continue
    const part = clean(block.part).toLowerCase()
    const weight = Number.isInteger(block.weight) && block.weight > 0 ? block.weight : 1
    const intentBonus = matchedIntents
      .filter((intent) => intent.part && intent.part === part)
      .reduce((sum, intent) => sum + intent.weight, 0)
    candidates.push({ id, title, body, score: weight * 10 + intentBonus })
  }
  candidates.sort((a, b) => b.score - a.score || compareId(a.id, b.id))
  return candidates
}

export function assemblePrompt({
  rolePrompt,
  role = '',
  stage = 'implement',
  selectedSkills = [],
  blocks = [],
  intents = [],
  budgetChars = PROMPT_BUDGET_CHARS,
} = {}) {
  const roleKey = clean(role).toLowerCase()
  const stageKey = clean(stage).toLowerCase() || 'implement'
  if (!Number.isInteger(budgetChars) || budgetChars < 1) throw invalid('budgetChars muss eine ganze Zahl >= 1 sein')
  const parts = splitBasePrompt(rolePrompt)
  const skillText = renderSkills(selectedSkills)
  const selectedIds = new Set(selectedSkills.map((skill) => clean(skill.id).toLowerCase()))
  const matchedIntents = matchIntents(intents, { role: roleKey, stage: stageKey, selectedIds })
  const candidates = selectBlocks(blocks, { role: roleKey, matchedIntents })
  const identity = parts.find((part) => part.key === 'identity')
  if (!identity) throw invalid('rolePrompt enthaelt keine Identitaet')
  const directives = parts.filter((part) => part.key.startsWith('directive-'))
  const hasSkillsPlaceholder = parts.some((part) => part.key === 'skills')
  const included = new Set(['identity'])
  let used = identity.body.length
  if (skillText && used + 2 + skillText.length <= budgetChars) {
    included.add('skills')
    used += 2 + skillText.length
  }
  for (const part of directives) {
    if (used + 2 + part.body.length <= budgetChars) {
      included.add(part.key)
      used += 2 + part.body.length
    }
  }
  const chosenBlocks = []
  const droppedBlocks = []
  for (const candidate of candidates) {
    const blockText = `### ${candidate.title}\n${candidate.body}`
    if (chosenBlocks.length === 0 || used + 2 + blockText.length <= budgetChars) {
      chosenBlocks.push({ ...candidate, text: blockText })
      used += 2 + blockText.length
    } else {
      droppedBlocks.push(candidate.id)
    }
  }
  const baseParts = []
  const pieces = []
  for (const part of parts) {
    if (part.key === 'refs') continue
    if (part.key === 'skills') {
      if (included.has('skills')) {
        pieces.push(skillText)
        baseParts.push('skills')
      }
      continue
    }
    if (!included.has(part.key)) continue
    pieces.push(part.body)
    baseParts.push(part.key)
  }
  if (skillText && included.has('skills') && !hasSkillsPlaceholder) {
    pieces.push(skillText)
    baseParts.push('skills')
  }
  for (const block of chosenBlocks) pieces.push(block.text)
  const text = pieces.filter(Boolean).join('\n\n').trim()
  const plan = {
    role: roleKey,
    stage: stageKey,
    skillIds: selectedSkills.map((skill) => clean(skill.id)),
    baseParts,
    blockIds: chosenBlocks.map((block) => block.id),
    intentIds: matchedIntents.map((intent) => intent.id),
    chars: text.length,
    budgetChars,
    droppedBlocks,
  }
  return { text, plan }
}
