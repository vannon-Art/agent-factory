// Skill `context-map` als Skript: aufgabenbezogene Karte statt Repo-Tour.
// Jede technische Aussage braucht eine Fundstelle oder ein ausdrueckliches
// "ungeprueft".
import {
  asText, containsEvidenceRef, isRelativePath, result, section, sections, tableRows, violation,
} from './_shared.mjs'

export const meta = {
  id: 'context-map',
  file: 'factory/skill/context-map.md',
  purpose: 'Dateikarte, bindende Fakten und Luecken fuer eine konkrete Aufgabe.',
  roles: ['kontext', 'harvest', 'code-researcher'],
}

const STATUS = ['complete', 'partial', 'blocked']
const RELEVANCE = ['direkt', 'indirekt']

export function run(input = {}) {
  const text = asText(input)
  const out = []
  const map = sections(text)
  const status = (section(map, 'Status').split(/\r?\n/)[0] || '').trim().replace(/`/g, '')
  if (!STATUS.includes(status)) out.push(violation('context-map', 'status', `Status ${status || '(leer)'}`))
  if (!section(map, 'Aufgabenbezug').trim()) out.push(violation('context-map', 'task', 'Aufgabenbezug fehlt'))
  const rows = tableRows(section(map, 'Dateikarte'))
  const files = []
  if (!rows.length) out.push(violation('context-map', 'map', 'Dateikarte fehlt oder ist leer'))
  for (const [index, row] of rows.entries()) {
    const where = `dateikarte[${index + 1}]`
    const path = String(row.datei || '').replace(/`/g, '').trim()
    if (!path || !isRelativePath(path)) out.push(violation('context-map', 'path', `${where}: ${path || '(leer)'}`))
    if (!String(row.zweck || '').trim()) out.push(violation('context-map', 'purpose', where))
    if (!RELEVANCE.includes(String(row.relevanz || '').toLowerCase())) {
      out.push(violation('context-map', 'relevance', `${where}: ${row.relevanz || '(leer)'}`))
    }
    files.push(path)
  }
  const factsBody = section(map, 'Bindende Verträge und Fakten', 'Bindende Vertraege und Fakten')
  const facts = String(factsBody).split(/\r?\n/).filter((line) => line.trim().startsWith('-'))
  for (const [index, line] of facts.entries()) {
    const body = line.replace(/^-\s*/, '')
    if (!containsEvidenceRef(body) && !/ungeprueft|unverified|ohne Fundstelle/i.test(body)) {
      out.push(violation('context-map', 'fact_source', `Fakt ${index + 1} ohne Fundstelle`))
    }
  }
  if (!facts.length && status !== 'blocked') out.push(violation('context-map', 'facts', 'keine bindenden Fakten'))
  if (!section(map, 'Abhängigkeiten und Datenfluss', 'Abhaengigkeiten und Datenfluss').trim()) {
    out.push(violation('context-map', 'deps', 'Abhaengigkeiten fehlen'))
  }
  if (!section(map, 'Tests und vorhandene Verifikation').trim()) {
    out.push(violation('context-map', 'tests', 'Verifikation fehlt'))
  }
  if (!section(map, 'Nicht geprüft / offene Lücken', 'Nicht geprueft / offene Luecken').trim()) {
    out.push(violation('context-map', 'gaps', 'Luecken fehlen'))
  }
  if (/\b(geändert|geaendert|repariert)\b/i.test(text)) out.push(violation('context-map', 'changed', 'Karte behauptet eine Aenderung'))
  return result('context-map', { status, files, facts: facts.length }, out)
}
