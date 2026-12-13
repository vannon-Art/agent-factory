// Reine Store-Hilfen (Modularisierung 07.12.2026): UI-Modus, Boot-Faehigkeit
// und Event-Klassifikation. Kein Zustand, keine Closure, keine Seiteneffekte.
import { eventKind } from '/ui/domain.js'

export function resolveUiMode() {
  return 'react'
}

export function canBootReactL4(env = globalThis) {
  return Boolean(
    env.window &&
    env.window.location &&
    typeof env.document?.createElementNS === 'function' &&
    typeof env.requestAnimationFrame === 'function',
  )
}


export function visibleEvent(ev, filter = 'all') {
  if (filter === 'all') return true
  if (filter === 'mission') return String(ev?.type || '').startsWith('mission.')
  return eventKind(ev?.type) === filter
}

export function domainsForEvent(ev) {
  const type = String(ev?.type || '')
  if (!type) return ['status']
  if (type === 'ping' || type === 'ready') return []
  if (type.startsWith('skill.') || type.startsWith('progression.')) return ['progression', 'status']
  if (type.startsWith('board.')) return ['board', 'status']
  if (type.startsWith('routing.')) return ['routing']
  if (type.startsWith('llm.')) return ['status', 'routing']
  if (type.startsWith('session.')) return ['sessions', 'status']
  if (type.startsWith('role.')) return ['roles', 'status']
  if (type.startsWith('workspace.')) return ['workspaces', 'status']
  if (type === 'job.end' || type === 'job.finish' || type === 'job.failed' || type === 'mission.complete' || type === 'mission.done') {
    return ['status', 'progression', 'sessions', 'routing']
  }
  if (type.startsWith('job.') || type.startsWith('mission.') || type.startsWith('agent.') || type.startsWith('release.') || type.startsWith('tool.') || type.startsWith('orchestrator.')) {
    return ['status']
  }
  return ['status']
}
