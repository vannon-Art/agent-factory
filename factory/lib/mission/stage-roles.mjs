// Erlaubte Arbeitsrollen je Missionsstufe. Reine Daten, ohne DB-Import,
// damit Tool-Definitionen, Dispatch-Guard und Prompt dieselbe Wahrheit lesen.
export const STAGE_ROLES = Object.freeze({
  'team-meeting': ['thinker', 'evil-twin', 'red-team', 'static-analyst', 'crosscheck', 'team-lead', 'department-manager'],
  plan: ['thinker', 'atomizer'],
  'plan-review': ['evil-twin', 'red-team', 'static-analyst'],
  implement: ['code-researcher', 'code-searcher', 'editor', 'crosscheck', 'test-agent'],
  'adversarial-review': ['red-team', 'static-analyst', 'crosscheck'],
  harden: ['editor', 'test-agent', 'static-analyst'],
  'final-gate': ['crosscheck', 'static-analyst'],
  push: [],
})

// Prompt-Zeile fuer Manager: nennt die in dieser Stufe zulaessigen
// Arbeitsrollen. Manager bleiben als Zwischenebene erlaubt; der Dispatch-Guard
// setzt dieselbe Grenze durch.
export function stageRoleDirective(stage) {
  const id = String(stage || '').trim()
  const allowed = STAGE_ROLES[id]
  if (!Array.isArray(allowed) || !allowed.length) return ''
  return `MISSION-STUFE ${id}: Erlaubte Arbeitsrollen in dieser Stufe: ${allowed.join(', ')}. Manager sind als Zwischenebene erlaubt; dispatch_job und dispatch_jobs an andere Rollen werden abgelehnt.`
}

// Fuer Tool-Schema: Manager als Zwischenebene plus Arbeitsrollen der Stufe.
export function stageAllowedChildren(children = [], managerRoles = [], stage = '') {
  const stageRoles = STAGE_ROLES[String(stage || '').trim()]
  if (!Array.isArray(stageRoles) || !stageRoles.length) return children
  const managers = new Set(managerRoles)
  return children.filter((child) => managers.has(child) || stageRoles.includes(child))
}

export function stageJobSchema(schema, children) {
  if (!children.length) return schema
  return { ...schema, properties: { ...schema.properties, role: {
    ...schema.properties.role, enum: children,
    description: `Direkt untergeordnete Rolle; erlaubt: ${children.join(', ')}`,
  } } }
}
