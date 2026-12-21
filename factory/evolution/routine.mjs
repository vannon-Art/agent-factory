// Zwei-Phasen-Routine: Phase 1 analysiert das Dossier und formuliert einen
// Auftrag; Phase 2 arbeitet mit NEUEM Kontext nur an Prompts und Skills.
// Erst nach vollstaendiger Validierung wird geschrieben; Fehler sind sichtbar.
import { collectDossier, detectAnomalies } from './evidence.mjs'
import { runHistoryPipeline } from './history.mjs'
import { normalizeIntentDraft, normalizePromptBlockDraft, normalizeSkillBlockDraft } from './blocks.mjs'
import {
  dedupeEvolutionBlocks, promptBlockKey, promptVersionKey, skillBlockKey, skillVersionKey, uniqueByKey,
} from './duplicates.mjs'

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
  'Leere Listen sind erlaubt, wenn es nichts zu lernen gibt; jede Liste muss aber vorhanden sein. skillId muss neu sein (nicht in der Skill-Bibliothek), kebab-case, und wird in der einen Skill-Engine mit anderen Bausteinen kombiniert.',
  'intents wirken nur ueber strukturierte Felder (role, stage, skillId, part, weight), nie ueber Wortlisten oder Regex.',
  'Bestehende Bausteine werden weiterentwickelt statt versioniert: gleicher Titel-Stamm ohne Versionssuffix (kein "v2", "v3") und gleicher skillId ersetzen den alten Stand. Keine Dubletten, keine Versionsreihen im Inventar anlegen.',
].join('\n')

function routineError(code, message) {
  const error = new Error(message)
  error.code = code
  return error
}

// Liest das erste vollstaendige JSON-Objekt aus einer Modellantwort. Prosa mit
// Klammern oder mehrere Codebloecke brechen die Extraktion nicht; Objekte mit
// den erwarteten Schluesseln haben Vorrang vor beliebigen Nebenobjekten.
function balancedObjectAt(text, start) {
  let depth = 0
  let inString = false
  let escape = false
  for (let index = start; index < text.length; index += 1) {
    const ch = text[index]
    if (inString) {
      if (escape) escape = false
      else if (ch === '\\') escape = true
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') inString = true
    else if (ch === '{') depth += 1
    else if (ch === '}' && --depth === 0) {
      try {
        const parsed = JSON.parse(text.slice(start, index + 1))
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? { parsed, end: index } : null
      } catch {
        return null
      }
    }
  }
  return null
}

export function extractJson(text, keys = [], complete = null) {
  const raw = String(text ?? '').trim()
  const fences = [...raw.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)].map((match) => match[1])
  const candidates = [...fences, raw].filter((entry) => typeof entry === 'string' && entry.trim())
  let fallback = null
  let partial = null
  let best = null
  for (const candidate of candidates) {
    for (let start = candidate.indexOf('{'); start >= 0; start = candidate.indexOf('{', start + 1)) {
      const found = balancedObjectAt(candidate, start)
      if (!found) continue
      // Ein Schema-Echo vor der echten Antwort darf nicht gewinnen: bei
      // mehreren vollstaendigen Kandidaten gilt der letzte (die Antwort).
      if (complete && complete(found.parsed)) best = found.parsed
      if (!partial && keys.some((key) => Object.prototype.hasOwnProperty.call(found.parsed, key))) partial = found.parsed
      if (!fallback) fallback = found.parsed
      start = found.end
    }
  }
  return best || partial || fallback
}

function stringList(value) {
  if (!Array.isArray(value)) return []
  return value
    .filter((entry) => typeof entry === 'string' && entry.trim())
    .map((entry) => entry.trim().slice(0, 500))
}

export const MAX_TASK_CHARS = 2000

// Ueberlanger Phase-1-Auftrag wird nicht verworfen, sondern auf das Budget
// gekuerzt (Kopf + Ende bleiben lesbar); die Routine laeuft weiter.
export function clampTask(value, max = MAX_TASK_CHARS) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (text.length <= max) return text
  const tail = Math.floor((max - 3) / 3)
  const head = max - 3 - tail
  return `${text.slice(0, head).trim()} … ${text.slice(-tail).trim()}`
}

export function parsePhase1(text) {
  const parsed = extractJson(text, ['task', 'summary'],
    (block) => typeof block.task === 'string' && block.task.trim().length > 0
      && typeof block.summary === 'string' && block.summary.trim().length > 0)
  if (!parsed) throw routineError('routine_invalid_phase1', 'Phase 1 lieferte kein gueltiges JSON-Objekt.')
  const summary = typeof parsed.summary === 'string' ? parsed.summary.trim() : ''
  const rawTask = typeof parsed.task === 'string' ? parsed.task.trim() : ''
  if (!summary) throw routineError('routine_invalid_phase1', 'Phase 1: summary fehlt.')
  if (!rawTask) throw routineError('routine_invalid_phase1', 'Phase 1: task fehlt.')
  const task = clampTask(rawTask)
  return {
    summary: summary.slice(0, 4000),
    patterns: stringList(parsed.patterns),
    anomalies: stringList(parsed.anomalies),
    priorities: stringList(parsed.priorities),
    task,
  }
}

export function parsePhase2(text, { skillEngine } = {}) {
  const parsed = extractJson(text, ['promptBlocks', 'skillBlocks', 'intents'],
    (block) => Array.isArray(block.promptBlocks) && Array.isArray(block.skillBlocks))
  if (!parsed || !Array.isArray(parsed.promptBlocks) || !Array.isArray(parsed.skillBlocks)) throw routineError('routine_invalid_phase2', 'Phase 2 lieferte kein gueltiges JSON-Objekt.')
  const rawPrompt = Array.isArray(parsed.promptBlocks) ? parsed.promptBlocks : []
  const rawSkill = Array.isArray(parsed.skillBlocks) ? parsed.skillBlocks : []
  const rawIntents = Array.isArray(parsed.intents) ? parsed.intents : []
  // Entscheidung: leere Listen sind erlaubt; ein Lauf muss nichts erfinden.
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
    throw routineError(error?.code === 'role_invalid' ? 'role_invalid' : 'routine_invalid_phase2', error?.message || 'Phase 2: Entwurf ungueltig.')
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
      lease = await keyPool.acquire({ providerId: route.provider.id, keys: route.keys, limits: route.provider })
    }
    const apiKey = lease ? lease.apiKey : route.apiKey
    // History zuerst lesen, dann deduplizieren; Fehlzaehlungen sichtbar machen.
    const historySummary = await runHistoryPipeline({ store, eventLog, llm, route, apiKey, now: clock, runId: run.id }); dedupeEvolutionBlocks({ store })
    if (historySummary && historySummary.failed > 0) {
      store.addRoutineNote({ runId: run.id, kind: 'history', now: clock(), content: JSON.stringify({ failed: historySummary.failed, due: historySummary.due, note: 'Chats verbleiben im Archiv und werden beim naechsten Lauf erneut gelesen.' }) })
      eventLog.append({ type: 'evolution.routine.failed', payload: { runId: run.id, code: `history_partial_${historySummary.failed}` } })
    }
    const triggerJob = store.getJob(run.triggerJobId); const dossier = collectDossier({ store, eventLog, triggerJob, now: clock }); const detected = detectAnomalies(dossier)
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
    const drafts = parsePhase2(second?.content, { skillEngine: evolution?.skillEngine }); const activePrompts = store.listPromptBlocks({ status: 'active' })
    const promptByKey = new Map(activePrompts.map((block) => [promptBlockKey(block), block]))
    const promptByVersion = new Map(activePrompts.map((block) => [promptVersionKey(block), block]))
    const createdPrompt = []
    const resolvedPrompt = []
    for (const draft of uniqueByKey(drafts.promptBlocks, promptBlockKey)) {
      const key = promptBlockKey(draft)
      const existing = promptByKey.get(key)
      if (existing) { resolvedPrompt.push(existing); continue }
      const stalePrompt = promptByVersion.get(promptVersionKey(draft))
      if (stalePrompt) {
        if (createdPrompt.some((block) => block.id === stalePrompt.id)) continue
        store.deletePromptBlocks([stalePrompt.id])
        promptByKey.delete(promptBlockKey(stalePrompt))
        promptByVersion.delete(promptVersionKey(stalePrompt))
      }
      const block = store.createPromptBlock({
        role: draft.role, part: draft.part, title: draft.title, body: draft.body, weight: draft.weight,
        source: 'routine', evidence: draft.rationale || null, now: clock(),
      })
      promptByKey.set(key, block)
      promptByVersion.set(promptVersionKey(draft), block)
      createdPrompt.push(block)
      resolvedPrompt.push(block)
    }
    const activeSkills = store.listSkillBlocks({ status: 'active' }); const skillByKey = new Map(activeSkills.map((block) => [skillBlockKey(block), block]))
    const skillByVersion = new Map(activeSkills.map((block) => [skillVersionKey(block), block]))
    const createdSkill = []
    const resolvedSkill = []
    for (const draft of uniqueByKey(drafts.skillBlocks, skillBlockKey)) {
      const key = skillBlockKey(draft)
      const existing = skillByKey.get(key)
      if (existing) { resolvedSkill.push(existing); continue }
      const staleSkill = skillByVersion.get(skillVersionKey(draft))
      if (staleSkill) {
        if (createdSkill.some((block) => block.id === staleSkill.id)) continue
        store.deleteSkillBlocks([staleSkill.id])
        skillByKey.delete(skillBlockKey(staleSkill))
        skillByVersion.delete(skillVersionKey(staleSkill))
      }
      const block = store.createSkillBlock({
        skillId: draft.skillId, title: draft.title, body: draft.body, roles: draft.roles, stages: draft.stages,
        weight: draft.weight, source: 'routine', evidence: draft.rationale || null, now: clock(),
      })
      skillByKey.set(key, block)
      skillByVersion.set(skillVersionKey(draft), block)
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
