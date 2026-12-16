// Datenschichten der Factory-DB. Eine Stelle entscheidet, welche Tabelle
// projektgebunden ist und welche bewusst global bleibt.
//
//   project  — Kontext, Regeln, Contracts, Sessions, Jobs, Missionen.
//              Lebt im Store des Workspace. Kein Zugriff ohne Kontext.
//   learning — Gelerntes: Skills, Runtime-Gewichte, Modellwissen,
//              Identitaeten, Gilde, Beziehungen. Lebt im globalen Store und
//              ueberlebt jedes Projekt.
//   registry — Betriebszustand: Workspace-Registry, Runs, Releases, GitHub.
//              Lebt im globalen Store.
//
// `meta` ist absichtlich keine Schicht: der Schluessel entscheidet. Registry
// und Release rufen `withGlobal` ausdruecklich; Projektzustand bleibt im
// Workspace. Eine pauschale Zuordnung wuerde diese beiden Faelle mischen.
export const LEARNING_TABLES = Object.freeze(new Set([
  'agents',
  'agent_identities',
  'agent_relation_stats',
  'agent_rivalry',
  'agent_rivalry_bias',
  'agent_skill_prefs',
  'agent_skills',
  'agent_status',
  'agent_work_telemetry',
  'batches',
  'battles',
  'coin_ledger',
  'guild_identities',
  'guild_lines',
  'guild_pins',
  'guild_team',
  'gacha_pulls',
  'identity_lines',
  'model_capabilities',
  'model_health',
  'model_scores',
  'personas',
  'progression_ledger',
  'provider_models',
  'relation_evidence',
  'routing',
  'routing_key_events',
  'skill_activations',
  'skill_combo_stats',
  'skill_impulses',
  'weight_history',
]))

export const REGISTRY_TABLES = Object.freeze(new Set([
  'github_connection',
  'github_integration_branches',
  'github_integration_runs',
  'github_oauth_states',
  'github_repos',
  'releases',
  'runs',
]))

// Projektkontext: was zu einer Session, einem Job oder einer Mission gehoert.
export const CONTEXT_TABLES = Object.freeze(new Set([
  'agent_context_state',
  'comments',
  'context_compressions',
  'escalations',
  'events',
  'forum_posts',
  'job_inbox',
  'job_waits',
  'jobs',
  'missions',
  'mission_reports',
  'mission_revisions',
  'question_catalogs',
  'receipts',
  'recoveries',
  'session_messages',
  'session_notes',
  'session_reports',
  'sessions',
  'threads',
  'workspace_locks',
  'write_denials',
]))

// Regeln: Rechte, Modi und Freigaben. Sie gelten im Projekt, nicht global.
export const RULE_TABLES = Object.freeze(new Set([
  'permission_requests',
  'persona_work_permits',
  'role_extra',
  'role_modes',
  'tool_grants',
]))

// Contracts: Antrag, Stufen, Schritte und Rechte einer Mission.
export const CONTRACT_TABLES = Object.freeze(new Set([
  'contract_requests',
  'mission_rights',
  'mission_stages',
  'mission_steps',
]))

// Alle drei leben im Workspace-Store. Die Trennung ist logisch: eine Abfrage
// weiss, welche Art Zeile sie liest, auch wenn SQLite dieselbe Datei nutzt.
export const PROJECT_TABLES = Object.freeze(new Set([
  ...CONTEXT_TABLES,
  ...RULE_TABLES,
  ...CONTRACT_TABLES,
]))

// Die Tabelle steht nach FROM, JOIN, INTO oder UPDATE. Unterabfragen und
// CTEs bleiben absichtlich aussen vor: sie erben den Kontext des Aufrufers.
const TABLE_RE = /\b(?:FROM|JOIN|INTO|UPDATE)\s+["`]?([A-Za-z_][A-Za-z0-9_]*)["`]?/i

export function tableFromSql(sql) {
  const match = String(sql || '').match(TABLE_RE)
  return match ? match[1].toLowerCase() : null
}

export function layerForTable(table) {
  const name = String(table || '').toLowerCase()
  if (LEARNING_TABLES.has(name) || REGISTRY_TABLES.has(name)) return 'global'
  if (PROJECT_TABLES.has(name) || name === 'jobs_active') return 'project'
  return 'context'
}

export function layerForSql(sql) {
  return layerForTable(tableFromSql(sql))
}
