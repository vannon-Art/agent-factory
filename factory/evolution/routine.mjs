// Zwei-Phasen-Routine: Phase 1 analysiert das Dossier und formuliert einen
// Auftrag; Phase 2 arbeitet mit NEUEM Kontext nur an Prompts und Skills.
// Erst nach vollstaendiger Validierung wird geschrieben; Fehler sind sichtbar.
import { collectDossier, detectAnomalies } from './evidence.mjs'
import { normalizeIntentDraft, normalizePromptBlockDraft, normalizeSkillBlockDraft } from './blocks.mjs'
import { dedupeEvolutionBlocks, promptBlockKey, skillBlockKey, uniqueByKey } from './duplicates.mjs'

export const PHASE1_SYSTEM = [
  'Du bist die Analyse-Phase der Factory-Evolution. Du aenderst nichts, du schreibst nur einen Auftrag.',
  'Du siehst ein kompaktes Dossier aus echten Runtime-Daten: User-Input, Jobs, Ergebnisse, Handoffs, Events, Notizen, Prompt-/Skill-Bausteine, Intents und fruehere Routine-Laeufe.',
  'Erkenne Muster, Abweichungen und Anomalien (z. B. falsche Delegation, fehlende Belege, wiederholte Fehler), priorisiere sie und formuliere daraus GENAU EINEN Auftrag fuer Phase 2.',
  'Antworte mit genau einem JSON-Objekt und sonst nichts: {"summary":"...","patterns":["..."],"anomalies":["..."],"priorities":["..."],"task":"..."}',
  'task ist Pflicht, nicht leer, hoechstens 2000 Zeichen und beschreibt konkret, welche Prompts oder Skills korrigiert oder erweitert werden sollen.',
].join('\n')

export const PHASE2_SYSTEM = [
  'Du bist die Gestaltungs-Phase der Factory-Evolution. Du siehst nur den Auftrag aus Phase 1 und das Inventar, nicht das Dossier.',
  'Du korrigierst und erweiterst ausschliesslich Prompts und Skills der Runtime. Erfinde keine Fakten, keine Keys, keine Rollen.',
  'Antworte mit genau einem JSON-Objekt und sonst nichts:',
  '{"promptBlocks":[{"role":"editor|*|...","part":"guidance","title":"...","body":"...","weight":1,"rationale":"..."}],"skillBlocks":[{"skillId":"learned-...","title":"...","body":"...","roles":["editor"],"stages":["implement"],"weight":1,"rationale":"..."}],"intents":[{"id":"intent-...","title":"...","role":"","stage":"","skillId":"","part":"guidance","weight":1,"rationale":"..."}]}',
  'Pflicht: mindestens ein promptBlock und mindestens ein skillBlock pro Lauf. skillId muss neu sein (nicht in der Skill-Bibliothek), kebab-case, und wird in der einen Skill-Engine mit anderen Bausteinen kombiniert.',
  'intents wirken nur ueber strukturierte Felder (role, stage, skillId, part, weight), nie ueber Wortlisten oder Regex.',
].join('\n')

function routineError(code, message) {
  const error = new Error(message)
  error.code = code
  return error
}

function extractJson(text) {
  const raw = String(text ?? '').trim()
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidates = [fenced?.[1], raw].filter((entry) => typeof entry === 'string' && entry.trim())
  for (const candidate of candidates) {
    const start = candidate.indexOf('{')
    const end = candidate.lastIndexOf('}')
    if (start < 0 || end <= start) continue
    try {
      const parsed = JSON.parse(candidate.slice(start, end + 1))
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed
    } catch {
      // naechster Kandidat; die Antwort darf in einem Codeblock stehen.
    }
  }
  return null
}

function stringList(value) {
  if (!Array.isArray(value)) return []
  return value
    .filter((entry) => typeof entry === 'string' && entry.trim())
    .map((entry) => entry.trim().slice(0, 500))
}

export function parsePhase1(text) {
  const parsed = extractJson(text)
  if (!parsed) throw routineError('routine_invalid_phase1', 'Phase 1 lieferte kein gueltiges JSON-Objekt.')
  const summary = typeof parsed.summary === 'string' ? parsed.summary.trim() : ''
  const task = typeof parsed.task === 'string' ? parsed.task.trim() : ''
  if (!summary) throw routineError('routine_invalid_phase1', 'Phase 1: summary fehlt.')
  if (!task) throw routineError('routine_invalid_phase1', 'Phase 1: task fehlt.')
  if (task.length > 2000) throw routineError('routine_invalid_phase1', 'Phase 1: task ist zu lang.')
  return {
    summary: summary.slice(0, 4000),
    patterns: stringList(parsed.patterns),
    anomalies: stringList(parsed.anomalies),
    priorities: stringList(parsed.priorities),
    task,
  }
}

export function parsePhase2(text, { skillEngine } = {}) {
  const parsed = extractJson(text)
  if (!parsed) throw routineError('routine_invalid_phase2', 'Phase 2 lieferte kein gueltiges JSON-Objekt.')
  const rawPrompt = Array.isArray(parsed.promptBlocks) ? parsed.promptBlocks : []
  const rawSkill = Array.isArray(parsed.skillBlocks) ? parsed.skillBlocks : []
  const rawIntents = Array.isArray(parsed.intents) ? parsed.intents : []
  if (rawPrompt.length < 1) throw routineError('routine_invalid_phase2', 'Phase 2: mindestens ein promptBlock ist Pflicht.')
  if (rawSkill.length < 1) throw routineError('routine_invalid_phase2', 'Phase 2: mindestens ein skillBlock ist Pflicht.')
  let promptBlocks
  let skillBlocks
  let intents
  try {
    promptBlocks = rawPrompt.map((draft) => ({
      ...normalizePromptBlockDraft(draft),
      rationale: typeof draft?.rationale === 'string' ? draft.rationale.trim().slice(0, 500) : '',
    }))
    skillBlocks = rawSkill.map((draft) => ({
      ...normalizeSkillBlockDraft(draft),
      rationale: typeof draft?.rationale === 'string' ? draft.rationale.trim().slice(0, 500) : '',
    }))
    intents = rawIntents.map((draft) => normalizeIntentDraft(draft))
  } catch (error) {
    throw routineError('routine_invalid_phase2', error?.message || 'Phase 2: Entwurf ungueltig.')
  }
  const libraryIds = new Set((skillEngine?.list?.() || []).map((skill) => skill.id))
  for (const block of skillBlocks) {
    if (libraryIds.has(block.skillId)) {
      throw routineError('routine_invalid_phase2', `Phase 2: skillId ${block.skillId} ueberschreibt einen Bibliotheks-Skill.`)
    }
  }
  return { promptBlocks, skillBlocks, intents }
}

function inventoryOf(store, evolution) {
  return {
    promptBlocks: store.listPromptBlocks({ status: 'active' }).map((block) => ({
      id: block.id, role: block.role, part: block.part, title: block.title, weight: block.weight,
    })),
    skillBlocks: store.listSkillBlocks({ status: 'active' }).map((block) => ({
      id: block.id, skillId: block.skillId, title: block.title, roles: block.roles, stages: block.stages, weight: block.weight,
    })),
    intents: store.listIntents({ status: 'active' }).map((intent) => ({
      id: intent.id, title: intent.title, role: intent.role, stage: intent.stage,
      skillId: intent.skillId, part: intent.part, weight: intent.weight,
    })),
    skills: (evolution?.skillEngine?.list?.() || []).map((skill) => ({
      id: skill.id, name: skill.name, roles: skill.triggers?.roles || [], stages: skill.triggers?.stages || [],
    })),
    learnedSkills: (evolution?.learnedSkills?.() || []).map((skill) => ({ id: skill.id, name: skill.name })),
  }
}

export async function runRoutine({ store, eventLog, llm, evolution, run, route, now = Date.now, keyPool = null } = {}) {
  const clock = typeof now === 'function' ? now : () => now
  let lease = null
  const fail = (code, message) => {
    const updated = store.updateRoutineRun(run.id, {
      status: 'failed', error: `${code}: ${message}`,
      providerId: route?.provider?.id ?? null, model: route?.model ?? null, now: clock(),
    })
    eventLog.append({ type: 'evolution.routine.failed', payload: { runId: run.id, code } })
    return updated
  }
  try {
    dedupeEvolutionBlocks({ store })
    if (!route?.provider?.baseUrl || !route?.model) throw routineError('routine_model_missing', 'Kein Routine-Modell verfuegbar.')
    if (keyPool && Array.isArray(route.keys) && route.keys.length > 0) {
      lease = await keyPool.acquire({ providerId: route.provider.id, keys: route.keys })
    }
    const apiKey = lease ? lease.apiKey : route.apiKey
    const triggerJob = store.getJob(run.triggerJobId)
    const dossier = collectDossier({ store, eventLog, triggerJob, now: clock })
    const detected = detectAnomalies(dossier)
    const phase1Messages = [
      { role: 'system', content: PHASE1_SYSTEM },
      { role: 'user', content: JSON.stringify({ mode: 'phase1', anomalies: detected, dossier }) },
    ]
    const first = await llm.chat({
      baseUrl: route.provider.baseUrl, apiKey, model: route.model,
      messages: phase1Messages, timeoutMs: 120000,
    })
    const phase1 = parsePhase1(first?.content)
    phase1.detectedAnomalies = detected
    store.updateRoutineRun(run.id, {
      status: 'running', phase1, task: phase1.task,
      providerId: route.provider.id, model: route.model, now: clock(),
    })
    const phase2Messages = [
      { role: 'system', content: PHASE2_SYSTEM },
      { role: 'user', content: JSON.stringify({ mode: 'phase2', task: phase1.task, inventory: inventoryOf(store, evolution) }) },
    ]
    const second = await llm.chat({
      baseUrl: route.provider.baseUrl, apiKey, model: route.model,
      messages: phase2Messages, timeoutMs: 120000,
    })
    const drafts = parsePhase2(second?.content, { skillEngine: evolution?.skillEngine })
    const promptByKey = new Map(store.listPromptBlocks({ status: 'active' }).map((block) => [promptBlockKey(block), block]))
    const createdPrompt = []
    const resolvedPrompt = []
    for (const draft of uniqueByKey(drafts.promptBlocks, promptBlockKey)) {
      const key = promptBlockKey(draft)
      const existing = promptByKey.get(key)
      if (existing) { resolvedPrompt.push(existing); continue }
      const block = store.createPromptBlock({
        role: draft.role, part: draft.part, title: draft.title, body: draft.body, weight: draft.weight,
        source: 'routine', evidence: draft.rationale || null, now: clock(),
      })
      promptByKey.set(key, block)
      createdPrompt.push(block)
      resolvedPrompt.push(block)
    }
    const skillByKey = new Map(store.listSkillBlocks({ status: 'active' }).map((block) => [skillBlockKey(block), block]))
    const createdSkill = []
    const resolvedSkill = []
    for (const draft of uniqueByKey(drafts.skillBlocks, skillBlockKey)) {
      const key = skillBlockKey(draft)
      const existing = skillByKey.get(key)
      if (existing) { resolvedSkill.push(existing); continue }
      const block = store.createSkillBlock({
        skillId: draft.skillId, title: draft.title, body: draft.body, roles: draft.roles, stages: draft.stages,
        weight: draft.weight, source: 'routine', evidence: draft.rationale || null, now: clock(),
      })
      skillByKey.set(key, block)
      createdSkill.push(block)
      resolvedSkill.push(block)
    }
    const createdIntents = drafts.intents.map((draft) => store.upsertIntent({ ...draft, sourceRunId: run.id, now: clock() }))
    store.addRoutineNote({
      runId: run.id, kind: 'phase2', now: clock(),
      content: JSON.stringify({
        summary: phase1.summary, task: phase1.task,
        promptBlocks: resolvedPrompt.map((block) => ({ id: block.id, title: block.title })),
        skillBlocks: resolvedSkill.map((block) => ({ id: block.id, skillId: block.skillId, title: block.title })),
        intents: createdIntents.map((intent) => intent.id),
      }),
    })
    const phase2 = {
      promptBlocks: resolvedPrompt.map((block) => ({ id: block.id, role: block.role, part: block.part, title: block.title, weight: block.weight })),
      skillBlocks: resolvedSkill.map((block) => ({ id: block.id, skillId: block.skillId, title: block.title, roles: block.roles, stages: block.stages, weight: block.weight })),
      intents: createdIntents.map((intent) => ({ id: intent.id, title: intent.title, role: intent.role, stage: intent.stage, skillId: intent.skillId, part: intent.part, weight: intent.weight })),
    }
    const updated = store.updateRoutineRun(run.id, {
      status: 'complete', phase2, providerId: route.provider.id, model: route.model, now: clock(),
    })
    for (const block of createdPrompt) eventLog.append({ type: 'evolution.block.generated', payload: { runId: run.id, kind: 'prompt', blockId: block.id } })
    for (const block of createdSkill) eventLog.append({ type: 'evolution.block.generated', payload: { runId: run.id, kind: 'skill', blockId: block.id } })
    for (const intent of createdIntents) eventLog.append({ type: 'evolution.intent.updated', payload: { intentId: intent.id, title: intent.title } })
    eventLog.append({ type: 'evolution.routine.completed', payload: { runId: run.id, status: 'complete' } })
    return updated
  } catch (error) {
    return fail(error?.code || 'routine_failed', error?.message || String(error))
  } finally {
    if (lease) lease.release()
  }
}
