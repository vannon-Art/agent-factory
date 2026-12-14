// Missions-Marker des Release-Pfads. Sie laufen ausserhalb des missionLock und
// schreiben deshalb nur per Compare-and-Set; ein blindes UPDATE wuerde einen
// zwischenzeitlichen resume oder Scope-Wechsel verschlucken.
import { get, run, tx } from '../db.mjs'
import { nowIso } from '../store.mjs'
import { trace } from '../trace.mjs'

// Der Index der Push-Stufe wird aus der Stufenliste abgeleitet, nicht als 6
// geraten. Der Import ist dynamisch, weil mission.mjs dieses Modul statisch
// importiert; ein statischer Rueckimport waere ein Zyklus beim Laden.
export async function pushStageIndex() {
  const { MISSION_STAGES } = await import('../mission.mjs')
  const index = MISSION_STAGES.findIndex((stage) => stage.id === 'push')
  return index >= 0 ? index : MISSION_STAGES.length - 1
}

// Nur ein laufender oder wartender Lauf darf in einen Release-Zustand wechseln.
// Alles andere (complete, blocked, failed) ist eine Entscheidung, die ein
// spaeter Marker nicht ueberschreiben darf.
const MARKER_SOURCE_STATES = new Set(['running', 'awaiting_release'])

// Marker im Release-Pfad laufen ausserhalb des missionLock. Zwischen Lesen des
// Stands und dem Schreiben kann ein resume oder eine Scope-Aenderung liegen;
// ein blindes UPDATE wuerde diesen Eingriff verschlucken. Deshalb derselbe
// Compare-and-Set wie in blockMission()/completeMission(): (state, updated_at)
// des gelesenen Stands oder gar nichts plus Trace.
async function casMissionMarker(mission, nextState, stageWrites) {
  const expectedAt = mission?.updated_at || null
  const expectedState = mission?.state || null
  const skip = async (grund) => {
    const current = mission?.id
      ? get('SELECT state, updated_at FROM missions WHERE id = ?', mission.id)
      : null
    await trace('mission.marker_skipped', {
      missionId: mission?.id || null,
      stage: 'push',
      grund,
      erwartet: { state: expectedState, updatedAt: expectedAt },
      gefunden: current ? { state: current.state, updatedAt: current.updated_at } : null,
    })
    return false
  }
  if (!mission?.id) return skip('mission_fehlt')
  // Ohne verwertbaren Stand gibt es keinen CAS — dann wird nicht geschrieben.
  if (!expectedAt || !MARKER_SOURCE_STATES.has(expectedState)) return skip('kein_verwertbarer_stand')
  const index = await pushStageIndex()
  const at = nowIso()
  let applied = false
  tx(() => {
    const result = run(
      `UPDATE missions SET state = ?, stage = 'push', stage_index = ?, updated_at = ? WHERE id = ? AND state = ? AND updated_at = ?`,
      nextState, index, at, mission.id, expectedState, expectedAt,
    )
    if (Number(result.changes) !== 1) return
    stageWrites(at)
    applied = true
  })
  if (!applied) return skip('Zustand oder Stand hat sich seit der Entscheidung geaendert')
  await trace('mission.release_marker', { missionId: mission.id, state: nextState, stageIndex: index })
  return true
}

// Exportiert wie blockMission: der Release-Pfad blockt ausserhalb des Locks,
// und ohne direkten Aufruf ist der CAS nicht pruefbar.
export async function markMissionWaiting(mission, releaseId) {
  return casMissionMarker(mission, 'awaiting_release', (at) => {
    run(`UPDATE mission_stages SET state = 'complete', error = NULL, updated_at = ? WHERE mission_id = ? AND stage = 'final-gate'`, at, mission.id)
    run(`UPDATE mission_stages SET state = 'awaiting_release', error = NULL, updated_at = ? WHERE mission_id = ? AND stage = 'push'`, at, mission.id)
  })
}

export async function markMissionBlocked(mission, message) {
  return casMissionMarker(mission, 'blocked', (at) => {
    run(`UPDATE mission_stages SET state = 'blocked', error = ?, updated_at = ? WHERE mission_id = ? AND stage = 'push'`, message, at, mission.id)
  })
}

export async function markMissionComplete(release) {
  // `releaseFromRow` liefert camelCase (`missionId`); der Payload beim Anlegen
  // nutzt `mission_id`. Nur eine der beiden Formen zu lesen hiess: ein ueber
  // `getRelease` geladenes Release schliesst die Mission nie ab, sie bleibt
  // `awaiting_release` — ein Haenger, der wie ein offener Push aussieht.
  const missionId = release?.mission_id || release?.missionId
  if (!missionId) return
  const mission = get('SELECT * FROM missions WHERE id = ?', missionId)
  if (!mission) return
  // Derselbe Zustandsbesitz wie bei den anderen Markern, keine zweite
  // CAS-Variante: `casMissionMarker` prueft Quelle, `state` und `updated_at`
  // und schreibt den Stufenmarker nur bei erfolgreichem Compare-and-Set.
  return casMissionMarker(mission, 'complete', (at) => {
    run(`UPDATE mission_stages SET state = 'complete', error = NULL, updated_at = ? WHERE mission_id = ? AND stage = 'push'`, at, missionId)
  })
}

export function hasSuccessfulPush(release) {
  // Ein alter oder manuell geschriebener "ok"-Eintrag ohne Remote-Beleg ist
  // keine erfolgreiche Synchronisation. Neue Pushes tragen verified + SHAs.
  return (release.operations || []).some((entry) =>
    entry.action === 'push' && entry.status === 'ok' && entry.verified === true)
}
