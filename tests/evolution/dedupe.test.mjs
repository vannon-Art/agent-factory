// Pflichtfaelle fuer Duplikate in Prompt-/Skill-Bloecken: Bereinigung der
// Datenbank, Wiederverwendung in neuen Routine-Laeufen und Startbereinigung.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, includes, throws } from '../helpers/harness.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { createRuntime } from '../../factory/runtime/service.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { runRoutine } from '../../factory/evolution/routine.mjs'
import { dedupeEvolutionBlocks, promptBlockKey, skillBlockKey, MAX_ACTIVE_PER_SCOPE } from '../../factory/evolution/duplicates.mjs'
import { TEST_PROVIDER, scriptedLlm, testKeys } from '../runtime/fake.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const rolesDir = path.join(ROOT, 'factory/roles')
const libraryDir = path.join(ROOT, 'factory/skill')
const EVO_PROVIDER = { ...TEST_PROVIDER, id: 'evoprov', name: 'Evo', free: true, models: [{ id: 'test-model' }] }
const ROUTE = { provider: { id: 'evoprov', baseUrl: 'http://127.0.0.1:1/v1' }, model: 'test-model', apiKey: 'test-key' }

export const required = [
  'evolution.dedupe.cleanup_removes_duplicates',
  'evolution.dedupe.routine_prevents_duplicates',
  'evolution.dedupe.runtime_service_cleans_existing',
  'evolution.dedupe.variant_and_overflow_collapse',
  'evolution.dedupe.routine_clamps_long_task',
]

const duplicatePrompt = {
  role: 'editor', part: 'guidance', title: 'Kurze Belege',
  body: 'Nenne jeden Beleg mit Pfad und Zeile.', weight: 2, rationale: 'Wiederholung',
}
const duplicateSkill = {
  skillId: 'learned-evidence-check', title: 'Belegpruefung',
  body: 'Pruefe jeden Beleg gegen die Datei.', roles: ['editor'], stages: ['implement'], weight: 2, rationale: 'Wiederholung',
}
const phase1Reply = () => ({
  content: JSON.stringify({ summary: 'Ein Lauf ohne Fehler.', patterns: [], anomalies: [], priorities: [], task: 'Bausteine pflegen.' }),
})
const phase2Reply = (promptBlocks, skillBlocks) => ({
  content: JSON.stringify({ promptBlocks, skillBlocks, intents: [] }),
})

test('evolution.dedupe.cleanup_removes_duplicates', () => {
  const store = createStore({ file: ':memory:', now: () => 5000 })
  try {
    const promptKeep = store.createPromptBlock({
      id: 'pb-keep', role: 'editor', part: 'guidance', title: 'Kurze Belege',
      body: 'Nenne jeden Beleg mit Pfad und Zeile.', weight: 5, now: 100,
    })
    const promptDup = store.createPromptBlock({
      id: 'pb-dup', role: 'Editor ', part: 'guidance', title: 'KURZE  BELEGE',
      body: 'Nenne jeden Beleg mit Pfad und Zeile.', weight: 2, now: 200,
    })
    const promptDistinct = store.createPromptBlock({
      id: 'pb-distinct', role: 'editor', part: 'guidance', title: 'Anderer Rat',
      body: 'Pruefe zuerst die Eingabe.', weight: 3, now: 300,
    })
    const promptRetiredKeep = store.createPromptBlock({
      id: 'pb-retired-keep', role: 'editor', part: 'rules', title: 'Alt', body: 'Alte Regel.',
      weight: 4, status: 'retired', now: 400,
    })
    const promptRetiredDup = store.createPromptBlock({
      id: 'pb-retired-dup', role: 'editor', part: 'rules', title: 'alt', body: 'alte  regel.',
      weight: 1, status: 'retired', now: 500,
    })
    const skillKeep = store.createSkillBlock({
      id: 'sb-keep', skillId: 'learned-evidence-check', title: 'Belegpruefung',
      body: 'Pruefe jeden Beleg gegen die Datei.', roles: ['editor', 'crosscheck'],
      stages: ['implement', 'final-gate'], weight: 5, now: 100,
    })
    const skillDup = store.createSkillBlock({
      id: 'sb-dup', skillId: 'learned-evidence-check', title: 'Belegpruefung',
      body: 'Pruefe jeden Beleg gegen die Datei.', roles: ['crosscheck', 'EDITOR'],
      stages: ['final-gate', 'implement'], weight: 2, now: 200,
    })
    const skillDistinct = store.createSkillBlock({
      id: 'sb-distinct', skillId: 'learned-evidence-check', title: 'Andere Pruefung',
      body: 'Lies zuerst die Eingabe.', roles: ['editor'], stages: ['implement'], weight: 3, now: 300,
    })
    const skillRetiredKeep = store.createSkillBlock({
      id: 'sb-retired-keep', skillId: 'learned-old', title: 'Alt', body: 'Alte Pruefung.', status: 'retired', now: 400,
    })
    const skillRetiredDup = store.createSkillBlock({
      id: 'sb-retired-dup', skillId: 'learned-old', title: 'Alt', body: 'Alte Pruefung.', status: 'retired', now: 500,
    })

    ok(promptBlockKey(promptKeep) === promptBlockKey(promptDup), 'Prompt-Schluessel muss normalisieren')
    ok(skillBlockKey(skillKeep) === skillBlockKey(skillDup), 'Skill-Schluessel muss Rollen und Stufen normalisieren')
    const first = dedupeEvolutionBlocks({ store })
    eq(first.removedPromptIds.sort(), [promptDup.id, promptRetiredDup.id].sort())
    eq(first.removedSkillIds.sort(), [skillDup.id, skillRetiredDup.id].sort())
    eq(first.removedCount, 4)
    eq(store.listPromptBlocks({ status: 'active' }).map((entry) => entry.id), [promptKeep.id, promptDistinct.id])
    eq(store.listPromptBlocks({ status: 'retired' }).map((entry) => entry.id), [promptRetiredKeep.id])
    eq(store.listSkillBlocks({ status: 'active' }).map((entry) => entry.id), [skillKeep.id, skillDistinct.id])
    eq(store.listSkillBlocks({ status: 'retired' }).map((entry) => entry.id), [skillRetiredKeep.id])
    const second = dedupeEvolutionBlocks({ store })
    eq(second.removedCount, 0)
    eq(second.removedPromptIds, [])
    eq(second.removedSkillIds, [])

    const extra = store.createPromptBlock({ id: 'pb-extra', role: 'editor', part: 'guidance', title: 'Extra', body: 'Nur einmal.' })
    eq(store.deletePromptBlocks([extra.id, extra.id, 'fehlt']), 1)
    eq(store.deleteSkillBlocks([]), 0)
    throws(() => store.deletePromptBlocks('x'), /ids/i)
    throws(() => store.deleteSkillBlocks([7]), /ids/i)
    throws(() => dedupeEvolutionBlocks({}), /Evolution-Store/i)
  } finally {
    store.close()
  }
})

test('evolution.dedupe.routine_prevents_duplicates', async () => {
  const store = createStore({ file: ':memory:', now: () => 7000 })
  const eventLog = createEventLog({ now: () => 7000 })
  const skillEngine = createSkillEngine({ libraryDir, rolesDir })
  try {
    const llm = scriptedLlm([
      phase1Reply(), phase2Reply([duplicatePrompt], [duplicateSkill]),
      phase1Reply(), phase2Reply([
        { ...duplicatePrompt, title: 'kurze  belege', weight: 9 },
        { ...duplicatePrompt, body: 'Nenne jeden Beleg mit Pfad und Zeile.  ' },
      ], [
        { ...duplicateSkill, roles: ['editor', 'editor'] },
        { ...duplicateSkill, title: 'Belegpruefung', body: 'Pruefe jeden Beleg gegen die Datei. ' },
      ]),
    ])
    const firstJob = store.createJob({ role: 'editor', goal: 'Erster Lauf.', now: 100 })
    const firstRun = store.createRoutineRun({ triggerJobId: firstJob.id, now: 110 })
    const first = await runRoutine({
      store, eventLog, llm, evolution: { skillEngine, learnedSkills: () => [] }, run: firstRun, route: ROUTE, now: () => 200,
    })
    eq(first.status, 'complete')
    const prompts = store.listPromptBlocks()
    const skills = store.listSkillBlocks()
    eq(prompts.length, 1)
    eq(skills.length, 1)
    eq(prompts[0].weight, 2, 'der erste gueltige Entwurf bleibt kanonisch')
    const generatedBefore = eventLog.list().filter((event) => event.type === 'evolution.block.generated').length
    eq(generatedBefore, 2)

    const secondJob = store.createJob({ role: 'editor', goal: 'Zweiter Lauf.', now: 300 })
    const secondRun = store.createRoutineRun({ triggerJobId: secondJob.id, now: 310 })
    const second = await runRoutine({
      store, eventLog, llm, evolution: { skillEngine, learnedSkills: () => [] }, run: secondRun, route: ROUTE, now: () => 400,
    })
    eq(second.status, 'complete')
    eq(second.phase2.promptBlocks.length, 1, 'idente Entwuerfe im selben Lauf werden zusammengefasst')
    eq(second.phase2.skillBlocks.length, 1)
    eq(second.phase2.promptBlocks[0].id, prompts[0].id, 'bestehender Prompt-Block wird wiederverwendet')
    eq(second.phase2.skillBlocks[0].id, skills[0].id, 'bestehender Skill-Block wird wiederverwendet')
    eq(store.listPromptBlocks().length, 1)
    eq(store.listSkillBlocks().length, 1)
    eq(store.listPromptBlocks()[0].weight, 2, 'Wiederverwendung erzeugt keinen schwereren Zwilling')
    const generatedAfter = eventLog.list().filter((event) => event.type === 'evolution.block.generated')
    eq(generatedAfter.length, generatedBefore, 'nur wirklich neue Bloecke erzeugen Ereignisse')
    includes(store.listRoutineNotes().map((note) => note.content).join('\n'), prompts[0].id)
  } finally {
    store.close()
  }
})

test('evolution.dedupe.runtime_service_cleans_existing', () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-dedupe-'))
  const dir = path.join(baseDir, 'workspace')
  const targetDir = path.join(baseDir, 'target')
  fs.mkdirSync(dir, { recursive: true })
  fs.mkdirSync(targetDir, { recursive: true })
  const store = createStore({ file: ':memory:' })
  const eventLog = createEventLog({ now: () => 9000 })
  try {
    store.createPromptBlock({
      id: 'pb-old', role: 'editor', part: 'guidance', title: 'Kurze Belege',
      body: 'Nenne jeden Beleg mit Pfad und Zeile.', weight: 5, now: 100,
    })
    store.createPromptBlock({
      id: 'pb-copy', role: 'editor', part: 'guidance', title: 'Kurze Belege',
      body: 'Nenne jeden Beleg mit Pfad und Zeile.', weight: 1, now: 200,
    })
    store.createSkillBlock({
      id: 'sb-old', skillId: 'learned-evidence-check', title: 'Belegpruefung',
      body: 'Pruefe jeden Beleg gegen die Datei.', roles: ['editor'], stages: ['implement'], weight: 5, now: 100,
    })
    store.createSkillBlock({
      id: 'sb-copy', skillId: 'learned-evidence-check', title: 'Belegpruefung',
      body: 'Pruefe jeden Beleg gegen die Datei.', roles: ['editor'], stages: ['implement'], weight: 1, now: 200,
    })
    const runtime = createRuntime({
      store, eventLog, workspace: createWorkspace({ root: dir }), applyDir: targetDir,
      config: { maxSteps: 5, budgets: { requestTimeoutMs: 1000 } },
      skillEngine: createSkillEngine({ libraryDir, rolesDir }),
      llm: scriptedLlm([]), providers: [EVO_PROVIDER], env: {}, getValues: testKeys(),
      provider: 'evoprov', rolesDir, root: baseDir, now: () => 10000, evolution: true,
    })
    eq(store.listPromptBlocks().length, 2, 'vor dem Service liegen noch Duplikate in der DB')
    const snapshot = runtime.evolutionSnapshot()
    eq(snapshot.promptBlocks.map((entry) => entry.id), ['pb-old'])
    eq(snapshot.skillBlocks.map((entry) => entry.id), ['sb-old'])
    eq(store.listPromptBlocks().length, 1)
    eq(store.listSkillBlocks().length, 1)

    store.createSkillBlock({
      id: 'sb-new-copy', skillId: 'learned-evidence-check', title: 'Belegpruefung',
      body: 'Pruefe jeden Beleg gegen die Datei.', roles: ['editor'], stages: ['implement'], weight: 3, now: 300,
    })
    const cleaned = runtime.dedupeEvolutionBlocks()
    eq(cleaned.removedSkillIds, ['sb-new-copy'])
    eq(store.listSkillBlocks().map((entry) => entry.id), ['sb-old'])
  } finally {
    store.close()
    fs.rmSync(baseDir, { recursive: true, force: true })
  }
})

test('evolution.dedupe.variant_and_overflow_collapse', () => {
  const store = createStore({ file: ':memory:', now: () => 6000 })
  try {
    for (const [index, title] of ['directive-1', 'directive-2', 'directive-3'].entries()) {
      store.createPromptBlock({
        id: `pb-dir-${index}`, role: 'editor', part: 'guidance', title,
        body: `Direktive Fassung ${index}.`, weight: 5 - index, now: 100 + index,
      })
    }
    for (const [index, title] of ['Belegregel learned', 'Belegregel hardened', 'Belegregel final'].entries()) {
      store.createPromptBlock({
        id: `pb-var-${index}`, role: 'editor', part: 'rules', title,
        body: 'Nenne jeden Beleg mit Pfad und Zeile.', weight: 4, now: 200 + index,
      })
    }
    store.createPromptBlock({
      id: 'pb-out', role: 'editor', part: 'guidance', title: 'output',
      body: 'Antworte nur mit dem Vertrag.', weight: 7, now: 300,
    })
    store.createPromptBlock({
      id: 'pb-loop', role: 'editor', part: 'rules', title: 'loop-guard',
      body: 'Antworte nur mit dem Vertrag.', weight: 1, now: 400,
    })
    const words = ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon', 'Zeta', 'Eta', 'Theta', 'Iota']
    for (let index = 0; index < MAX_ACTIVE_PER_SCOPE + 3; index += 1) {
      store.createPromptBlock({
        id: `pb-flood-${index}`, role: 'student', part: 'overflow', title: `Regel ${words[index]}`,
        body: `Eigene Regel ${words[index]}.`, weight: index + 1, now: 500 + index,
      })
    }
    for (let index = 0; index < MAX_ACTIVE_PER_SCOPE + 2; index += 1) {
      store.createSkillBlock({
        id: `sb-flood-${index}`, skillId: 'learned-flood', title: `Griff ${words[index]}`,
        body: `Eigener Griff ${words[index]}.`, roles: ['editor'], stages: ['implement'], weight: index + 1, now: 600 + index,
      })
    }
    const result = dedupeEvolutionBlocks({ store })
    const prompts = store.listPromptBlocks({ status: 'active' })
    const ids = new Set(prompts.map((block) => block.id))
    eq(ids.has('pb-dir-0'), true)
    eq(ids.has('pb-dir-1'), false)
    eq(ids.has('pb-dir-2'), false)
    eq(ids.has('pb-var-0'), false)
    eq(ids.has('pb-var-1'), false)
    eq(ids.has('pb-var-2'), true)
    eq(ids.has('pb-out'), true)
    eq(ids.has('pb-loop'), false, 'inhaltsgleicher Block unter anderem Titel zieht zusammen')
    const overflow = prompts.filter((block) => block.id.startsWith('pb-flood-'))
    eq(overflow.length, MAX_ACTIVE_PER_SCOPE)
    ok(overflow.every((block) => block.weight >= 4), 'die staerksten Bloecke bleiben, die schwaechsten fliegen')
    const skills = store.listSkillBlocks({ status: 'active' }).filter((block) => block.skillId === 'learned-flood')
    eq(skills.length, MAX_ACTIVE_PER_SCOPE)
    ok(result.removedCount > 0)
    eq(dedupeEvolutionBlocks({ store }).removedCount, 0)
  } finally {
    store.close()
  }
})

test('evolution.dedupe.routine_clamps_long_task', async () => {
  const store = createStore({ file: ':memory:', now: () => 7000 })
  const eventLog = createEventLog({ now: () => 7000 })
  const skillEngine = createSkillEngine({ libraryDir, rolesDir })
  try {
    const longTask = `${'Pruefe die Belege. '.repeat(220)}ENDE`
    const llm = scriptedLlm([
      { content: JSON.stringify({ summary: 'Langer Auftrag.', patterns: [], anomalies: [], priorities: [], task: longTask }) },
      phase2Reply([{ role: 'editor', part: 'guidance', title: 'Kurz halten', body: 'Fasse dich kurz.', weight: 1 }], [
        { skillId: 'learned-clip', title: 'Kurzfassung', body: 'Kuerze lange Auftraege.', roles: ['editor'], stages: ['implement'], weight: 1 },
      ]),
    ])
    const job = store.createJob({ role: 'editor', goal: 'Langer Lauf.', now: 100 })
    const run = store.createRoutineRun({ triggerJobId: job.id, now: 110 })
    const done = await runRoutine({
      store, eventLog, llm, evolution: { skillEngine, learnedSkills: () => [] }, run, route: ROUTE, now: () => 200,
    })
    eq(done.status, 'complete')
    ok(done.task.length <= 2000, 'Phase-1-Auftrag wird auf 2000 Zeichen gekuerzt')
    includes(done.task, '…')
    ok(done.phase1.summary === 'Langer Auftrag.')
  } finally {
    store.close()
  }
})
