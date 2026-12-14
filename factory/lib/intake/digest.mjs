import { get, mapStores, withWorkspace } from '../db.mjs'
import { workspaceOfSession } from '../session/store-resolve.mjs'

// Faktendigest fuer den Chat: die Antwort bleibt atmosphaerisch im Ton,
// ist aber analysebasiert — sie bekommt den echten Stand als Kontext,
// statt ihn zu erfinden. Deterministisch aus den Store-Zeilen, kein Modell.
export function statusDigest(sessionId = null) {
  try {
    const totals = mapStores(() => {
      const row = get(`SELECT SUM(state = 'queued') AS queued, SUM(state = 'running') AS running, SUM(state = 'blocked') AS blocked FROM jobs_active`)
      return { queued: Number(row?.queued || 0), running: Number(row?.running || 0), blocked: Number(row?.blocked || 0) }
    }).reduce(
      (acc, { value }) => ({ queued: acc.queued + value.queued, running: acc.running + value.running, blocked: acc.blocked + value.blocked }),
      { queued: 0, running: 0, blocked: 0 },
    )
    const lines = [`Fabrikstand: ${totals.queued} wartend, ${totals.running} laufend, ${totals.blocked} blockiert.`]
    if (sessionId) {
      const own = withWorkspace(workspaceOfSession(sessionId), () => {
        const row = get(`SELECT SUM(state = 'queued') AS queued, SUM(state = 'running') AS running FROM jobs_active`)
        const mission = get(`SELECT stage FROM missions WHERE session_id = ? AND state = 'running' ORDER BY created_at DESC LIMIT 1`, sessionId)
        return { queued: Number(row?.queued || 0), running: Number(row?.running || 0), stage: mission?.stage || null }
      })
      lines.push(`Diese Session: ${own.queued} wartend, ${own.running} laufend${own.stage ? `; Mission in Stufe ${own.stage}` : ''}.`)
    }
    return lines.join(' ')
  } catch {
    // Digest ist Beistellung, kein Pfad: ohne ihn antwortet der Chat wie bisher.
    return ''
  }
}
