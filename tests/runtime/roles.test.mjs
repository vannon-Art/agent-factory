// Pflichtfaelle fuer Rollen-Prompts und Nachrichtenaufbau: Der Turn ersetzt
// bekannte Platzhalter, laesst keinen rohen Platzhalter stehen, und die
// Stufen-Rollen der Mission sprechen denselben JSON-Vertrag wie die Runtime.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import { listRoles, loadRolePrompt, buildMessages, CONTRACT_RULES } from '../../factory/runtime/turn.mjs'

export const required = [
  'runtime.turn.contract_rules_truth',
  'runtime.turn.stage_roles_json_contract',
  'runtime.turn.no_raw_placeholders_any_role',
  'runtime.turn.build_messages_skills_once',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const rolesDir = path.join(ROOT, 'factory/roles')
const STAGE_ROLES = ['orchestrator', 'crosscheck', 'editor', 'evil-twin', 'test-agent', 'gate', 'publish']
const LEGACY_TOOLS = /\b(replace_in_file|run_test|dispatch_jobs?|shell|search_code|list_dir)\b/i

test('runtime.turn.contract_rules_truth', () => {
  ok(typeof CONTRACT_RULES === 'string' && CONTRACT_RULES.length > 0)
  for (const tool of ['list_files', 'read_file', 'write_file']) includes(CONTRACT_RULES, tool)
  for (const field of ['scope', 'acceptance', 'verdict', 'findings', 'evidence', 'board']) {
    includes(CONTRACT_RULES, field)
  }
  includes(CONTRACT_RULES, 'JSON')
  includes(CONTRACT_RULES, 'Warnung')
})

test('runtime.turn.stage_roles_json_contract', () => {
  for (const role of STAGE_ROLES) {
    const prompt = loadRolePrompt(role, rolesDir)
    ok(prompt.startsWith('SKILLS:'), `${role}: SKILLS-Zeile fehlt`)
    includes(prompt, 'JSON')
    notOk(LEGACY_TOOLS.test(prompt), `${role}: nennt Legacy-Werkzeug`)
    notOk(prompt.includes('EXIT=n'), `${role}: verlangt Klartext-Urteil`)
    notOk(/factory\/(?:lib|web|ui|shared|test)\//.test(prompt), `${role}: verweist auf Legacy-Pfad`)
    const messages = buildMessages({ rolePrompt: prompt, goal: 'Pruefe den Auftrag.', selected: [] })
    const system = messages[0].content
    notOk(system.includes('{{') || system.includes('}}'), `${role}: roher Platzhalter im Systemprompt`)
    includes(system, 'Pruefe den Auftrag.')
  }
})

test('runtime.turn.no_raw_placeholders_any_role', () => {
  const roles = listRoles(rolesDir)
  ok(roles.length >= 30, `zu wenige Rollen: ${roles.length}`)
  for (const role of roles) {
    const messages = buildMessages({ rolePrompt: loadRolePrompt(role, rolesDir), goal: 'Ziel der Pruefung.', selected: [] })
    const system = messages[0].content
    notOk(system.includes('{{'), `${role}: rohes {{ im Systemprompt`)
    notOk(system.includes('}}'), `${role}: rohes }} im Systemprompt`)
  }
  const raw = buildMessages({
    rolePrompt: 'Rolle {{frage}} mit {{auftrag}} und {{"Skillinhalt"}} Ende',
    goal: 'Los.',
    selected: [],
  })
  notOk(raw[0].content.includes('{{'))
  ok(raw[0].content.includes('Los.'))
  ok(raw[0].content.includes('(keine Skills ausgewaehlt)'))
})

test('runtime.turn.build_messages_skills_once', () => {
  const selected = [{ id: 'demo-skill', name: 'Demo', guidance: 'Anleitung' }]
  const withSlot = buildMessages({
    rolePrompt: 'Rolle\n{{"Skillinhalt"}}\nAuftrag: {{auftrag}}',
    goal: 'Bau es.',
    selected,
  })
  eq(withSlot.length, 2)
  includes(withSlot[0].content, '### Skill demo-skill (Demo)')
  includes(withSlot[0].content, 'Anleitung')
  includes(withSlot[0].content, 'Auftrag: Bau es.')
  const withoutSlot = buildMessages({ rolePrompt: 'Rolle ohne Platzhalter', goal: 'Bau es.', selected })
  eq(withoutSlot.length, 3)
  includes(withoutSlot[2].content, 'Ausgewaehlte Skills')
})
