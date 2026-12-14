// Skill `acceptance-contract` als Skript: jede Zeile braucht Verifikation,
// erwarteten Nachweis und eine Pass-Regel. `PASS` ohne Lauf ist verboten,
// vage Kriterien sind ein Befund.
import { asText, result, section, sections, tableRows, violation } from './_shared.mjs'

export const meta = {
  id: 'acceptance-contract',
  file: 'factory/skill/acceptance-contract.md',
  purpose: 'Pruefbare Abnahmekriterien mit Verifikation und Nachweis; Status not_run.',
  roles: ['acceptance-planner', 'planner', 'gate'],
}

const VAGUE = /\b(funktioniert richtig|ist performant|laeuft gut|läuft gut|passt schon|soll gehen)\b/i
const PRIORITIES = ['required', 'recommended']
const CLAIMED_PASS = /\b(PASS|bestanden)\b/i

export function run(input = {}) {
  const text = asText(input)
  const out = []
  const map = sections(text)
  const status = (section(map, 'Abnahmestatus').split(/\r?\n/)[0] || '').match(/drafted|final/)?.[0] || ''
  if (!status) out.push(violation('acceptance-contract', 'status', 'Abnahmestatus fehlt'))
  const scope = section(map, 'Abnahmeumfang')
  if (!scope.trim()) out.push(violation('acceptance-contract', 'scope', 'Abnahmeumfang fehlt'))
  const rows = tableRows(section(map, 'Kriterien'))
  const criteria = []
  if (!rows.length) {
    out.push(violation('acceptance-contract', 'criteria', 'keine Kriterienzeilen'))
  }
  for (const [index, row] of rows.entries()) {
    const id = row.id || `row-${index + 1}`
    const where = `${id}`
    if (!/^AC-\d+$/.test(String(row.id || ''))) {
      out.push(violation('acceptance-contract', 'id', `${where}: ID nicht AC-nn`))
    }
    const priority = String(row.priorität || row.prioritaet || '').toLowerCase()
    if (!PRIORITIES.includes(priority)) {
      out.push(violation('acceptance-contract', 'priority', `${where}: ${priority || '(leer)'}`))
    }
    const criterion = String(row.kriterium || '')
    if (!criterion.trim()) out.push(violation('acceptance-contract', 'criterion', where))
    if (VAGUE.test(criterion)) out.push(violation('acceptance-contract', 'vague', `${where}: ${criterion}`))
    if (!String(row.verifikation || '').trim()) out.push(violation('acceptance-contract', 'verification', where))
    if (!String(row['erwarteter nachweis'] || '').trim()) out.push(violation('acceptance-contract', 'evidence', where))
    if (!String(row['pass-regel'] || '').trim()) out.push(violation('acceptance-contract', 'pass_rule', where))
    criteria.push({ id, priority, criterion, verification: row.verifikation, passRule: row['pass-regel'] })
  }
  if (rows.length && !criteria.some((entry) => entry.priority === 'required')) {
    out.push(violation('acceptance-contract', 'required', 'kein required-Kriterium'))
  }
  const verdict = section(map, 'Abnahmeurteil')
  if (!verdict.trim()) out.push(violation('acceptance-contract', 'verdict', 'Abnahmeurteil fehlt'))
  if (CLAIMED_PASS.test(verdict) && !/\bnot_run\b/i.test(verdict)) {
    out.push(violation('acceptance-contract', 'premature_pass', 'Abnahmeurteil behauptet PASS ohne Lauf'))
  }
  if (!/\bnot_run\b/i.test(verdict) && /^drafted/i.test(status)) {
    out.push(violation('acceptance-contract', 'not_run', 'Entwurf ohne not_run im Urteil'))
  }
  return result('acceptance-contract', {
    status: status || null,
    criteria,
    notRun: /\bnot_run\b/i.test(`${status} ${verdict}`),
  }, out)
}
