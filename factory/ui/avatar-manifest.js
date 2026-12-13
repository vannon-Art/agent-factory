// Lokales Avatar-Manifest. Die frueher aus dem Doku-Baum gelesenen Angaben
// liegen jetzt im Paket und leiten sich aus der Cast-Quelle ab: eine
// Namensliste, keine zweite. Damit baut die UI ohne den Doku-Baum.
import { CORE } from './cast.js'

export const AVATAR_AGENT_ID = 'shinon'

// Nur diese Figur traegt Zustandsbilder. Alle anderen Rollen bleiben beim
// Produktionsportraet; ein fehlendes Bild faellt im Avatar auf das Portraet
// zurueck.
const AVATAR_ROLES = new Set(['shinon'])

export const AGENT_ASSETS = Object.freeze({
  version: 1,
  source: 'factory/ui/cast.js',
  agents: Object.freeze(CORE.map((entry) => Object.freeze({
    id: entry.id,
    role: entry.role,
    name: entry.name,
    perspective: entry.perspective,
    accent: entry.accent,
    ...(AVATAR_ROLES.has(entry.id)
      ? { avatar: Object.freeze({ role: entry.role, stateMachine: true }) }
      : {}),
  }))),
})

export const AVATAR_STATES = Object.freeze([
  Object.freeze({ id: 'idle', health: 'idle', label: 'ruht' }),
  Object.freeze({ id: 'active', health: 'running', label: 'schmiedet' }),
  Object.freeze({ id: 'review', health: 'verifying', label: 'wägt ab' }),
  Object.freeze({ id: 'waiting', health: 'waiting', label: 'harrt' }),
  Object.freeze({ id: 'failed', health: 'failed', label: 'gescheitert' }),
  Object.freeze({ id: 'done', health: 'healthy', label: 'gestärkt' }),
])

const STATE_IDS = new Set(AVATAR_STATES.map((state) => state.id))

export function stateById(id) {
  return AVATAR_STATES.find((state) => state.id === id) || AVATAR_STATES[0]
}

export function agentById(id) {
  return AGENT_ASSETS.agents.find((agent) => agent.id === id) || AGENT_ASSETS.agents[0]
}

// Ein unbekannter Zustand faellt auf `idle`, kein erfundenes Bild.
export function avatarStateSrc(id, state) {
  if (String(id || '') !== AVATAR_AGENT_ID) return null
  const stateId = STATE_IDS.has(String(state)) ? String(state) : 'idle'
  return `/ui/state-${AVATAR_AGENT_ID}-${stateId}-cut.png`
}

export function avatarFallbackSrc(id = AVATAR_AGENT_ID) {
  return `/ui/agent-${String(id || AVATAR_AGENT_ID)}.png`
}
