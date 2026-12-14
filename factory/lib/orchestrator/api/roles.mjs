// Rollen-API: Liste, Rollen-Swap zur Laufzeit und Modus je Rolle. Der
// dynamische Katalog lebt im Orchestrator-Zustand und in `role_extra`.
import { all, run, tx } from '../../db.mjs'
import { nowIso } from '../../store.mjs'
import { trace } from '../../trace.mjs'
import { emitEvent } from '../../events/emit.mjs'
import { agentFromRow } from '../../records.mjs'
import { saveAgentStatus } from '../../agent-state.mjs'
import { loadRole, listRoles, roleTemplate } from '../../roles.mjs'
import { apiState } from './state.mjs'

export async function rolesList() {
  return { roles: await listRoles(apiState().dynamicRoles), dynamic: Object.keys(apiState().dynamicRoles) }
}

// Rollen-Swap zur Laufzeit: kein Eingriff in .agents_factory/roles, nur Overlay in der Datenbank.
export async function registerRole({ role, prompt, from } = {}) {
  const state = apiState()
  const name = String(role || '').trim().toLowerCase()
  if (!/^[a-z0-9][a-z0-9-]{1,31}$/.test(name)) {
    throw Object.assign(new Error('Rollenname: 2-32 Zeichen, a-z, 0-9, Bindestrich'), { code: 'bad_request' })
  }
  // `host` gehoert dem optionalen IDE-Adapter und darf keine Daemon-Rolle
  // werden; sonst liesse sich die Schreibgrenze ueber einen Rollennamen oeffnen.
  if (['host', 'system', 'main'].includes(name)) {
    throw Object.assign(new Error(`Rollenname ist reserviert: ${name}`), { code: 'bad_request' })
  }
  const existing = await listRoles(state.dynamicRoles)
  if (existing.includes(name)) {
    throw Object.assign(new Error(`Rolle existiert bereits: ${name}`), { code: 'conflict' })
  }

  const kopf = `Du bist die Rolle "${name}". Der CONTRACT-Block MUSS role: "${name}" tragen.`
  let text = String(prompt || '').trim()
  if (!text && from) {
    const base = await loadRole(from, 'normal', state.dynamicRoles)
    // Beispiele der Vorlage tragen deren Rollennamen — sonst liefert der Agent den falschen Contract.
    const umgeschrieben = base.text.replaceAll(`role="${from}"`, `role="${name}"`)
    text = `${kopf}\nAbgeleitet aus der Rolle "${from}".\n\n${umgeschrieben}`
  }
  if (!text) text = `${kopf}\n\n${roleTemplate(name)}`

  state.dynamicRoles[name] = text
  tx(() => {
    run('INSERT INTO role_extra(role, prompt, created_at) VALUES (?, ?, ?)', name, text, nowIso())
  })
  await trace('role.added', { role: name, von: from || null, zeichen: text.length })
  // Rollenwechsel sind eine Routing-Entscheidung: die neue Rolle wird in die
  // Hallen geroutet, nicht nur in der Datenbank notiert.
  await trace('routing.role_switch', { role: name, action: 'add', von: from || null })
  return { role: name, dynamic: true, zeichen: text.length }
}

export async function removeRole(role) {
  const state = apiState()
  if (!state.dynamicRoles[role]) {
    throw Object.assign(new Error('Nur dynamisch eingewechselte Rollen sind entfernbar'), { code: 'bad_request' })
  }
  delete state.dynamicRoles[role]
  tx(() => {
    run('DELETE FROM role_extra WHERE role = ?', role)
    // Zugehoerige Agenten nicht verwaisen lassen: sie bleiben als Historie, aber inaktiv.
    for (const agent of all('SELECT * FROM agents WHERE role = ? AND state = ?', role, 'active')) {
      run('UPDATE agents SET state = ?, retired_at = ? WHERE id = ?', 'retired', nowIso(), agent.id)
      saveAgentStatus(agentFromRow(agent), {
        state: 'retired',
        summary: 'Rolle entfernt',
        openTasks: '[]',
        knownIssues: '[]',
        checked: '[]',
        handoff: 'Rolle existiert nicht mehr.',
      })
      emitEvent('agent.retired', { agentId: agent.id, role, grund: 'role_removed' })
    }
    emitEvent('role.removed', { role })
  })
  await trace('routing.role_switch', { role, action: 'remove' })
  return { role, entfernt: true }
}

export async function setRoleMode(role, mode) {
  const state = apiState()
  if (!['normal', 'strict', 'loose'].includes(mode)) {
    throw Object.assign(new Error('Modus muss normal, strict oder loose sein'), { code: 'bad_request' })
  }
  state.roleModes[role] = mode
  tx(() => {
    run(
      `INSERT INTO role_modes(role, mode) VALUES (?, ?)
       ON CONFLICT(role) DO UPDATE SET mode = excluded.mode`,
      role,
      mode,
    )
  })
  await trace('orchestrator.adjust', { role, art: 'role_mode', nach: mode, grund: 'manuell' })
  await trace('routing.role_mode', { role, mode })
  return { role, mode }
}
