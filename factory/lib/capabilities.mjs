// Work-Faehigkeit gehoert zur Agentenidentitaet, nicht nur zum Rollennamen:
// Wer in FACTORY_CAPABLE_AGENTS steht (Betreiber-Env/.env, Komma-Liste der
// Agenten-Kennungen), darf schreiben und die Shell nutzen wie ein Editor.
// Ohne Eintrag bleibt alles beim Rollen-Stand (WRITE_ROLES). Release
// (Git-Schreiben/Push) bleibt unabhaengig davon und gesperrt.
import { WRITE_ROLES } from './domain/hierarchy.mjs'
import { resolveEnv } from './env.mjs'

export function capableAgentIds() {
  return String(resolveEnv('FACTORY_CAPABLE_AGENTS').value || '')
    .split(',').map((part) => part.trim()).filter(Boolean)
}

export function hasWorkCapability(role = '', agentId = null) {
  if (WRITE_ROLES.has(String(role || '').toLowerCase())) return true
  return Boolean(agentId) && capableAgentIds().includes(String(agentId))
}
