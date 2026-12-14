// Skill `evidence-report` als Skript: jede tragende Aussage hat Quelle und
// Belegart. Dokumentation ist kein Laufzeitbeweis, das wird benannt.
import { asText, isEvidenceRef, result, section, sections, violation } from './_shared.mjs'

export const meta = {
  id: 'evidence-report',
  file: 'factory/skill/evidence-report.md',
  purpose: 'Antwort mit belegten Aussagen, Schlussfolgerungen und offenen Luecken.',
  roles: ['code-researcher', 'crosscheck', 'synthesize'],
}

const STATUS = ['complete', 'partial', 'blocked']
const KINDS = ['quelltext', 'offizielle dokumentation', 'dokumentation', 'test', 'laufzeitbeobachtung']
const CONFIDENCE = ['hoch', 'mittel', 'niedrig']

export function run(input = {}) {
  const text = asText(input)
  const out = []
  const map = sections(text)
  const status = (section(map, 'Status').split(/\r?\n/)[0] || '').trim().replace(/`/g, '')
  if (!STATUS.includes(status)) out.push(violation('evidence-report', 'status', `Status ${status || '(leer)'}`))
  if (!section(map, 'Antwort').trim()) out.push(violation('evidence-report', 'answer', 'Antwort fehlt'))
  const claimsBody = section(map, 'Belegt')
  const claims = []
  const blocks = String(claimsBody).split(/\n(?=-\s*\*\*Aussage:)/i).filter((entry) => /Aussage:/i.test(entry))
  for (const [index, block] of blocks.entries()) {
    const where = `belegt[${index + 1}]`
    const source = (block.match(/\*\*Quelle:\*\*\s*`?([^`\n]+)`?/i) || [])[1] || ''
    const kind = ((block.match(/\*\*Belegart:\*\*\s*([^\n]+)/i) || [])[1] || '').trim().toLowerCase()
    if (!source.trim()) {
      out.push(violation('evidence-report', 'source', where))
    } else if (!isEvidenceRef(source.trim())) {
      out.push(violation('evidence-report', 'source_form', `${where}: ${source.trim()}`))
    }
    if (!KINDS.includes(kind)) out.push(violation('evidence-report', 'belegart', `${where}: ${kind || '(leer)'}`))
    claims.push({ source: source.trim(), kind })
  }
  if (!claims.length && status !== 'blocked') {
    out.push(violation('evidence-report', 'no_claims', 'keine belegte Aussage'))
  }
  const conclusionsBody = section(map, 'Schlussfolgerungen')
  const conclusions = String(conclusionsBody).split(/\n(?=-\s*\*\*Schlussfolgerung:)/i).filter((entry) => /Schlussfolgerung:/i.test(entry))
  for (const [index, block] of conclusions.entries()) {
    const where = `schluss[${index + 1}]`
    if (!/\*\*Grundlage:\*\*/i.test(block)) out.push(violation('evidence-report', 'basis', where))
    const confidence = ((block.match(/\*\*Sicherheit:\*\*\s*([^\n]+)/i) || [])[1] || '').trim().toLowerCase()
    if (!CONFIDENCE.includes(confidence)) out.push(violation('evidence-report', 'confidence', `${where}: ${confidence || '(leer)'}`))
  }
  if (!section(map, 'Widersprüche', 'Widersprueche').trim()) {
    out.push(violation('evidence-report', 'contradictions', 'Widersprueche fehlen (oder "Keine festgestellt")'))
  }
  if (!section(map, 'Nicht geprüft / Lücken', 'Nicht geprueft / Luecken').trim()) {
    out.push(violation('evidence-report', 'gaps', 'Luecken fehlen'))
  }
  if (/\b(behoben|repariert|geaendert|geändert)\b/i.test(text) && input.readOnly !== false) {
    out.push(violation('evidence-report', 'repaired', 'Bericht behauptet eine Aenderung'))
  }
  return result('evidence-report', { status, claims, conclusions: conclusions.length }, out)
}
