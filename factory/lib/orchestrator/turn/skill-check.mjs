// Die 19 Markdown-Skills sind Pruefregeln, nicht nur Prompt-Text. Hier laufen
// ihre Skripte gegen die echte Ausgabe des Turns.
//
// Eigene Datei, weil `finish.mjs` die Reihenfolge haelt. Ohne Skripte bleibt der
// Turn unveraendert; ein Skriptfehler ist sichtbar, aber er kippt den Job nicht.
import { trace } from '../../trace.mjs'

export async function checkTurnSkills(turn) {
  const refs = Array.isArray(turn.roleDef?.skills) ? turn.roleDef.skills : []
  if (!refs.length) return null
  try {
    const { runSkillSet } = await import('../../skills/runtime/index.mjs')
    const result = runSkillSet(refs, {
      text: String(turn.result?.content || ''),
      contract: turn.contract || null,
      role: turn.job.role,
      task: String(turn.job.task || ''),
      checkedRoles: Array.isArray(turn.contract?.board?.checked) ? turn.contract.board.checked : [],
    })
    if (!result.ok) {
      await trace('skill.violations', {
        jobId: turn.job.id,
        role: turn.job.role,
        count: result.violations.length,
        violations: result.violations.slice(0, 20),
      })
    }
    return result
  } catch (error) {
    await trace('skill.runtime_error', { jobId: turn.job.id, role: turn.job.role, fehler: error.message })
    return null
  }
}
