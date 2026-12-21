// Reine Helfer der Evolution-Ansicht: normalisieren, auswaehlen, validieren
// und ehrlich beschriften. Keine DOM-Abhaengigkeit, keine erfundenen Daten,
// keine Key-Felder in der normalisierten Sicht.
const clean = (value) => (typeof value === 'string' ? value.trim() : '')
const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
import { humanStatusText } from './status-text.mjs'

const asArray = (value) => (Array.isArray(value) ? value : [])
const intOrNull = (value) => (Number.isInteger(value) && value >= 0 ? value : null)
const textList = (value) => asArray(value).map((entry) => clean(entry)).filter(Boolean)

function cleanProvider(raw) {
  const id = isRecord(raw) ? clean(raw.id) : ''
  if (!id) return null
  const models = []
  for (const entry of asArray(raw.models)) {
    const model = typeof entry === 'string' ? clean(entry) : clean(entry?.id)
    if (model && !models.includes(model)) models.push(model)
  }
  const defaultModel = clean(raw.defaultModel)
  if (defaultModel && !models.includes(defaultModel)) models.unshift(defaultModel)
  return {
    id,
    name: clean(raw.name) || id,
    free: Boolean(raw.free),
    available: Boolean(raw.available),
    defaultModel: defaultModel || models[0] || '',
    models,
    keyCount: intOrNull(raw.keyCount) ?? 0,
    rpmLimit: intOrNull(raw.rpmLimit),
  }
}

function cleanConfig(raw) {
  const source = isRecord(raw) ? raw : {}
  return {
    providerId: clean(source.providerId) || null, model: clean(source.model) || null,
    source: clean(source.source) || 'auto', providers: asArray(source.providers).map(cleanProvider).filter(Boolean),
  }
}

function cleanPhase1(raw) {
  if (!isRecord(raw)) return null
  return {
    summary: clean(raw.summary),
    task: clean(raw.task),
    patterns: textList(raw.patterns),
    anomalies: textList(raw.anomalies),
    priorities: textList(raw.priorities),
  }
}

function cleanPhase2(raw) {
  if (!isRecord(raw)) return null
  const blocks = (list) => asArray(list).filter(isRecord).map((entry) => ({
    id: clean(entry.id),
    title: clean(entry.title),
    skillId: clean(entry.skillId),
    role: clean(entry.role),
    part: clean(entry.part),
    weight: intOrNull(entry.weight),
  })).filter((entry) => entry.id || entry.title || entry.skillId)
  return {
    promptBlocks: blocks(raw.promptBlocks),
    skillBlocks: blocks(raw.skillBlocks),
    intents: blocks(raw.intents),
  }
}

function cleanRun(raw) {
  if (!isRecord(raw)) return null
  const id = clean(raw.id)
  if (!id) return null
  return {
    id,
    status: clean(raw.status) || 'unbekannt',
    triggerJobId: clean(raw.triggerJobId) || null,
    task: clean(raw.task) || null,
    providerId: clean(raw.providerId) || null,
    model: clean(raw.model) || null,
    // Keine Code-Praefixe im Werkstatt-Feed: der Fehlertext bleibt ehrlich.
    error: clean(raw.error) ? humanStatusText(raw.error) : null,
    createdAt: intOrNull(raw.createdAt),
    updatedAt: intOrNull(raw.updatedAt),
    phase1: cleanPhase1(raw.phase1),
    phase2: cleanPhase2(raw.phase2),
  }
}

function cleanPromptBlock(raw) {
  if (!isRecord(raw)) return null
  const id = clean(raw.id)
  if (!id) return null
  return {
    id,
    role: clean(raw.role),
    part: clean(raw.part),
    title: clean(raw.title) || id,
    body: clean(raw.body),
    weight: intOrNull(raw.weight),
    status: clean(raw.status),
    source: clean(raw.source),
    evidence: clean(raw.evidence) || null,
    createdAt: intOrNull(raw.createdAt),
    updatedAt: intOrNull(raw.updatedAt),
  }
}

function cleanSkillBlock(raw) {
  if (!isRecord(raw)) return null
  const id = clean(raw.id)
  if (!id) return null
  return {
    id,
    skillId: clean(raw.skillId),
    title: clean(raw.title) || id,
    body: clean(raw.body),
    roles: textList(raw.roles),
    stages: textList(raw.stages),
    weight: intOrNull(raw.weight),
    status: clean(raw.status),
    source: clean(raw.source),
    evidence: clean(raw.evidence) || null,
    createdAt: intOrNull(raw.createdAt),
    updatedAt: intOrNull(raw.updatedAt),
  }
}

function cleanIntent(raw) {
  if (!isRecord(raw)) return null
  const id = clean(raw.id)
  if (!id) return null
  return {
    id,
    title: clean(raw.title) || id,
    role: clean(raw.role),
    stage: clean(raw.stage),
    skillId: clean(raw.skillId),
    part: clean(raw.part),
    weight: intOrNull(raw.weight),
    rationale: clean(raw.rationale),
    sourceRunId: clean(raw.sourceRunId) || null,
    status: clean(raw.status),
    createdAt: intOrNull(raw.createdAt),
    updatedAt: intOrNull(raw.updatedAt),
  }
}

function cleanNote(raw) {
  if (!isRecord(raw)) return null
  const id = clean(raw.id)
  if (!id) return null
  return {
    id,
    runId: clean(raw.runId) || null,
    kind: clean(raw.kind) || 'notiz',
    content: clean(raw.content),
    createdAt: intOrNull(raw.createdAt),
  }
}

export function normalizeEvolution(raw) {
  const source = isRecord(raw?.evolution) ? raw.evolution : (isRecord(raw) ? raw : {})
  return {
    config: cleanConfig(source.config),
    runs: asArray(source.runs).map(cleanRun).filter(Boolean),
    promptBlocks: asArray(source.promptBlocks).map(cleanPromptBlock).filter(Boolean),
    skillBlocks: asArray(source.skillBlocks).map(cleanSkillBlock).filter(Boolean),
    intents: asArray(source.intents).map(cleanIntent).filter(Boolean),
    notes: asArray(source.notes).map(cleanNote).filter(Boolean),
  }
}

export function providerOptions(config) {
  return asArray(config?.providers).map(cleanProvider).filter(Boolean)
}

export function modelOptions(config, providerId) {
  const provider = providerOptions(config).find((entry) => entry.id === clean(providerId))
  return provider ? provider.models.slice() : []
}

export function initialSelection(config) {
  const providers = providerOptions(config)
  const wanted = clean(config?.providerId)
  const provider = providers.find((entry) => entry.id === wanted) || providers[0] || null
  if (!provider) return { providerId: '', model: '' }
  const wantedModel = clean(config?.model)
  const model = provider.models.includes(wantedModel)
    ? wantedModel
    : (provider.models.includes(provider.defaultModel) ? provider.defaultModel : (provider.models[0] || ''))
  return { providerId: provider.id, model }
}

export function validateSelection(config, providerId, model) {
  const cleanProviderId = clean(providerId)
  const cleanModel = clean(model)
  const provider = providerOptions(config).find((entry) => entry.id === cleanProviderId)
  if (!provider) return { ok: false, error: 'Bitte einen konfigurierten Anbieter waehlen.' }
  if (!cleanModel) return { ok: false, error: 'Bitte ein Modell waehlen.' }
  if (!provider.models.includes(cleanModel)) {
    return { ok: false, error: `Modell unbekannt bei ${provider.id}: ${cleanModel}` }
  }
  return { ok: true, error: '' }
}

export function statusLabel(status) {
  const key = clean(status).toLowerCase()
  if (key === 'queued') return 'Wartet'
  if (key === 'running') return 'Laeuft'
  if (key === 'complete') return 'Fertig'
  if (key === 'failed') return 'Gescheitert'
  return clean(status) || 'Unbekannt'
}

export function sourceLabel(source) {
  const key = clean(source).toLowerCase()
  if (key === 'settings') return 'Gespeichert'
  if (key === 'env') return 'Umgebung'
  if (key === 'config') return 'Konfiguration'
  if (key === 'auto') return 'Automatisch (Pool)'
  if (key === 'default') return 'Standard'
  return clean(source) || 'Unbekannt'
}

export function formatTimestamp(value) {
  if (!Number.isInteger(value) || value < 0) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC`
}

export function errorMessage(error) {
  if (!error) return 'Unbekannter Fehler.'
  const code = clean(error.code)
  const status = Number.isInteger(error.status) ? error.status : null
  if (code === 'evolution_disabled') return 'Die Evolution-Routine ist in dieser Runtime nicht aktiv.'
  if (status === 401) return 'Anmeldung fehlgeschlagen. Token pruefen.'
  if (code === 'invalid_response') return 'Antwort der Evolution-API war unvollstaendig.'
  if (code === 'bad_request') return clean(error.message) || 'Eingabe ungueltig.'
  if (status === 404) return 'Evolution-Endpunkt nicht gefunden.'
  if (status !== null && status >= 500) return 'Serverfehler der Evolution-API.'
  return clean(error.message) || 'Evolution-API nicht erreichbar.'
}

export function providerBadges(provider) {
  if (!isRecord(provider)) return []
  const badges = [provider.free ? 'frei' : 'kostenpflichtig']
  badges.push(provider.available ? 'verfuegbar' : 'kein Key')
  if (provider.keyCount > 0) badges.push(`${provider.keyCount} ${provider.keyCount === 1 ? 'Key' : 'Keys'}`)
  return badges
}

export function evolutionCounts(view) {
  const source = isRecord(view) ? view : {}
  return {
    runs: asArray(source.runs).length,
    promptBlocks: asArray(source.promptBlocks).length,
    skillBlocks: asArray(source.skillBlocks).length,
    intents: asArray(source.intents).length,
    notes: asArray(source.notes).length,
  }
}

export function noteSummary(content) {
  const text = clean(content)
  if (!text) return 'Leere Notiz.'
  try {
    const parsed = JSON.parse(text)
    if (isRecord(parsed)) {
      const parts = []
      if (clean(parsed.summary)) parts.push(clean(parsed.summary))
      if (clean(parsed.task)) parts.push(`Auftrag: ${clean(parsed.task)}`)
      // History-Notizen sprechen Klartext: Titel und Fehlzaehl statt JSON.
      if (clean(parsed.title)) parts.push(`Chat: ${clean(parsed.title)}`)
      if (clean(parsed.note)) parts.push(clean(parsed.note))
      if (Number.isInteger(parsed.failed) && parsed.failed > 0) parts.push(`${parsed.failed} Chats nicht gelesen`)
      if (Array.isArray(parsed.learnings)) parts.push(`${parsed.learnings.length} Spur(en)`)
      for (const [key, label] of [['promptBlocks', 'Prompt'], ['skillBlocks', 'Skill'], ['intents', 'Intent']]) {
        if (Array.isArray(parsed[key])) parts.push(`${parsed[key].length} ${label}`)
      }
      if (parts.length) return parts.join(' · ')
    }
  } catch { /* Klartext bleibt Klartext */ }
  return text
}

export function phaseSummary(run) {
  if (!isRecord(run)) return ''
  const parts = []
  if (run.phase1?.summary) parts.push(run.phase1.summary)
  if (Array.isArray(run.phase1?.anomalies) && run.phase1.anomalies.length > 0) {
    parts.push(`Anomalien: ${run.phase1.anomalies.join(', ')}`)
  }
  if (run.phase2) {
    parts.push(`Phase 2: ${run.phase2.promptBlocks.length} Prompt, ${run.phase2.skillBlocks.length} Skill, ${run.phase2.intents.length} Intent`)
  }
  return parts.join(' · ')
}
