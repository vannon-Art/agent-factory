// Freigabe-Advance: Sessionen mit gesetzter Freigabe werden vorbereitet,
// sobald ihre Jobs terminal sind. Aus release-service.mjs geschnitten
// (Dateigrenze); prepareSessionRelease bleibt dort und wird dynamisch
// geladen, damit kein Importzyklus entsteht (wie in mission/advance.mjs).
import { all, get, mapStores, withGlobal, withWorkspace } from '../db.mjs'
import { trace } from '../trace.mjs'
import { TERMINAL } from './common.mjs'

export async function advanceReleases() {
  const { prepareSessionRelease } = await import('../release-service.mjs')
  const prepared = []
  // Sessionen mit Freigabe liegen in ihren Workspace-Stores; die Pruefung
  // je Session laeuft dort, die Release-Zeile selbst bleibt global
  // (release/store.mjs).
  for (const { storeId, value: sessions } of mapStores(() => all('SELECT id FROM sessions WHERE release_armed = 1 AND state = ?', 'active'))) {
    for (const session of sessions) {
      await withWorkspace(storeId, async () => {
        // Missions haben ihren eigenen Release-Pfad am final-gate. Sonst wuerde
        // der letzte Job parallel einen zweiten Session-Release anlegen.
        // Eine laufende/auf Freigabe wartende Mission besitzt den Gate-Pfad. Nach
        // ihrem Abschluss darf ein spaeterer flacher Schwarm wieder ein Gate bekommen.
        if (get(`SELECT 1 AS x FROM missions WHERE session_id = ? AND state IN ('running', 'awaiting_release', 'blocked') LIMIT 1`, session.id)) return
        const existing = withGlobal(() => get(`SELECT state, completed_at FROM releases WHERE session_id = ? AND scope_type = 'session' LIMIT 1`, session.id))
        if (existing) {
          if (existing.state !== 'complete' || !existing.completed_at) return
          const newer = get('SELECT 1 AS x FROM jobs WHERE session_id = ? AND created_at > ? LIMIT 1', session.id, existing.completed_at)
          if (!newer) return
        }
        // Eine bereits abgeschlossene Mission darf nicht im naechsten Heartbeat
        // als scheinbar neuer flacher Lauf ein zweites Session-Gate bekommen.
        const missionRelease = withGlobal(() => get(
          `SELECT completed_at FROM releases
           WHERE session_id = ? AND scope_type = 'mission' AND state = 'complete' AND completed_at IS NOT NULL
           ORDER BY completed_at DESC LIMIT 1`,
          session.id,
        ))
        if (missionRelease?.completed_at && !get(
          'SELECT 1 AS x FROM jobs WHERE session_id = ? AND created_at > ? LIMIT 1',
          session.id, missionRelease.completed_at,
        )) return
        const jobs = all('SELECT state FROM jobs WHERE session_id = ?', session.id)
        if (!jobs.length || jobs.some((job) => !TERMINAL.has(job.state))) return
        try {
          const release = await prepareSessionRelease(session.id)
          if (release) prepared.push(release.id)
        } catch (error) {
          await trace('release.prepare_error', { sessionId: session.id, error: error.message })
        }
      })
    }
  }
  return prepared
}
