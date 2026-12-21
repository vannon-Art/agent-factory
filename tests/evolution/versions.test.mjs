// Pflichtfaelle fuer Versionsbereinigung und robuste JSON-Extraktion der
// Evolution-Routine: v2-v5-Staende fliegen raus, neue Fassungen ersetzen alte,
// und Phase-2-JSON mit Prosa oder mehreren Codebloecken wird zuverlaessig gelesen.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, includes, throws } from '../helpers/harness.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { PHASE2_SYSTEM, runRoutine, parsePhase1, parsePhase2 } from '../../factory/evolution/routine.mjs'
import {
  dedupeEvolutionBlocks, promptVersionKey, skillVersionKey,
} from '../../factory/evolution/duplicates.mjs'
import { scriptedLlm } from '../runtime/fake.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const rolesDir = path.join(ROOT, 'factory/roles')
const libraryDir = path.join(ROOT, 'factory/skill')
const ROUTE = { provider: { id: 'evoprov', baseUrl: 'http://127.0.0.1:1/v1' }, model: 'test-model', apiKey: 'test-key' }

export const required = [
  'evolution.versions.keys_strip_version_suffix',
  'evolution.versions.dedupe_collapses_version_series',
  'evolution.versions.routine_supersedes_old_version',
  'evolution.versions.phase2_json_with_prose_and_fences',
  'evolution.versions.phase1_json_with_leading_braces',
  'evolution.versions.schema_echo_before_answer_skipped',
  'evolution.versions.phase2_invalid_role_skipped_and_schema',
]

const promptDraft = (title, body, weight = 2) => ({
  role: 'editor', part: 'guidance', title, body, weight, rationale: 'Version pflegen',
})
const skillDraft = (title, body, weight = 2, skillId = 'learned-handoff') => ({
  skillId, title, body, roles: ['editor'], stages: ['implement'], weight, rationale: 'Version pflegen',
})
const phase1Reply = () => ({
  content: JSON.stringify({ summary: 'Lauf mit Versionen.', patterns: [], anomalies: [], priorities: [], task: 'Fassung aktualisieren.' }),
})
const phase2Reply = (content) => ({ content: typeof content === 'string' ? content : JSON.stringify(content) })

test('evolution.versions.keys_strip_version_suffix', () => {
  eq(promptVersionKey({ role: 'editor', part: 'guidance', title: 'Belegregel v2' }),
    promptVersionKey({ role: ' Editor ', part: 'GUIDANCE', title: 'Belegregel (v3)' }))
  eq(promptVersionKey({ role: 'editor', part: 'guidance', title: 'Belegregel Version 4' }),
    promptVersionKey({ role: 'editor', part: 'guidance', title: 'Belegregel - v5' }))
  ok(promptVersionKey({ role: 'editor', part: 'guidance', title: 'Belegregel v2.1' })
    === promptVersionKey({ role: 'editor', part: 'guidance', title: 'Belegregel' }))
  eq(promptVersionKey({ role: 'editor', part: 'guidance', title: 'Plan v2 final' }),
    promptVersionKey({ role: 'editor', part: 'guidance', title: 'Plan v2' }))
  eq(promptVersionKey({ role: 'editor', part: 'guidance', title: 'directive-1' }),
    promptVersionKey({ role: 'editor', part: 'guidance', title: 'directive-3' }))
  eq(promptVersionKey({ role: 'editor', part: 'guidance', title: 'Belegregel learned' }),
    promptVersionKey({ role: 'editor', part: 'guidance', title: 'Belegregel hardened' }))
  eq(skillVersionKey({ skillId: 'learned-k', title: 'Handoff v2' }),
    skillVersionKey({ skillId: 'learned-k', title: 'Handoff (v5)' }))
  ok(skillVersionKey({ skillId: 'learned-k', title: 'Handoff v2' })
    !== skillVersionKey({ skillId: 'learned-other', title: 'Handoff v2' }))
  ok(promptVersionKey({ role: 'editor', part: 'guidance', title: 'Dev2' })
    !== promptVersionKey({ role: 'editor', part: 'guidance', title: 'De' }))
})

test('evolution.versions.dedupe_collapses_version_series', () => {
  const store = createStore({ file: ':memory:', now: () => 5000 })
  try {
    store.createPromptBlock({ id: 'pb-v2', role: 'editor', part: 'guidance', title: 'Belegregel v2', body: 'Alt zwei.', weight: 2, now: 100 })
    store.createPromptBlock({ id: 'pb-v3', role: 'editor', part: 'guidance', title: 'Belegregel v3', body: 'Neu drei.', weight: 4, now: 200 })
    store.createPromptBlock({ id: 'pb-v4', role: 'editor', part: 'guidance', title: 'Belegregel (v4)', body: 'Alt vier.', weight: 3, now: 300 })
    store.createPromptBlock({ id: 'pb-other', role: 'editor', part: 'guidance', title: 'Andere Regel', body: 'Bleibt.', weight: 1, now: 400 })
    store.createPromptBlock({ id: 'pb-tie-old', role: 'editor', part: 'rules', title: 'Regel v1', body: 'Alt.', weight: 3, now: 100 })
    store.createPromptBlock({ id: 'pb-tie-new', role: 'editor', part: 'rules', title: 'Regel v2', body: 'Neu.', weight: 3, now: 200 })
    store.createSkillBlock({ id: 'sb-v2', skillId: 'learned-k', title: 'Handoff v2', body: 'Alt zwei.', roles: ['editor'], stages: ['implement'], weight: 2, now: 100 })
    store.createSkillBlock({ id: 'sb-v5', skillId: 'learned-k', title: 'Handoff v5', body: 'Neu fuenf.', roles: ['editor'], stages: ['implement'], weight: 5, now: 200 })
    store.createSkillBlock({ id: 'sb-extra', skillId: 'learned-k', title: 'Zusatzregel', body: 'Anderer Zweck.', roles: ['editor'], stages: ['implement'], weight: 1, now: 300 })
    const removed = dedupeEvolutionBlocks({ store })
    eq(removed.removedPromptIds.sort(), ['pb-tie-old', 'pb-v2', 'pb-v4'].sort())
    eq(removed.removedSkillIds, ['sb-v2'])
    eq(removed.removedCount, 4)
    eq(store.listPromptBlocks().map((block) => block.id).sort(), ['pb-other', 'pb-tie-new', 'pb-v3'])
    eq(store.listSkillBlocks().map((block) => block.id).sort(), ['sb-extra', 'sb-v5'])
    eq(dedupeEvolutionBlocks({ store }).removedCount, 0)
  } finally { store.close() }
})

test('evolution.versions.routine_supersedes_old_version', async () => {
  const store = createStore({ file: ':memory:', now: () => 7000 })
  const eventLog = createEventLog({ now: () => 7000 })
  const skillEngine = createSkillEngine({ libraryDir, rolesDir })
  try {
    store.createPromptBlock({ id: 'pb-old', role: 'editor', part: 'guidance', title: 'Belegregel v2', body: 'Alte Fassung.', weight: 2, now: 100 })
    store.createSkillBlock({ id: 'sb-old', skillId: 'learned-handoff', title: 'Handoff v2', body: 'Alte Fassung.', roles: ['editor'], stages: ['implement'], weight: 2, now: 100 })
    const llm = scriptedLlm([
      phase1Reply(),
      phase2Reply({
        promptBlocks: [promptDraft('Belegregel v3', 'Neue Fassung mit {Pfad:Zeile}.', 5)],
        skillBlocks: [skillDraft('Handoff v3', 'Neue Handoff-Fassung.', 5)],
        intents: [],
      }),
      phase1Reply(),
      phase2Reply({
        promptBlocks: [promptDraft('Belegregel v3', 'Neue Fassung mit {Pfad:Zeile}.', 5)],
        skillBlocks: [skillDraft('Handoff v3', 'Neue Handoff-Fassung.', 5)],
        intents: [],
      }),
    ])
    const job = store.createJob({ role: 'editor', goal: 'Version ersetzen.', now: 100 })
    const run = store.createRoutineRun({ triggerJobId: job.id, now: 110 })
    const first = await runRoutine({
      store, eventLog, llm, evolution: { skillEngine, learnedSkills: () => [] }, run, route: ROUTE, now: () => 200,
    })
    eq(first.status, 'complete')
    const prompts = store.listPromptBlocks()
    eq(prompts.length, 1)
    eq(prompts[0].title, 'Belegregel v3')
    eq(prompts[0].body, 'Neue Fassung mit {Pfad:Zeile}.')
    eq(prompts[0].weight, 5)
    ok(prompts[0].id !== 'pb-old', 'neue Fassung ersetzt den alten Block')
    const skills = store.listSkillBlocks()
    eq(skills.length, 1)
    eq(skills[0].title, 'Handoff v3')
    eq(skills[0].body, 'Neue Handoff-Fassung.')
    ok(skills[0].id !== 'sb-old')
    eq(first.phase2.promptBlocks[0].id, prompts[0].id)
    eq(first.phase2.skillBlocks[0].id, skills[0].id)
    eq(eventLog.list().filter((event) => event.type === 'evolution.block.generated').length, 2)
    includes(first.phase1.summary, 'Lauf mit Versionen.')

    const secondJob = store.createJob({ role: 'editor', goal: 'Gleiche Fassung erneut.', now: 300 })
    const secondRun = store.createRoutineRun({ triggerJobId: secondJob.id, now: 310 })
    const second = await runRoutine({
      store, eventLog, llm, evolution: { skillEngine, learnedSkills: () => [] }, run: secondRun, route: ROUTE, now: () => 400,
    })
    eq(second.status, 'complete')
    eq(store.listPromptBlocks().length, 1)
    eq(store.listSkillBlocks().length, 1)
    eq(second.phase2.promptBlocks[0].id, prompts[0].id)
    eq(second.phase2.skillBlocks[0].id, skills[0].id)
    eq(eventLog.list().filter((event) => event.type === 'evolution.block.generated').length, 2)
  } finally { store.close() }
})

test('evolution.versions.phase2_json_with_prose_and_fences', () => {
  const payload = {
    promptBlocks: [promptDraft('Belegregel v4', 'Nutze {pfad:zeile} als Beleg.')],
    skillBlocks: [skillDraft('Handoff v4', 'Uebergib {offene} Punkte.')],
    intents: [],
  }
  const noisy = [
    'Analyse {kein JSON} vorab.',
    '```json',
    '{"note":"kein Auftrag"}',
    '```',
    'Hier der Entwurf:',
    '```json',
    JSON.stringify(payload),
    '```',
    'Ende {auch kein JSON}.',
  ].join('\n')
  const parsed = parsePhase2(noisy, { skillEngine: createSkillEngine({ libraryDir, rolesDir }) })
  eq(parsed.promptBlocks.length, 1)
  eq(parsed.promptBlocks[0].title, 'Belegregel v4')
  eq(parsed.promptBlocks[0].body, 'Nutze {pfad:zeile} als Beleg.')
  eq(parsed.skillBlocks[0].title, 'Handoff v4')
  eq(parsePhase2(JSON.stringify(payload)).skillBlocks.length, 1)
  const parses = parsePhase2(`Hinweis: {"kaputt": ]\n${JSON.stringify(payload)}`)
  eq(parses.promptBlocks[0].title, 'Belegregel v4')
})

test('evolution.versions.phase1_json_with_leading_braces', () => {
  const expected = { summary: 'Kurz.', patterns: [], anomalies: [], priorities: [], task: 'Fassung aktualisieren.' }
  const text = `Denknotiz {ohne Ende\nund {kaputt} davor.\n${JSON.stringify(expected)}\nDanach noch {Text}.`
  const parsed = parsePhase1(text)
  eq(parsed.summary, 'Kurz.')
  eq(parsed.task, 'Fassung aktualisieren.')
  const error = throws(() => parsePhase2('Kein JSON hier, nur {Text} ohne Objekt.'), /gueltiges JSON/)
  eq(error.code, 'routine_invalid_phase2')
})

test('evolution.versions.phase2_invalid_role_skipped_and_schema', () => {
  const engine = createSkillEngine({ libraryDir, rolesDir })
  ok(!PHASE2_SYSTEM.includes('editor|*|...'), 'Schema-Beispiel nennt keine ungueltige Rollenliste')
  ok(PHASE2_SYSTEM.includes('"role":"editor"'), 'Schema-Beispiel zeigt eine gueltige Rolle')
  const payload = {
    promptBlocks: [
      { role: 'editor|*|...', part: 'guidance', title: 'Repariert', body: 'B', weight: 1 },
      { role: 'Editor!', part: 'guidance', title: 'Unrettbar', body: 'B', weight: 1 },
      { ...promptDraft('Bleibt', 'Gueltiger Block.'), role: 'crosscheck' },
    ],
    skillBlocks: [],
    intents: [],
  }
  const parsed = parsePhase2(JSON.stringify(payload), { skillEngine: engine })
  eq(parsed.promptBlocks.map((block) => block.title), ['Repariert', 'Bleibt'])
  eq(parsed.promptBlocks.map((block) => block.role), ['editor', 'crosscheck'])
  eq(parsed.rejected.length, 1)
  eq(parsed.rejected[0].title, 'Unrettbar')
})

test('evolution.versions.schema_echo_before_answer_skipped', () => {
  const engine = createSkillEngine({ libraryDir, rolesDir })
  const payload = {
    promptBlocks: [promptDraft('Belegregel v4', 'Beleg als {pfad:zeile}.')],
    skillBlocks: [skillDraft('Handoff v4', 'Offene Punkte nennen.')],
    intents: [],
  }
  const phase1Answer = { summary: 'Kurz.', patterns: [], anomalies: [], priorities: [], task: 'Fassung aktualisieren.' }
  const first = parsePhase1(`Format: {"summary":"Kurz"}\n{"task":""}\n${JSON.stringify(phase1Answer)}`)
  eq(first.task, 'Fassung aktualisieren.')
  const second = parsePhase2(`Beispiel: {"intents":[]}\nFormat: {"promptBlocks":[]}\n${JSON.stringify(payload)}`, { skillEngine: engine })
  eq(second.promptBlocks[0].title, 'Belegregel v4')
  const third = parsePhase2(`Hinweis: {"promptBlocks":[],"skillBlocks":[]}\n${JSON.stringify(payload)}`, { skillEngine: engine })
  eq(third.skillBlocks[0].title, 'Handoff v4')
  const onlyEmpty = parsePhase2('{"promptBlocks":[],"skillBlocks":[]}', { skillEngine: engine })
  eq(onlyEmpty.promptBlocks, [])
  eq(onlyEmpty.skillBlocks, [], 'leere Listen sind erlaubt, nichts wird erfunden')
  eq(onlyEmpty.intents, [])
  const noLists = throws(() => parsePhase2('{"promptBlocks":[]}', { skillEngine: engine }), /gueltiges JSON/)
  eq(noLists.code, 'routine_invalid_phase2')
})
