// Hintergrund-Konsolidierung nach Release oder Periodik: offene Jobs der Session
// synchronisieren, faellige Fusionen bei Auto-Fusion oder redundantem Pool
// durchfuehren. Getrennt von impulse.mjs, weil das der einzige Pfad ist, der
// mehrere Agenten in einem Lauf anfasst.
import { all } from '../db.mjs'
import { hydrateImpulseRow } from './fusion.mjs'
import { syncSkillImpulses, buildSkillPoolView, fuseAgentSkills } from './impulse.mjs'

// Hintergrund-Konsolidierung fuer Self-Improvement (nach Release oder Periodik):
// Synchronisiert offene Jobs der Session, fuehrt faellige Fusionen bei Auto-Fusion
// oder redundanten vollen Pools durch und gibt konkrete Befunde zurueck.
export function consolidateSelfImprovementSkills(sessionId = null) {
  const synced = syncSkillImpulses()
  const sessionJobs = sessionId
    ? all(`SELECT DISTINCT agent_id, role FROM jobs WHERE session_id = ? AND agent_id IS NOT NULL`, sessionId)
    : all(`SELECT id AS agent_id, role FROM agents WHERE state = 'active'`)

  const consolidated = []
  const fusionReady = []

  for (const row of sessionJobs) {
    const agentId = row.agent_id
    if (!agentId) continue
    const pool = buildSkillPoolView(agentId, row.role)
    if (!pool.fusionCandidates.length) continue
    const shouldAuto = pool.autoFuse || (pool.isFull && pool.fusionCandidates.some((c) => c.isRedundant))
    if (shouldAuto) {
      try {
        const res = fuseAgentSkills(agentId, { skillIds: pool.fusionCandidates[0].skillIds, trigger: 'self_improvement' })
        consolidated.push({
          agentId,
          role: row.role,
          skillName: res.skill.name,
          level: res.skill.level,
          fusedNames: res.fusedNames,
          summary: res.summary,
        })
      // Bestand: eine Zeile ohne lesbare Metadaten zaehlt nicht als Kandidat.
      } catch {}
    } else if (pool.fusionReady) {
      fusionReady.push({
        agentId,
        role: row.role,
        candidate: pool.fusionCandidates[0].targetName,
      })
    }
  }

  return {
    impulsesSynced: synced.inserted,
    consolidated,
    fusionReady,
  }
}

export function recentSkillImpulses(limit = 30) {
  return all('SELECT * FROM skill_impulses ORDER BY created_at DESC, id DESC LIMIT ?', Math.max(1, Math.min(100, Number(limit) || 30)))
    .map(hydrateImpulseRow)
}

