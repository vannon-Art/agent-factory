// Pflichtfaelle fuer den Prompt-Assembler: Basistext in Teile zerlegen,
// Skills und Prompt-Bloecke nach strukturierter Notwendigkeit verbinden,
// Budget einhalten, kein Regex-/Wort-Intent auf dem Auftragstext.
import { test, eq, ok, notOk, includes, throws } from '../helpers/harness.mjs'
import { splitBasePrompt, assemblePrompt } from '../../factory/evolution/prompts.mjs'

export const required = [
  'evolution.prompts.split_base_parts',
  'evolution.prompts.assemble_identity_skills_order',
  'evolution.prompts.intent_structured_match',
  'evolution.prompts.goal_text_does_not_change_plan',
  'evolution.prompts.budget_drops_low_blocks',
  'evolution.prompts.role_wildcard_and_inactive_filter',
  'evolution.prompts.no_placeholder_left',
  'evolution.prompts.invalid_inputs',
  'evolution.prompts.schema_never_dropped',
  'evolution.prompts.skills_cut_and_dropped_parts',
  'evolution.prompts.plan_shape',
]

const ROLE_PROMPT = [
  'SKILLS: skill/output-contract.md',
  '',
  '{{"Skillinhalt"}}',
  '',
  'Du bist der Editor der Factory und aenderst nur die verlangten Dateien.',
  '',
  'Auftrag:',
  '{{auftrag}}',
  '',
  'Vorgehen:',
  '1. Lies die Dateien vollstaendig.',
  '2. Schreibe nur die genannten Dateien.',
].join('\n')

const SCHEMA_PROMPT = [
  'SKILLS: skill/output-contract.md',
  '',
  '{{"Skillinhalt"}}',
  '',
  'Du bist der Orchestrator der Factory und planst nur.',
  '',
  'Auftrag:',
  '{{auftrag}}',
  '',
  'Vorgehen:',
  '1. Ordne den Auftrag ein und pruefe die Lage.',
  '',
  'Ausgabe: genau ein JSON-Objekt (Ergebnisvertrag):',
  '- role, status, summary',
  '- plan: { steps: [...] }',
].join('\n')

const skill = (id, name, guidance) => ({ id, name, guidance, description: '' })
const block = (over = {}) => ({
  id: 'b-1', role: 'editor', part: 'guidance', title: 'Block Eins', body: 'Zusatz eins.', weight: 1, status: 'active', ...over,
})
const intent = (over = {}) => ({
  id: 'i-1', title: 'Fokus', role: '', stage: '', skillId: '', part: 'guidance', weight: 1, status: 'active', ...over,
})

test('evolution.prompts.split_base_parts', () => {
  const parts = splitBasePrompt(ROLE_PROMPT.replace(/\n/g, '\r\n'))
  eq(parts.map((part) => part.key), ['refs', 'skills', 'identity', 'directive-1', 'directive-2'])
  includes(parts[0].body, 'SKILLS:')
  eq(parts[1].body, '{{"Skillinhalt"}}')
  includes(parts[2].body, 'Du bist der Editor')
  includes(parts[3].body, '{{auftrag}}')
  includes(parts[4].body, 'Vorgehen:')
  eq(splitBasePrompt('  \n\n  ').length, 0)
})

test('evolution.prompts.assemble_identity_skills_order', () => {
  const { text, plan } = assemblePrompt({
    rolePrompt: ROLE_PROMPT,
    role: 'editor',
    stage: 'implement',
    selectedSkills: [skill('alpha', 'Alpha', 'Mach A.')],
    blocks: [block({ id: 'b-1', title: 'Block Eins', body: 'Zusatz eins.', weight: 2 })],
    intents: [intent({ id: 'i-1', role: 'editor', stage: 'implement', weight: 2 })],
  })
  includes(text, 'Du bist der Editor')
  includes(text, '### Skill alpha (Alpha)')
  includes(text, 'Mach A.')
  includes(text, '### Block Eins')
  includes(text, 'Zusatz eins.')
  includes(text, '{{auftrag}}')
  notOk(text.includes('SKILLS: skill/output-contract.md'), 'refs-Zeile gehoert nicht in den Prompt')
  ok(text.indexOf('Du bist der Editor') < text.indexOf('### Block Eins'), 'Basistext vor generierten Bloecken')
  includes(plan.baseParts, 'identity')
  includes(plan.baseParts, 'directive-1')
  notOk(plan.baseParts.includes('refs'))
  eq(plan.blockIds, ['b-1'])
  eq(plan.intentIds, ['i-1'])
})

test('evolution.prompts.intent_structured_match', () => {
  const intents = [
    intent({ id: 'i-role', role: 'editor', weight: 1 }),
    intent({ id: 'i-stage', stage: 'implement', weight: 1 }),
    intent({ id: 'i-skill', skillId: 'alpha', weight: 1 }),
    intent({ id: 'i-other-role', role: 'runner', weight: 5 }),
    intent({ id: 'i-other-stage', stage: 'review', weight: 5 }),
    intent({ id: 'i-other-skill', skillId: 'beta', weight: 5 }),
    intent({ id: 'i-retired', role: 'editor', weight: 9, status: 'retired' }),
  ]
  const { plan } = assemblePrompt({
    rolePrompt: ROLE_PROMPT, role: 'editor', stage: 'implement',
    selectedSkills: [skill('alpha', 'Alpha', 'A')], blocks: [], intents,
  })
  eq(plan.intentIds, ['i-skill', 'i-role', 'i-stage'])
})

test('evolution.prompts.goal_text_does_not_change_plan', () => {
  const base = {
    rolePrompt: ROLE_PROMPT, role: 'editor', stage: 'implement',
    selectedSkills: [skill('alpha', 'Alpha', 'A')],
    blocks: [block({ id: 'b-1', weight: 2 })],
    intents: [intent({ id: 'i-1', role: 'editor', weight: 2 })],
  }
  const one = assemblePrompt({ ...base, goal: 'Bitte einen Diff und Patch schreiben', text: 'diff patch' })
  const two = assemblePrompt({ ...base, goal: 'Voellig anderer Auftrag ohne Stichwort', text: 'etwas anderes' })
  eq(one.plan, two.plan)
  eq(one.text, two.text)
})

test('evolution.prompts.budget_drops_low_blocks', () => {
  const longBody = 'L'.repeat(500)
  const { text, plan } = assemblePrompt({
    rolePrompt: ROLE_PROMPT, role: 'editor', stage: 'implement',
    selectedSkills: [skill('alpha', 'Alpha', 'Kurz.')],
    blocks: [
      block({ id: 'b-high', title: 'Wichtig', body: 'Kurz und wichtig.', weight: 5 }),
      block({ id: 'b-low', title: 'Nebensache', body: longBody, weight: 1 }),
    ],
    intents: [],
    budgetChars: 320,
  })
  includes(plan.blockIds, 'b-high')
  notOk(plan.blockIds.includes('b-low'))
  includes(plan.droppedBlocks, 'b-low')
  includes(text, '### Wichtig')
  notOk(text.includes('Nebensache'))
  ok(plan.chars <= 320, `Budget ueberschritten: ${plan.chars}`)
  eq(plan.chars, text.length)
  const tiny = assemblePrompt({
    rolePrompt: ROLE_PROMPT, role: 'editor', stage: 'implement',
    selectedSkills: [], blocks: [block({ id: 'b-first', title: 'Erster', body: 'x'.repeat(400) })],
    intents: [], budgetChars: 10,
  })
  includes(tiny.text, 'Du bist der Editor')
  includes(tiny.plan.blockIds, 'b-first')
})

test('evolution.prompts.role_wildcard_and_inactive_filter', () => {
  const blocks = [
    block({ id: 'b-wild', role: '*', weight: 1 }),
    block({ id: 'b-editor', role: 'editor', weight: 1 }),
    block({ id: 'b-runner', role: 'runner', weight: 9 }),
    block({ id: 'b-retired', role: 'editor', weight: 9, status: 'retired' }),
  ]
  const { plan } = assemblePrompt({ rolePrompt: ROLE_PROMPT, role: 'editor', stage: 'implement', blocks, intents: [] })
  eq(plan.blockIds, ['b-editor', 'b-wild'])
  notOk(plan.blockIds.includes('b-runner'))
  notOk(plan.blockIds.includes('b-retired'))
})

test('evolution.prompts.no_placeholder_left', () => {
  const withSkills = assemblePrompt({
    rolePrompt: ROLE_PROMPT, role: 'editor', selectedSkills: [skill('alpha', 'Alpha', 'A')],
  })
  notOk(withSkills.text.includes('{{"Skillinhalt"}}'))
  const without = assemblePrompt({ rolePrompt: ROLE_PROMPT, role: 'editor', selectedSkills: [] })
  notOk(without.text.includes('{{"Skillinhalt"}}'))
  includes(without.text, 'Du bist der Editor')
})

test('evolution.prompts.invalid_inputs', () => {
  throws(() => splitBasePrompt(''), /leer|prompt/i)
  throws(() => splitBasePrompt(null), /prompt/i)
  throws(() => assemblePrompt({ rolePrompt: ROLE_PROMPT, blocks: 'x' }), /prompt/i)
  throws(() => assemblePrompt({ rolePrompt: ROLE_PROMPT, intents: {} }), /prompt/i)
  throws(() => assemblePrompt({ rolePrompt: ROLE_PROMPT, selectedSkills: 'x' }), /prompt/i)
  throws(() => assemblePrompt({ rolePrompt: ROLE_PROMPT, budgetChars: 0 }), /prompt/i)
  throws(() => assemblePrompt({ rolePrompt: ROLE_PROMPT, blocks: [null] }), /prompt/i)
})

test('evolution.prompts.schema_never_dropped', () => {
  const parts = splitBasePrompt(SCHEMA_PROMPT)
  eq(parts.filter((part) => part.key.startsWith('directive-')).length, 3)
  const { text, plan } = assemblePrompt({
    rolePrompt: SCHEMA_PROMPT, role: 'orchestrator', stage: 'plan',
    selectedSkills: [skill('alpha', 'Alpha', 'Ausfuehrliche Anleitung '.repeat(30))],
    blocks: [block({ id: 'b-1', title: 'Block', body: 'Zusatz.', weight: 1 })],
    intents: [],
    budgetChars: 220,
  })
  includes(text, 'Ausgabe: genau ein JSON-Objekt (Ergebnisvertrag):')
  includes(plan.baseParts, 'directive-3')
  notOk(plan.droppedParts.includes('directive-3'), 'das Ausgabe-Schema darf nie gedroppt werden')
  includes(plan.droppedParts, 'directive-2')
  ok(plan.droppedParts.length > 0, 'gekuerzte Laeufe muessen gedroppte Teile melden')
})

test('evolution.prompts.skills_cut_and_dropped_parts', () => {
  const guidance = 'GUIDANCE-INHALT-'.repeat(20)
  const full = assemblePrompt({
    rolePrompt: SCHEMA_PROMPT, role: 'orchestrator', stage: 'plan',
    selectedSkills: [skill('alpha', 'Alpha', guidance)], blocks: [], intents: [],
  })
  eq(full.plan.budgetChars, null)
  eq(full.plan.droppedParts, [])
  eq(full.plan.truncatedParts, [])
  includes(full.text, 'GUIDANCE-INHALT-')
  eq(full.plan.chars, full.text.length)

  const cut = assemblePrompt({
    rolePrompt: SCHEMA_PROMPT, role: 'orchestrator', stage: 'plan',
    selectedSkills: [skill('alpha', 'Alpha', guidance)], blocks: [], intents: [],
    budgetChars: full.plan.chars - 40,
  })
  includes(cut.plan.truncatedParts, 'skills')
  includes(cut.plan.baseParts, 'skills')
  ok(cut.plan.chars <= full.plan.chars - 40, `gekuerzter Prompt muss ins Budget passen: ${cut.plan.chars}`)
  includes(cut.plan.baseParts, 'directive-3')

  const tiny = assemblePrompt({
    rolePrompt: SCHEMA_PROMPT, role: 'orchestrator', stage: 'plan',
    selectedSkills: [skill('alpha', 'Alpha', guidance)], blocks: [], intents: [],
    budgetChars: 1,
  })
  includes(tiny.plan.droppedParts, 'skills')
  notOk(tiny.text.includes('### Skill alpha'))
  includes(tiny.text, 'Ausgabe: genau ein JSON-Objekt (Ergebnisvertrag):')
})

test('evolution.prompts.plan_shape', () => {
  const { text, plan } = assemblePrompt({ rolePrompt: ROLE_PROMPT, role: 'editor', stage: 'implement' })
  eq(Object.keys(plan).sort(), [
    'baseParts', 'blockIds', 'budgetChars', 'budgetLower', 'budgetUpper', 'chars',
    'droppedBlocks', 'droppedParts', 'intentIds', 'role', 'skillIds', 'stage', 'truncatedParts',
  ].sort())
  eq(plan.skillIds, [])
  eq(plan.role, 'editor')
  eq(plan.stage, 'implement')
  eq(plan.budgetChars, null)
  eq(plan.budgetLower, null)
  eq(plan.budgetUpper, null)
  eq(plan.chars, text.length)
  eq(plan.blockIds, [])
  eq(plan.intentIds, [])
  eq(plan.droppedBlocks, [])
  eq(plan.droppedParts, [])
  eq(plan.truncatedParts, [])
})
