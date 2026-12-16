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

// In der Planstufe ist nur der department-manager als Zwischenebene erlaubt:
// eine team-lead-Kette wuerde Implementierungsauftraege in die read-only-Stufe
// tragen, die dort nur als blockierte Atomizer enden.
export const STAGE_MANAGER_ROLES = Object.freeze({
  plan: ['department-manager'],
  'plan-review': ['department-manager'],
})

// Prompt-Zeile fuer Manager: nennt die in dieser Stufe zulaessigen Rollen.
export function stageRoleDirective(stage) {
  const id = String(stage || '').trim()
  const allowed = STAGE_ROLES[id]
  if (!Array.isArray(allowed) || !allowed.length) return ''
  const managers = STAGE_MANAGER_ROLES[id] || null
  const planNote = id === 'plan'
    ? ' Stufe plan ist reine Planung: genau ein Plan-Auftrag an department-manager, dieser darf hoechstens einen Thinker beauftragen, keine team-lead-Kette, keine Implementierungs- oder Schreibauftraege; Plan nur als JSON im Ergebnis, keine Datei anlegen. Jeder Schritt in plan.steps[] braucht exakt die Felder id, title, purpose, depends_on (Array), expected_result (String, pruefbar) und acceptance (String); andere Feldnamen wie action oder abort_if sind ungueltig und lassen den Contract mit Exit 95 scheitern. Der department-manager liefert plan.steps[] in seinem eigenen Contract, auch wenn er einen Thinker delegiert.'
    : id === 'plan-review'
      ? ' Stufe plan-review ist reine Falsifikation: genau ein Auftrag an department-manager, dieser darf hoechstens drei Pruefer (evil-twin, red-team oder static-analyst) beauftragen, keine team-lead-Kette, keine Schreibauftraege; danach liefert der department-manager das Stufen-Ergebnis.'
      : ''
  const managerNote = managers ? ` Zulaessige Manager-Zwischenebene: ${managers.join(', ')}.` : ' Manager sind als Zwischenebene erlaubt.'
  return `MISSION-STUFE ${id}: Erlaubte Arbeitsrollen in dieser Stufe: ${allowed.join(', ')}.${managerNote} Fuer den Orchestrator ist der erste Schritt dispatch_job oder dispatch_jobs an die zulaessige Manager-Zwischenebene; er ist keine Arbeits- oder Pruefrolle und ein Contract ohne Kind-Job ist ungueltig (Exit 95). Dispatch an Arbeitsrollen ausserhalb dieser Liste wird abgelehnt.${planNote}`
}

// Fuer Tool-Schema: erlaubte Manager plus Arbeitsrollen der Stufe.
export function stageAllowedChildren(children = [], managerRoles = [], stage = '', parentRole = '') {
  const id = String(stage || '').trim()
  const stageRoles = STAGE_ROLES[id]
  if (!Array.isArray(stageRoles) || !stageRoles.length) return children
  // In plan-review prueft der department-manager; eine Pruefrolle, die zugleich
  // Manager ist (evil-twin), liefert ihren Contract direkt und delegiert nicht.
  if (id === 'plan-review' && parentRole && !['department-manager', 'orchestrator'].includes(parentRole)) return []
  const managerSet = new Set(STAGE_MANAGER_ROLES[id] || managerRoles)
  return children.filter((child) => managerSet.has(child) || stageRoles.includes(child))
}

export function stageJobSchema(schema, children) {
  if (!children.length) return schema
  return { ...schema, properties: { ...schema.properties, role: {
    ...schema.properties.role, enum: children,
    description: `Direkt untergeordnete Rolle; erlaubt: ${children.join(', ')}`,
  } } }
}
