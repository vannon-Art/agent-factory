// Reine Projektion: Status, Progression und Mission werden zu einer Szene.
// Kein React, kein DOM, keine Timer. Fehlende Daten bleiben leer und sichtbar
// leer — es wird nichts geschaetzt oder erfunden.
import { nameFor } from '../cast.js'

const asArray = (value) => (Array.isArray(value) ? value : [])
const asNumber = (value) => (Number.isFinite(Number(value)) ? Number(value) : null)
const asText = (value) => (typeof value === 'string' ? value.trim() : (value == null ? '' : String(value).trim()))

export function buildRpgScene(input = {}) {
  const status = input && typeof input.status === 'object' && input.status ? input.status : {}
  const progression = input && typeof input.progression === 'object' && input.progression ? input.progression : null
  const now = Number.isFinite(Number(input.now)) ? Number(input.now) : Date.now()

  const agents = progression && progression.agents && typeof progression.agents === 'object'
    ? Object.values(progression.agents)
    : asArray(status.agents)

  const figures = agents.map((agent) => {
    const role = asText(agent.role)
    const id = asText(agent.agentId || agent.id)
    const profile = progression && progression.agents && typeof progression.agents === 'object'
      ? progression.agents[id] || null
      : null
    const level = asNumber(agent.level ?? (profile && profile.level))
    const xp = asNumber(agent.xp ?? (profile && profile.xp))
    const state = asText(agent.state || (profile && profile.state) || 'idle') || 'idle'
    return {
      id: id || role,
      role,
      name: nameFor(role),
      state,
      level,
      xp,
      class: role || null,
      rank: level !== null ? `Stufe ${level}` : null,
    }
  })

  const jobs = asArray(status.jobs)
  const quests = jobs
    .filter((job) => job && (job.state === 'running' || job.state === 'queued' || job.state === 'waiting'))
    .map((job) => ({
      id: asText(job.id),
      role: asText(job.role),
      task: asText(job.task || job.goal || job.description),
      state: asText(job.state),
      progress: asNumber(job.completion ?? job.progress),
      startedAt: job.startedAt || null,
      parentId: job.parentId ? asText(job.parentId) : null,
    }))

  const mission = status.mission && typeof status.mission === 'object' ? status.mission : null
  const missionCurrent = status.missions && status.missions.current && typeof status.missions.current === 'object'
    ? status.missions.current
    : mission
  const acts = missionCurrent && Array.isArray(missionCurrent.stages)
    ? missionCurrent.stages.map((stage, index) => ({
        id: asText(stage.stage || stage.id),
        title: asText(stage.title),
        state: asText(stage.state),
        index: Number.isFinite(Number(stage.index)) ? Number(stage.index) : index,
        startedAt: stage.startedAt || null,
        updatedAt: stage.updatedAt || null,
      }))
    : []

  const swarm = progression && progression.swarm && typeof progression.swarm === 'object'
    ? {
        totalXp: asNumber(progression.swarm.totalXp),
        avgLevel: asNumber(progression.swarm.avgLevel),
        activeRoles: asNumber(progression.swarm.activeRoles),
      }
    : null

  return {
    ok: status.ok === true,
    now,
    figures,
    quests,
    acts,
    currentMission: missionCurrent ? {
      id: asText(missionCurrent.id),
      goal: asText(missionCurrent.goal),
      state: asText(missionCurrent.state),
      stage: asText(missionCurrent.stage),
      stageIndex: asNumber(missionCurrent.stageIndex),
    } : null,
    swarm,
    missing: {
      figures: figures.length === 0,
      quests: quests.length === 0 && jobs.length > 0 ? false : quests.length === 0,
      acts: acts.length === 0,
    },
  }
}

export default buildRpgScene
