// Pflichtfaelle fuer Rollen-Prompts und Nachrichtenaufbau: Der Turn ersetzt
// bekannte Platzhalter, laesst keinen rohen Platzhalter stehen, und die
// Stufen-Rollen der Mission sprechen denselben JSON-Vertrag wie die Runtime.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import { listRoles, loadRolePrompt, buildMessages, CONTRACT_RULES } from '../../factory/runtime/turn.mjs'
import { DEFAULT_CHECK_WHITELIST } from '../../factory/runtime/evidence.mjs'

export const required = [
  'runtime.turn.contract_rules_truth',
  'runtime.turn.stage_roles_json_contract',
  'runtime.turn.no_raw_placeholders_any_role',
  'runtime.turn.build_messages_skills_once',
  'runtime.roles.findings_empty_allowed',
  'runtime.roles.write_file_only_editor',
  'runtime.roles.no_invented_tests',
  'runtime.roles.whitelist_matches_evidence_constant',
  'runtime.roles.editor_report_requirements',
  'runtime.roles.json_contract_and_stage_fields',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const rolesDir = path.join(ROOT, 'factory/roles')
const STAGE_ROLES = ['orchestrator', 'crosscheck', 'editor', 'evil-twin', 'test-agent', 'gate', 'publish']
const LEGACY_TOOLS = /\b(replace_in_file|run_test|dispatch_jobs?|shell|search_code|list_dir)\b/i

const promptOf = (role) => loadRolePrompt(role, rolesDir)
const flatOf = (role) => promptOf(role).replace(/\s+/g, ' ')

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

test('runtime.roles.findings_empty_allowed', () => {
  for (const role of ['crosscheck', 'evil-twin']) {
    const flat = flatOf(role)
    includes(flat, 'findings: []')
    includes(flat, 'gueltig')
    includes(flat, 'verdict')
    includes(flat, 'block')
    includes(flat, 'status complete')
    ok(/findings: \[\][\s\S]{0,160}(gueltig|kein Fehler)/i.test(flat), `${role}: leere Findings sind nicht ausdruecklich erlaubt`)
    ok(/verdict block nur mit/i.test(flat), `${role}: block-Regel fehlt`)
  }
})

test('runtime.roles.write_file_only_editor', () => {
  const editor = promptOf('editor')
  includes(editor, 'write_file')
  includes(editor, 'read_file')
  for (const role of STAGE_ROLES.filter((name) => name !== 'editor')) {
    const flat = flatOf(role)
    includes(flat, 'write_file')
    ok(
      /(kein|keine|nutzt|rufst)[^.]*write_file|write_file[^.]*(nie|nicht)/i.test(flat),
      `${role}: write_file ist nicht ausdruecklich untersagt`,
    )
  }
})

test('runtime.roles.no_invented_tests', () => {
  for (const role of ['test-agent', 'gate']) {
    const flat = flatOf(role)
    includes(flat, 'not_run')
    ok(/erfinde keine testlaeufe/i.test(flat), `${role}: Warnung gegen erfundene Tests fehlt`)
    includes(flat, 'list_files')
    includes(flat, 'read_file')
    includes(flat, 'run_check')
    for (const path of DEFAULT_CHECK_WHITELIST) {
      includes(flat, path)
    }
    includes(flat, 'npm-Testskript')
    includes(flat, 'nur nutzbar, wenn die Datei im Workspace liegt')
    includes(flat, 'check_not_whitelisted')
    ok(/pruefliste/i.test(flat), `${role}: Whitelist-Hinweis fehlt`)
  }
  ok(/keine erfundenen Kommandos/i.test(flatOf('editor')), 'editor: Warnung gegen erfundene Kommandos fehlt')
  ok(/keine erfundenen testlaeufe/i.test(flatOf('editor')) || /keine erfundenen Tests/i.test(flatOf('editor')), 'editor: Warnung gegen erfundene Tests fehlt')
})

// Die Whitelist steht als Konstante in der Runtime und als Text im Rollen-Prompt.
// Der Test haelt beide deckungsgleich, damit ein neuer Pfad nicht still nur in
// einer der beiden Quellen landet.
test('runtime.roles.whitelist_matches_evidence_constant', () => {
  for (const role of ['test-agent', 'gate']) {
    const flat = flatOf(role)
    const imPrompt = [...new Set(flat.match(/tests\/[A-Za-z0-9][A-Za-z0-9._-]*\.(?:mjs|js)/g) ?? [])].sort()
    eq(
      imPrompt.join(','),
      [...DEFAULT_CHECK_WHITELIST].sort().join(','),
      `${role}: Whitelist im Prompt weicht von DEFAULT_CHECK_WHITELIST ab`,
    )
    notOk(/\bfuenf Pfade\b/i.test(flat), `${role}: Zahlenwort fuer die Whitelist steht im Prompt`)
  }
})

test('runtime.roles.editor_report_requirements', () => {
  const flat = flatOf('editor')
  includes(flat, 'summary')
  ok(/mindestens drei woerter/i.test(flat), 'editor: Mindestlaenge der summary fehlt')
  ok(/satzzeichen/i.test(flat), 'editor: Satzzeichen-Regel fehlt')
  includes(flat, 'tests')
  includes(flat, 'passed')
  includes(flat, 'evidence')
  includes(flat, 'changeReasons')
  includes(flat, 'Exit 96')
  includes(flat, 'Mission')
  includes(flat, 'board')
  ok(/genau jeden geaenderten dateipfad|genau die geaenderten/i.test(flat), 'changeReasons-Pflicht nicht klar')
  includes(flat, 'write_file')
})

test('runtime.roles.json_contract_and_stage_fields', () => {
  for (const role of STAGE_ROLES) {
    const flat = flatOf(role)
    includes(flat, 'genau ein JSON-Objekt')
    includes(flat, 'Ergebnisvertrag')
    includes(flat, 'keinem CONTRACT:-Block')
    includes(flat, 'evidence')
    includes(flat, 'board')
  }
  const orchestrator = flatOf('orchestrator')
  includes(orchestrator, 'scope')
  includes(orchestrator, 'acceptance')
  includes(orchestrator, 'list_files')
  for (const role of ['crosscheck', 'evil-twin']) {
    includes(flatOf(role), 'findings')
    includes(flatOf(role), 'problem (Pflicht)')
    includes(flatOf(role), 'finding.problem')
  }
  includes(flatOf('publish'), 'keine neuen Fakten')
  includes(flatOf('publish'), 'status complete')
})
