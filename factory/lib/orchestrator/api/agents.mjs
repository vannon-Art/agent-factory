// Agenten-API: Liste, Pensionierung und Spawn. Die Koerper liegen im
// Agenten-Repository; dieses Modul gibt ihnen nur den dynamischen Rollenkatalog.
import { agentsList as agentsListIn, retireAgentIn, spawnAgentIn } from '../../agent-repo.mjs'
import { apiState } from './state.mjs'

export const agentsList = agentsListIn
export const retireAgent = retireAgentIn
export async function spawnAgent(input = {}) {
  return spawnAgentIn(input, apiState().dynamicRoles)
}
