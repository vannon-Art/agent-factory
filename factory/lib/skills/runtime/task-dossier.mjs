// Skill `task-dossier` als Skript: ein direkt ausfuehrbares Arbeitspaket mit
// beobachtbarer Abnahme und einer konkreten ersten Handlung.
import { asText, result, section, sections, violation } from './_shared.mjs'

export const meta = {
  id: 'task-dossier',
  file: 'factory/skill/task-dossier.md',
  purpose: 'Ausfuehrbares Arbeitspaket: Ziel, Ist-Zustand, Umsetzung, Abnahme.',
  roles: ['planner', 'harden', 'department-manager', 'atomizer'],
}

const STATUS = ['ready', 'ready_with_notes', 'blocked']

export function run(input = {}) {
  const text = asText(input)
  const out = []
  const title = (text.match(/^#\s+Arbeitspaket:\s*(.+)$/m) || [])[1]
  if (!title || !title.trim()) out.push(violation('task-dossier', 'title', 'Titel "Arbeitspaket: ..." fehlt'))
  const map = sections(text)
  const status = (section(map, 'Status').split(/\r?\n/)[0] || '').trim().replace(/`/g, '')
  if (!STATUS.includes(status)) out.push(violation('task-dossier', 'status', `Status ${status || '(leer)'}`))
  const task = section(map, 'Auftrag')
  for (const field of ['Ziel', 'Warum', 'Gewünschtes Ergebnis']) {
    const pattern = new RegExp(`${field.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*:\\s*\\S`, 'i')
    const alt = field === 'Gewünschtes Ergebnis' ? /Gew(ü|ue)nschtes Ergebnis\s*:\s*\S/i : pattern
    if (!pattern.test(task) && !alt.test(task)) {
      out.push(violation('task-dossier', 'auftrag', `Feld ${field} fehlt`))
    }
  }
  const state = String(section(map, 'Verifizierter Ausgangszustand'))
    .split(/\r?\n/).filter((line) => line.trim().startsWith('-'))
  if (!state.length && status !== 'blocked') {
    out.push(violation('task-dossier', 'state', 'verifizierter Ausgangszustand fehlt'))
  }
  for (const [index, line] of state.entries()) {
    if (!/[\w./-]+\.\w+(?::\d+)?|beleg|evidenz/i.test(line)) {
      out.push(violation('task-dossier', 'state_evidence', `Ausgangszustand ${index + 1} ohne Beleg`))
    }
  }
  const steps = String(section(map, 'Umsetzung')).split(/\r?\n/).filter((line) => /^\d+[.)]\s+/.test(line.trim()))
  if (!steps.length && status !== 'blocked') out.push(violation('task-dossier', 'steps', 'keine numerierten Schritte'))
  const acceptance = String(section(map, 'Abnahme')).split(/\r?\n/).filter((line) => /^\s*-\s*\[[ xX]\]/.test(line))
  if (!acceptance.length && status !== 'blocked') {
    out.push(violation('task-dossier', 'acceptance', 'keine Checkbox-Abnahme'))
  }
  for (const [index, line] of acceptance.entries()) {
    if (!/[—–-]\s*\S+/.test(line)) {
      out.push(violation('task-dossier', 'acceptance_verification', `Abnahme ${index + 1} ohne Verifikation`))
    }
  }
  if (!section(map, 'Erste Handlung für den Main Agent', 'Erste Handlung fuer den Main Agent').trim()
    && status !== 'blocked') {
    out.push(violation('task-dossier', 'first_action', 'erste Handlung fehlt'))
  }
  if (!section(map, 'Nicht-Ziele').trim()) out.push(violation('task-dossier', 'non_goals', 'Nicht-Ziele fehlen'))
  return result('task-dossier', {
    status,
    title: title?.trim() || '',
    steps: steps.length,
    acceptance: acceptance.length,
  }, out)
}
