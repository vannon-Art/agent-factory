// Adaptive Habit Skills und individuelles Nutzerlernen (Abschnitt 5):
// Arbeitsmuster gehoeren dem Nutzer bzw. dem Projekt — getrennt von
// Agenteninstanzen und deren persoenlichen Learnings. Kandidaten aus
// Precalibration sind ausdrucklich unverifiziert; Haeufigkeit allein
// verifiziert nie. Der Ticker wird nur durch echte Ereignisse
// fortgeschrieben und kann sich durch eigene Ausfuehrungen nicht
// selbst verstaerken; Fehlaktivierungen erhoehen die Schwelle.

import fs from 'node:fs'
import path from 'node:path'
import { all, get, run } from './db.mjs'
import { newId, nowIso } from './store.mjs'
import { buildProjectProfile } from './project-intelligence/profile.mjs'

export const HABIT_CONSENT_WARNING = 'Möchtest du, dass die FACTORY auf Grundlage deiner Projektdokumentation und verfügbaren Arbeitshistorie ein individuelles Skillset erstellt? Achtung: Dafür wird deine konfigurierte Modell-API verwendet und es können API-Kosten entstehen.'

const SCOPES = new Set(['fast', 'deep', 'full'])

function emptyTicker() {
  return {
    occurrences: 0,
    distinctTasks: [],
    distinctSessions: [],
    confirmed: 0,
    falseActivations: 0,
    benefits: 0,
    lastSeenAt: null,
    selfEventsIgnored: 0,
  }
}

function safeJson(text, fallback) {
  try { return text ? JSON.parse(text) : fallback } catch { return fallback }
}

function effectiveThreshold(row) {
  const ticker = safeJson(row.ticker_json, {}) || {}
  return Number(row.threshold_base || 5) + Number(ticker.falseActivations || 0) * 2
}

function shouldActivate(row) {
  const ticker = safeJson(row.ticker_json, {}) || {}
  const total = Number(ticker.confirmed || 0) + Number(ticker.falseActivations || 0)
  const falseRate = total > 0 ? Number(ticker.falseActivations || 0) / total : 0
  return Number(ticker.occurrences || 0) >= effectiveThreshold(row)
    && falseRate <= 0.5
    && new Set(ticker.distinctTasks || []).size >= 2
}

function patternView(row) {
  if (!row) return null
  const ticker = { ...emptyTicker(), ...(safeJson(row.ticker_json, {}) || {}) }
  const total = ticker.confirmed + ticker.falseActivations
  return {
    id: row.id,
    projectKey: row.project_key,
    patternKey: row.pattern_key,
    name: row.name,
    source: row.source,
    status: row.status,
    verified: row.status === 'verified',
    provenance: safeJson(row.provenance_json, {}) || {},
    ticker: {
      ...ticker,
      falseRate: total > 0 ? Number((ticker.falseActivations / total).toFixed(3)) : 0,
      effectiveThreshold: effectiveThreshold(row),
    },
    thresholdBase: Number(row.threshold_base || 5),
    shouldActivate: shouldActivate(row),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function getPattern(idOrKey) {
  const value = String(idOrKey || '')
  const row = get('SELECT * FROM habit_patterns WHERE id = ?', value)
    || get('SELECT * FROM habit_patterns WHERE pattern_key = ? ORDER BY updated_at DESC LIMIT 1', value)
  return patternView(row)
}

export function listPatterns(projectKey, limit = 100) {
  const chosen = Math.max(1, Math.min(200, Number(limit) || 100))
  const rows = projectKey
    ? all('SELECT * FROM habit_patterns WHERE project_key = ? ORDER BY updated_at DESC, id DESC LIMIT ?', path.resolve(String(projectKey)), chosen)
    : all('SELECT * FROM habit_patterns ORDER BY updated_at DESC, id DESC LIMIT ?', chosen)
  return rows.map(patternView)
}

export function upsertPattern({ projectKey, patternKey, name, source, provenance = {}, thresholdBase = 5 }) {
  const root = path.resolve(String(projectKey || ''))
  const existing = get(
    'SELECT * FROM habit_patterns WHERE project_key = ? AND pattern_key = ?',
    root, patternKey,
  )
  if (existing) return patternView(existing)
  const at = nowIso()
  run(
    `INSERT INTO habit_patterns (id, project_key, pattern_key, name, source, status, provenance_json, ticker_json, threshold_base, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'candidate', ?, ?, ?, ?, ?)`,
    newId('habit'), root, patternKey, name, source,
    JSON.stringify(provenance), JSON.stringify(emptyTicker()), thresholdBase, at, at,
  )
  return getPattern(patternKey)
}

function readDoc(root, name) {
  try { return fs.readFileSync(path.join(root, name), 'utf8') } catch { return '' }
}

export function precalibrateProject(rootInput, { scope = 'fast', sourceLabel = 'local-precalibration' } = {}) {
  const chosenScope = SCOPES.has(scope) ? scope : 'fast'
  const root = path.resolve(String(rootInput || '').trim() || process.cwd())
  const profile = buildProjectProfile(root)
  const sourcesUsed = ['profile', 'docs']
  const created = []
  const add = (patternKey, name, provenance) => {
    created.push(upsertPattern({ projectKey: root, patternKey, name, source: sourceLabel, provenance: { ...provenance, scope: chosenScope } }))
  }
  if (profile.scripts?.test) {
    add('workflow:test-chain', 'Wiederkehrende Testkette aus dem Paket-Skript', {
      kind: 'package-script', ref: profile.scripts.test,
      ...(chosenScope !== 'fast' ? { testFileCount: profile.testFileCount, frameworks: profile.frameworks } : {}),
    })
  }
  const agentsMd = readDoc(root, 'AGENTS.md')
  const readme = readDoc(root, 'README.md')
  if (agentsMd.includes('flow:close')) {
    add('workflow:sammel-flow', 'Sammel-Ablauf über flow:close dokumentiert', { kind: 'doc', ref: 'AGENTS.md', needle: 'flow:close' })
  }
  if (agentsMd.includes('test:') || agentsMd.includes('Baseline')) {
    add('workflow:documented-test-gate', 'Dokumentierte Test- und Baseline-Gates', { kind: 'doc', ref: 'AGENTS.md', needle: 'test:' })
  }
  if (chosenScope === 'deep' || chosenScope === 'full') {
    sourcesUsed.push('profile.deep-scan')
    if (agentsMd.includes('Baseline')) {
      add('workflow:baseline-gate', 'Baseline-Gate als Abnahmestufe', { kind: 'doc-deep', ref: 'AGENTS.md', needle: 'Baseline' })
    }
  }
  if (chosenScope === 'full') sourcesUsed.push('github:unavailable')
  const observed = all(
    `SELECT skill_key, COUNT(*) AS c, COUNT(DISTINCT job_id) AS jobs
     FROM skill_activations WHERE skill_key IS NOT NULL AND skill_key != ''
     GROUP BY skill_key HAVING c >= 3 ORDER BY c DESC LIMIT 10`,
  )
  if (observed.length) sourcesUsed.push('history:skill-activations')
  for (const row of observed) {
    const pattern = upsertPattern({
      projectKey: root,
      patternKey: `skill:${row.skill_key}`,
      name: `Skill ${row.skill_key} wird wiederkehrend aktiviert`,
      source: 'observed',
      provenance: { kind: 'activations', count: Number(row.c), distinctJobs: Number(row.jobs), scope: chosenScope },
    })
    created.push(pattern)
  }
  return {
    root,
    scope: chosenScope,
    sourcesUsed,
    created,
    patterns: listPatterns(root),
    unverifiedNote: 'Alle Kandidaten sind unverifiziert; Häufigkeit allein verifiziert kein Muster.',
    ...(chosenScope === 'full' ? { github: 'unavailable-no-access' } : {}),
  }
}

export function recordPatternEvent(idOrKey, { kind = 'occurrence', via = 'external', taskId = null, sessionId = null } = {}) {
  const value = String(idOrKey || '')
  const row = get('SELECT * FROM habit_patterns WHERE id = ?', value)
    || get('SELECT * FROM habit_patterns WHERE pattern_key = ? ORDER BY updated_at DESC LIMIT 1', value)
  if (!row) return null
  const ticker = { ...emptyTicker(), ...(safeJson(row.ticker_json, {}) || {}) }
  if (kind === 'occurrence' && via === 'self') {
    ticker.selfEventsIgnored += 1
  } else if (kind === 'occurrence') {
    ticker.occurrences += 1
    ticker.lastSeenAt = nowIso()
    if (taskId && !ticker.distinctTasks.includes(String(taskId))) {
      ticker.distinctTasks = [...ticker.distinctTasks, String(taskId)].slice(-50)
    }
    if (sessionId && !ticker.distinctSessions.includes(String(sessionId))) {
      ticker.distinctSessions = [...ticker.distinctSessions, String(sessionId)].slice(-20)
    }
  } else if (kind === 'confirmed') {
    ticker.confirmed += 1
  } else if (kind === 'false_activation') {
    ticker.falseActivations += 1
  } else if (kind === 'benefit') {
    ticker.benefits += 1
    ticker.confirmed += 1
  }
  run(
    'UPDATE habit_patterns SET ticker_json = ?, updated_at = ? WHERE id = ?',
    JSON.stringify(ticker), nowIso(), row.id,
  )
  return getPattern(row.id)
}

// Echter Ticker aus der Arbeit: jede neue Skill-Aktivierung tickert ihr
// beobachtetes Muster (via 'activation', nie 'self'). Fehler hier
// duerfen eine Aktivierung niemals brechen — der Aufrufer faengt ab.
export function tickHabitForSkill(skillKey, { taskId = null, sessionId = null } = {}) {
  const rows = all('SELECT id FROM habit_patterns WHERE pattern_key = ?', `skill:${skillKey}`)
  let ticked = 0
  for (const row of rows) {
    recordPatternEvent(row.id, { kind: 'occurrence', via: 'activation', taskId, sessionId })
    ticked += 1
  }
  return ticked
}

export function verifyPattern(id, { note = '' } = {}) {
  const row = get('SELECT * FROM habit_patterns WHERE id = ?', String(id || ''))
  if (!row) return null
  const ticker = safeJson(row.ticker_json, {}) || {}
  if (!String(note || '').trim() || Number(ticker.confirmed || 0) < 1) {
    throw Object.assign(
      new Error('Verifizierung braucht echte Ergebnisse (mind. eine Bestätigung) und eine Evidenz-Notiz'),
      { code: 'habit_unverified_evidence' },
    )
  }
  const provenance = { ...(safeJson(row.provenance_json, {}) || {}), verification: { note: String(note).trim(), at: nowIso(), by: 'user' } }
  run(
    'UPDATE habit_patterns SET status = ?, provenance_json = ?, updated_at = ? WHERE id = ?',
    'verified', JSON.stringify(provenance), nowIso(), row.id,
  )
  return getPattern(row.id)
}

export function createSkillset({ root = '', scope = 'fast', consent = false } = {}) {
  if (consent !== true) {
    throw Object.assign(new Error(HABIT_CONSENT_WARNING), { code: 'habit_consent_required' })
  }
  if (!SCOPES.has(scope)) {
    throw Object.assign(new Error('Umfang muss fast, deep oder full sein'), { code: 'bad_request' })
  }
  const result = precalibrateProject(root, { scope, sourceLabel: 'api-skillset' })
  return {
    ...result,
    consent: true,
    warning: HABIT_CONSENT_WARNING,
    budget: { modelCalls: 0, note: 'Deterministische Quellenanalyse in diesem Schritt; ein Modellschritt wird nicht ausgelöst.' },
  }
}
