// Skill `cross-source-synthesis` als Skript: Widersprueche bleiben stehen,
// Quellen bleiben zugeordnet, Mehrheit ist kein Wahrheitsbeweis.
import { asText, result, section, sections, tableRows, violation } from './_shared.mjs'

export const meta = {
  id: 'cross-source-synthesis',
  file: 'factory/skill/cross-source-synthesis.md',
  purpose: 'Mehrere Quellen zu einem Bild fuehren, ohne Belegstaerke zu verwischen.',
  roles: ['synthesize', 'department-manager'],
}

const STATUS = ['complete', 'partial', 'blocked']

export function run(input = {}) {
  const text = asText(input)
  const out = []
  const map = sections(text)
  const status = (section(map, 'Status').split(/\r?\n/)[0] || '').trim().replace(/`/g, '')
  if (!STATUS.includes(status)) out.push(violation('cross-source-synthesis', 'status', `Status ${status || '(leer)'}`))
  if (!section(map, 'Gemeinsames Ergebnis').trim()) {
    out.push(violation('cross-source-synthesis', 'result', 'Gemeinsames Ergebnis fehlt'))
  }
  const insights = String(section(map, 'Zusammengeführte Erkenntnisse', 'Zusammengefuehrte Erkenntnisse'))
    .split(/\r?\n/).filter((line) => line.trim().startsWith('-'))
  for (const [index, line] of insights.entries()) {
    if (!/[—–-]\s*\S+/.test(line.replace(/^-\s*/, ''))) {
      out.push(violation('cross-source-synthesis', 'insight_source', `Erkenntnis ${index + 1} ohne Ursprungsquelle`))
    }
  }
  if (!insights.length && status !== 'blocked') {
    out.push(violation('cross-source-synthesis', 'insights', 'keine zusammengefuehrte Erkenntnis'))
  }
  const conflicts = tableRows(section(map, 'Widersprüche', 'Widersprueche'))
  for (const [index, row] of conflicts.entries()) {
    const where = `widerspruch[${index + 1}]`
    if (!String(row['quelle a'] || '').trim() || !String(row['quelle b'] || '').trim()) {
      out.push(violation('cross-source-synthesis', 'conflict_sides', where))
    }
    if (!String(row.bewertung || '').trim()) out.push(violation('cross-source-synthesis', 'conflict_rating', where))
  }
  const register = String(section(map, 'Quellenregister')).split(/\r?\n/).filter((line) => line.trim().startsWith('-'))
  if (!register.length) out.push(violation('cross-source-synthesis', 'register', 'Quellenregister fehlt'))
  const sourceIds = new Set(register.map((line) => (line.match(/^-\s*([^—–]+)/) || [])[1]?.trim()).filter(Boolean))
  if (conflicts.length && sourceIds.size < 2) {
    out.push(violation('cross-source-synthesis', 'register_sources', `Widerspruch mit ${sourceIds.size} Quelle(n)`))
  }
  if (/\b(mehrheit|mehrheitsentscheid|majority)\b[^.\n]*\b(wahr|richtig|korrekt|beweis)\b/i.test(text)) {
    out.push(violation('cross-source-synthesis', 'majority_truth', 'Mehrheit als Wahrheitsbeweis'))
  }
  if (!section(map, 'Nicht aufgelöste Fragen', 'Nicht aufgeloeste Fragen').trim()) {
    out.push(violation('cross-source-synthesis', 'open', 'offene Fragen fehlen (oder "keine")'))
  }
  return result('cross-source-synthesis', {
    status,
    insights: insights.length,
    conflicts: conflicts.length,
    sources: register.length,
  }, out)
}
