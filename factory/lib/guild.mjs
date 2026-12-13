// Gilden-Identitaeten: eine Identitaet pro Modell/Provider-Kombination.
//
// Die Gilde ist der Model-Pool, den der Nutzer im Router ausgewaehlt hat. Das
// Team ist die Buehnenauswahl: zuerst je eine Rolle (Rollen-Cast), dann nach
// XP und gelernten Router-Scores auffuellen. Der Router bleibt der volle Pool.
// Die Wahrheit fuer XP
// bleibt `progression_ledger`, die Wahrheit fuer Routing bleibt `model_scores`;
// hier werden nur Identitaet, Linien und die Team-Auswahl persistiert.
//
// Kein Dauerlaeufer, kein blinder Vollsync beim Lesen: `guildSnapshot()`
// synchronisiert Pool und Team, den Ledger nur wenn ein terminaler Job noch
// keine Zeile hat. Der optionale Outjob ist genau ein LLM-Aufruf und ersetzt
// danach den Linien-Pool.
import { GUILD_ICON_NAMES } from '../shared/guild-icons.mjs'
import { LEVEL_THRESHOLDS_BASE } from './progression.mjs'
import { rivalryDirective } from './relation.mjs'

// Die Namen bleiben hier; die Koerper liegen in ./guild/*. Kein Aufrufer aendert sich.
export { GUILD_CAP, GUILD_TARGET, TEAM_SIZE, GUILD_LINE_KINDS, GUILD_CSV_HEADER } from './guild/base.mjs'
export { identityKey, identityIdFor } from './guild/cast.mjs'
export { syncGuild } from './guild/pool.mjs'
export { ensureGuildTables, guildCsvPath, syncGuildCsv, guildIdentityFor, guildLinesFor, compressGuildPool } from './guild/lines.mjs'
export { decayedRelationRisk, guildWeights, rankGuild, selectGuildTeam } from './guild/ranking.mjs'
export { guildSnapshot } from './guild/snapshot.mjs'
export { selectGuildIdentityForRole, bindJobIdentity, setGuildSelection } from './guild/selection.mjs'
export { recordGuildTurn } from './guild/turn.mjs'
export { guildOutjobMessages, applyGuildOutjob, runGuildOutjob, runOverdueGuildOutjobs } from './guild/outjob.mjs'

export function guildRivalryDirective(actorId) {
  return rivalryDirective(actorId)
}

// Test- und UI-Hilfe: Icon-Namen bleiben in einer Quelle, auch wenn die
// konkreten Pfade nur die UI kennt.
export function guildIconNames() {
  return [...GUILD_ICON_NAMES]
}

export { LEVEL_THRESHOLDS_BASE }
