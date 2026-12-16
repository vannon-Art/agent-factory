// Debug-Konfiguration: die Developer-Option entscheidet, ob der Recorder
// laeuft; FACTORY_DEBUG_TRACK entscheidet, welche Dimensionen er aufnimmt.
// Alles nur ENV/Launch — keine DB-Persistenz (Debug ist befristetes
// Werkzeug, kein Dauerzustand, der ueber Neustarts ueberleben muss).
import { isDebugEnabled } from '../debug-status.mjs'

export const DEBUG_DIMENSIONS = Object.freeze([
  'prompts', 'tools', 'delegations', 'skills', 'scripts', 'thinking',
])

// Typ -> Dimension. 'core' ist der immer aufgenommene Rest (routing, job,
// session, system): ohne ihn waere der Live-Log blind fuer den Rahmen,
// in dem die getrackten Dimensionen stattfinden.
export function dimensionForType(type) {
  const t = String(type || '')
  if (t.startsWith('skill.')) return 'skills'
  if (t.startsWith('tool.') || t.startsWith('hook.') || t.startsWith('capability.')) return 'tools'
  if (t.startsWith('manager.') || t.startsWith('dispatch.') || t.startsWith('delegation.') || t.startsWith('board.')) return 'delegations'
  if (t === 'factory.terminal' || t.startsWith('permission.') || t.startsWith('script.')) return 'scripts'
  if (t.startsWith('thinking.') || t.startsWith('reasoning.')) return 'thinking'
  if (t.startsWith('prompt.') || t.startsWith('context.') || t.startsWith('session.context') || t.startsWith('session.digest')) return 'prompts'
  return 'core'
}

// `session.context`/`session.digest` sind in beiden Funktionen `prompts`:
// Dimension und Phase muessen dasselbe Event gleich einordnen, sonst
// zerreissen die Zaehlungen nach Dimension und Phase auseinander.

// Typ -> Phase fuer die Zeitachse eines Laufs (Vergleiche gruppieren
// hierueber: wer kostet wo Zeit?).
export function phaseForType(type) {
  const t = String(type || '')
  if (t.startsWith('routing.') || t.startsWith('llm.')) return 'llm'
  if (t.startsWith('tool.') || t.startsWith('hook.') || t.startsWith('capability.')) return 'tool'
  if (t.startsWith('manager.') || t.startsWith('dispatch.') || t.startsWith('delegation.')) return 'manager'
  if (t.startsWith('job.')) return 'job'
  if (t.startsWith('prompt.') || t.startsWith('context.') || t.startsWith('session.context') || t.startsWith('session.digest')) return 'prompt'
  if (t.startsWith('session.')) return 'session'
  if (t.startsWith('skill.')) return 'skill'
  if (t === 'factory.terminal' || t.startsWith('permission.') || t.startsWith('script.')) return 'script'
  if (t.startsWith('thinking.') || t.startsWith('reasoning.')) return 'thinking'
  return 'system'
}

export function clampDebugInt(value, fallback, min, max) {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, Math.trunc(n)))
}

export function readDebugConfig(env = process.env) {
  const enabled = isDebugEnabled(env)
  let track = []
  if (enabled) {
    const raw = env?.FACTORY_DEBUG_TRACK
    if (raw === undefined) {
      track = [...DEBUG_DIMENSIONS]
    } else {
      const wanted = new Set(
        String(raw).split(',').map((part) => part.trim().toLowerCase()).filter(Boolean),
      )
      track = DEBUG_DIMENSIONS.filter((dim) => wanted.has(dim))
    }
  }
  return {
    enabled,
    track,
    flushMs: clampDebugInt(env?.FACTORY_DEBUG_FLUSH_MS, 250, 0, 60000),
    liveDelayMs: clampDebugInt(env?.FACTORY_DEBUG_LIVE_DELAY_MS, 100, 0, 5000),
    bufferMax: clampDebugInt(env?.FACTORY_DEBUG_BUFFER_MAX, 2000, 10, 100000),
  }
}

export function serializeDebugConfig(config) {
  return {
    enabled: Boolean(config?.enabled),
    track: [...(config?.track || [])],
    flushMs: config?.flushMs ?? 250,
    liveDelayMs: config?.liveDelayMs ?? 100,
    bufferMax: config?.bufferMax ?? 2000,
  }
}
