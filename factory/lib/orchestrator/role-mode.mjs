// Rollen-Modus-Anpassung: der einzige Ort, an dem sich der Modus einer Rolle
// aus gueltigen/ungueltigen Contracts verschiebt. Der Zustand kommt als
// Referenz herein (kein Rueckimport in den Orchestrator).
import { run, tx } from '../db.mjs'
import { trace } from '../trace.mjs'

let stateRef = null

export function configureRoleMode(state) {
  stateRef = state
}

export async function adjustRole(role, valid) {
  const state = stateRef
  if (!state) throw new Error('adjustRole: Zustand nicht konfiguriert')
  const prev = state.roleModes[role] || 'normal'
  const s = (state.roleStats[role] ||= { valid: 0, invalid: 0, streakValid: 0, streakInvalid: 0 })
  let next = prev
  if (valid) {
    s.valid += 1
    s.streakValid += 1
    s.streakInvalid = 0
    if (prev === 'strict' && s.streakValid >= 3) next = 'normal'
    else if (prev === 'normal' && s.streakValid >= 5) next = 'loose'
  } else {
    s.invalid += 1
    s.streakInvalid += 1
    s.streakValid = 0
    if (s.streakInvalid >= 2 && prev !== 'strict') next = 'strict'
  }
  if (next !== prev) {
    state.roleModes[role] = next
    tx(() => {
      run(
        `INSERT INTO role_modes(role, mode) VALUES (?, ?)
         ON CONFLICT(role) DO UPDATE SET mode = excluded.mode`,
        role,
        next,
      )
    })
    await trace('orchestrator.adjust', {
      role,
      art: 'role_mode',
      von: prev,
      nach: next,
      grund: valid ? `${s.streakValid} gueltige Contracts in Folge` : `${s.streakInvalid} ungueltige Contracts in Folge`,
    })
  }
}
