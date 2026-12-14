// Agenten sind Instanzen, nicht Rollen. Diese Datei besitzt ihre Persistenz.
import { all, get, run, tx } from './db.mjs'
import { config, nowIso, newId } from './store.mjs'
import { listRoles } from './roles.mjs'
import { trace } from './trace.mjs'
import { emitEvent } from './events/emit.mjs'
import { agentFromRow, agentStatusFromRow } from './records.mjs'
import { saveAgentStatus } from './agent-state.mjs'
import { chooseRoute } from './model-router.mjs'
import { LEGACY_ALIAS, roleIdentity } from '../ui/cast.js'

function spawnRoute(role) {
  let selected = null
  try {
    selected = chooseRoute({ role, task: 'spawn', config, reserve: false })
  } catch {
    // Kein Modell ist ein sichtbarer Blockierzustand, kein Grund, den Agenten
    // gar nicht erst anzulegen. Der Jobstart prueft die Route erneut.
  }
  return selected
    ? { model: selected.model.id, provider: selected.providerId }
    : { model: null, provider: null }
}

// Die fuenf Legacy-Identitaeten sind Runtime-Agenten, keine UI-Rollen. Der Key
// bleibt ueber Modellwechsel und Neustarts stabil; das Modell ist nur die
// aktuelle Ausfuehrungsbindung. Name und Portraet kommen aus der Cast-Quelle:
// `legacy-shinon` ist dieselbe Person wie `orchestrator`, nur eine eigene
// Laufzeitzeile mit eigener Historie.
export const LEGACY_TEAM = Object.freeze(Object.entries(LEGACY_ALIAS).map(([role, coreRole]) => ({
  key: role,
  role,
  coreRole,
  name: roleIdentity(role).name,
})))

// The Git-QA specialists are real runtime rows, not a second pool of model
// seats. Their stable keys keep their skills and evidence attached when the
// execution model changes. They are created only for the optional pipeline.
export const GIT_QA_TEAM = Object.freeze([
  { key: 'git-qa-scout', role: 'git-scout', name: 'Git-Scout' },
  { key: 'git-qa-rebaser', role: 'git-rebaser', name: 'Git-Rebaser' },
  { key: 'git-qa-conflict', role: 'git-conflict-thinker', name: 'Konfliktplaner' },
  { key: 'git-qa-integrator', role: 'git-integrator', name: 'Git-Integrator' },
])

function gitQaAgent(spec) {
  let row = get('SELECT * FROM agents WHERE agent_key = ?', spec.key)
  if (!row) {
    const route = spawnRoute(spec.role)
    const agent = insertAgent(spec.role, 'main', route.model, route.provider, {
      agentKey: spec.key, team: 'gitqa',
    })
    row = get('SELECT * FROM agents WHERE id = ?', agent.id)
  }
  const route = row.model && row.provider ? null : spawnRoute(spec.role)
  run(
    `UPDATE agents
     SET role = ?, team = 'gitqa', state = 'active', retired_at = NULL,
         model = COALESCE(model, ?), provider = COALESCE(provider, ?), updated_at = ?
     WHERE id = ?`,
    spec.role, route?.model || null, route?.provider || null, nowIso(), row.id,
  )
  row = get('SELECT * FROM agents WHERE id = ?', row.id)
  return agentFromRow(row)
}

export function ensureGitQaTeam() {
  return withGlobalStore(() => ensureGitQaTeamInStore())
}

function ensureGitQaTeamInStore() {
  return GIT_QA_TEAM.map((spec) => {
    const agent = gitQaAgent(spec)
    saveAgentStatus(agent, {
      state: 'idle',
      summary: `${spec.name} wartet auf einen Git-QA-Plan.`,
      openTasks: '[]',
      knownIssues: '[]',
      checked: '[]',
      handoff: 'Nur lesen, planen und im isolierten Worktree pruefen.',
    })
    return get('SELECT * FROM agents WHERE agent_key = ?', spec.key) || agent
  }).filter(Boolean)
}

export function isLegacyRole(role) {
  return LEGACY_TEAM.some((entry) => entry.role === String(role || '').trim().toLowerCase())
}

export function legacyAgentByKey(agentKey) {
  const key = String(agentKey || '').trim()
  if (!key) return null
  return get('SELECT * FROM agents WHERE agent_key = ? AND team = ?', key, 'legacy') || null
}

// Einmal beim Start: fehlende Zeilen anlegen, bestehende nie pensionieren.
// Ist kein Modell verfuegbar, bleibt die Identitaet sichtbar blockiert; ein
// Legacy-Job scheitert dann vor dem Modellaufruf statt mit einem stillen
// Textmodell zu laufen.
export function ensureLegacyTeam(owner = 'main') {
  return withGlobalStore(() => ensureLegacyTeamInStore(owner))
}

function ensureLegacyTeamInStore(owner = 'main') {
  const created = []
  for (const spec of LEGACY_TEAM) {
    let row = legacyAgentByKey(spec.key)
    if (!row) {
      const route = spawnRoute(spec.role)
      const agent = insertAgent(spec.role, owner, route.model, route.provider, {
        agentKey: spec.key, team: 'legacy',
      })
      row = get('SELECT * FROM agents WHERE id = ?', agent.id)
      created.push(spec.key)
    }
    const route = row.model && row.provider ? null : spawnRoute(spec.role)
    run(
      `UPDATE agents
       SET role = ?, team = 'legacy', state = 'active', retired_at = NULL,
           model = COALESCE(model, ?), provider = COALESCE(provider, ?),
           updated_at = ?
       WHERE id = ?`,
      spec.role,
      route?.model || null,
      route?.provider || null,
      nowIso(),
      row.id,
    )
    row = get('SELECT * FROM agents WHERE id = ?', row.id)
    const agent = agentFromRow(row)
    const status = get('SELECT state FROM agent_status WHERE agent_id = ?', agent.id)
    if (!agent.model) {
      saveAgentStatus(agent, {
        state: 'blocked',
        summary: 'Kein Ausfuehrungsmodell im Pool; Legacy-Jobs warten auf eine Route.',
        openTasks: '[]',
        knownIssues: JSON.stringify(['Kein Modell fuer diese Rolle']),
        checked: '[]',
        handoff: 'Identitaet bleibt; Jobstart erst mit gueltiger Modellroute.',
      })
    } else if (created.includes(spec.key) || status?.state === 'blocked') {
      saveAgentStatus(agent, {
        state: 'idle',
        summary: `Legacy-Agent ${spec.name} ist dauerhaft registriert.`,
        openTasks: '[]',
        knownIssues: '[]',
        checked: '[]',
        handoff: 'Wartet auf einen spezialisierten Systemauftrag.',
      })
    }
  }
  return LEGACY_TEAM.map((spec) => legacyAgentByKey(spec.key)).filter(Boolean)
}

import { withGlobal as withGlobalStore } from './db.mjs'

export function ensureAgent(role, owner = 'main', exclusive = false) {
  // Agenten sind globaler Bestand — nie im Store eines Workspace-Jobs.
  return withGlobalStore(() => ensureAgentInStore(role, owner, exclusive))
}

function ensureAgentInStore(role, owner = 'main', exclusive = false) {
  if (isLegacyRole(role)) {
    throw Object.assign(new Error(`Legacy-Rolle nur ueber target_agent_key: ${role}`), { code: 'legacy_guard' })
  }
  const qaSpec = GIT_QA_TEAM.find((entry) => entry.role === String(role || '').trim().toLowerCase())
  if (qaSpec) return gitQaAgent(qaSpec)
  const active = role === 'orchestrator'
    ? get(
        `SELECT * FROM agents WHERE role = 'orchestrator' AND state = 'active'
         ORDER BY created_at ASC LIMIT 1`,
      )
    : exclusive
    ? get(
        `SELECT * FROM agents a WHERE a.role = ? AND a.state = 'active'
         AND NOT EXISTS (SELECT 1 FROM jobs_active j WHERE j.agent_id = a.id AND j.state IN ('running', 'waiting'))
         ORDER BY a.jobs ASC, a.created_at ASC LIMIT 1`,
        role,
      )
    : get(
        'SELECT * FROM agents WHERE role = ? AND state = ? ORDER BY jobs ASC, created_at ASC LIMIT 1',
        role,
        'active',
      )
  if (active) {
    // Der Art-Director ist eine feste Vision-Rolle. Liegt inzwischen ein
    // anderes Vision-Modell im Pool, wird der Sitz umgehaengt; ein einmal
    // gewaehltes Textmodell bleibt nicht fuer immer stehen.
    if (role === 'art-director') {
      const next = spawnRoute(role)
      if (next.model && (active.model !== next.model || active.provider !== next.provider)) {
        run('UPDATE agents SET model = ?, provider = ? WHERE id = ?', next.model, next.provider, active.id)
        return agentFromRow({ ...active, model: next.model, provider: next.provider })
      }
    }
    return agentFromRow(active)
  }
  const route = spawnRoute(role)
  const created = insertAgent(role, owner, route.model, route.provider)
  if (role === 'orchestrator') {
    saveAgentStatus(created, {
      state: 'idle',
      summary: 'Persistenter Orchestrator; wartet auf Auftraege.',
      openTasks: '[]',
      knownIssues: '[]',
      checked: '[]',
      handoff: 'Default-Einstieg B: Nutzer spricht nur mit dem Orchestrator.',
    })
  }
  return created
}

export function insertAgent(role, owner = 'main', model = null, provider = null, options = {}) {
  return withGlobalStore(() => insertAgentInStore(role, owner, model, provider, options))
}

function insertAgentInStore(role, owner = 'main', model = null, provider = null, { agentKey = null, team = 'project' } = {}) {
  const at = nowIso()
  const agent = {
    id: newId('agent'),
    agentKey,
    team,
    role,
    owner,
    state: 'active',
    createdAt: at,
    updatedAt: at,
    retiredAt: null,
    jobs: 0,
    tokens: 0,
    model,
    provider,
  }
  run(
    `INSERT INTO agents(id, agent_key, team, role, owner, state, created_at, updated_at, model, provider)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    agent.id,
    agentKey,
    team,
    role,
    owner,
    'active',
    at,
    at,
    model,
    provider,
  )
  return agent
}

export function agentsList() {
  const agents = all('SELECT * FROM agents ORDER BY created_at ASC, rowid ASC').map((row) => ({
    ...agentFromRow(row),
    status: agentStatusFromRow(get('SELECT * FROM agent_status WHERE agent_id = ?', row.id)),
  }))
  return {
    agents,
    aktiv: agents.filter((a) => a.state === 'active').length,
    // Historie heisst pensioniert, nicht "nicht gerade aktiv". `idle`-Agenten
    // sind lebendig und gehoeren nicht in den Ruhestand.
    historie: agents.filter((a) => a.state === 'retired').length,
  }
}

// Agent-Swap: neue Instanz uebernimmt die Rolle, die alte bleibt in der Historie.
export async function spawnAgentIn({ role, owner = 'main', parallel = false } = {}, dynamicRoles = {}) {
  const name = String(role || '').trim().toLowerCase()
  if (isLegacyRole(name)) {
    throw Object.assign(new Error(`Legacy-Agenten werden nicht geswappt: ${name}`), { code: 'legacy_guard' })
  }
  const known = await listRoles(dynamicRoles)
  if (!known.includes(name)) {
    throw Object.assign(new Error(`Rolle unbekannt: ${name}`), { code: 'unknown_role' })
  }
  // Der Orchestrator ist die persistente Verbindung zwischen Nutzer und
  // Schwarm. Mehrere aktive Instanzen wuerden genau diese Verbindung spalten.
  if (name === 'orchestrator') parallel = false
  const retired = []
  const agent = tx(() => {
    if (!parallel) {
      const alte = all('SELECT * FROM agents WHERE role = ? AND state = ?', name, 'active')
      for (const prev of alte) {
        run('UPDATE agents SET state = ?, retired_at = ? WHERE id = ?', 'retired', nowIso(), prev.id)
        saveAgentStatus(agentFromRow(prev), {
          state: 'retired',
          summary: 'Durch Agent-Swap pensioniert',
          openTasks: '[]',
          knownIssues: '[]',
          checked: '[]',
          handoff: 'Nicht mehr aktiv; Instanz nur noch Historie.',
        })
        retired.push(prev.id)
        emitEvent('agent.retired', { agentId: prev.id, role: name, grund: 'swap' })
      }
    }
    const route = spawnRoute(name)
    const created = insertAgent(name, owner, route.model, route.provider)
    saveAgentStatus(created, {
      state: 'idle',
      summary: `Instanz gespawnt (${owner})`,
      openTasks: '[]',
      knownIssues: '[]',
      checked: '[]',
      handoff: 'Neu; noch kein Job.',
    })
    emitEvent('agent.spawn', {
      agentId: created.id,
      role: name,
      owner,
      parallel,
      model: created.model,
      provider: created.provider,
      vorgaenger: retired.join(',') || null,
    })
    // Ein Agent-Swap ist ein Routing-Wechsel: die Instanz wechselt die Halle.
    emitEvent('routing.agent_spawn', {
      agentId: created.id,
      role: name,
      owner,
      model: created.model,
      provider: created.provider,
    })
    return created
  })
  return agent
}

export async function retireAgentIn(id) {
  const row = get('SELECT * FROM agents WHERE id = ?', id)
  if (!row) throw Object.assign(new Error('Agent unbekannt'), { code: 'not_found' })
  if (row.team === 'legacy') {
    throw Object.assign(new Error('Legacy-Agenten koennen nicht pensioniert werden'), { code: 'legacy_guard' })
  }
  if (row.state === 'retired') return agentFromRow(row)
  run('UPDATE agents SET state = ?, retired_at = ? WHERE id = ?', 'retired', nowIso(), id)
  saveAgentStatus(agentFromRow(row), {
    state: 'retired',
    summary: 'Instanz pensioniert',
    openTasks: '[]',
    knownIssues: '[]',
    checked: '[]',
    handoff: 'Nicht mehr aktiv; Status bleibt fuer den naechsten Agenten lesbar.',
  })
  await trace('agent.retired', { agentId: id, role: row.role, grund: 'manuell' })
  await trace('routing.agent_retired', { agentId: id, role: row.role })
  return agentFromRow(get('SELECT * FROM agents WHERE id = ?', id))
}
