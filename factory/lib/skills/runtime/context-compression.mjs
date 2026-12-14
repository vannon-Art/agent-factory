// Skill `context-compression` als Skript: verdichten, nicht wegwerfen. Der
// Evidence-Index bleibt, Widersprueche bleiben, kein Tokenziel als Zwang.
import { asText, result, section, sections, violation } from './_shared.mjs'

export const meta = {
  id: 'context-compression',
  file: 'factory/skill/context-compression.md',
  purpose: 'Verdichteter Kontext mit Randbedingungen, Belegen und Evidence-Index.',
  roles: ['compress', 'distill'],
}

const STATUS = ['complete', 'partial', 'blocked']
const REQUIRED = [
  ['Verdichteter Kontext'],
  ['Harte Randbedingungen'],
  ['Entscheidungen und Begründungen', 'Entscheidungen und Begruendungen'],
  ['Kritische Abhängigkeiten', 'Kritische Abhaengigkeiten'],
  ['Risiken und Widersprüche', 'Risiken und Widersprueche'],
  ['Offene Fragen'],
  ['Evidence-Index'],
  ['Bewusst ausgelassene Details'],
]

export function run(input = {}) {
  const text = asText(input)
  const out = []
  const map = sections(text)
  for (const names of REQUIRED) {
    if (!section(map, ...names).trim()) {
      out.push(violation('context-compression', 'section', `Abschnitt ${names[0]} fehlt`))
    }
  }
  const status = (section(map, 'Status').split(/\r?\n/)[0] || '').trim().replace(/`/g, '')
  if (!STATUS.includes(status)) out.push(violation('context-compression', 'status', `Status ${status || '(leer)'}`))
  const index = String(section(map, 'Evidence-Index')).split(/\r?\n/).filter((line) => line.trim().startsWith('-'))
  if (!index.length) out.push(violation('context-compression', 'evidence_index', 'Evidence-Index ist leer'))
  if (!section(map, 'Verdichteter Kontext').trim()) {
    out.push(violation('context-compression', 'context', 'verdichteter Kontext fehlt'))
  }
  const omitted = section(map, 'Bewusst ausgelassene Details')
  for (const [index2, line] of String(omitted).split(/\r?\n/).filter((line) => line.trim().startsWith('-')).entries()) {
    if (!/[—–-]\s*\S+/.test(line.replace(/^-\s*/, ''))) {
      out.push(violation('context-compression', 'omission_reason', `Auslassung ${index2 + 1} ohne Grund`))
    }
  }
  if (input.original && Number(input.originalBytes) > 0) {
    const bytes = Buffer.byteLength(text, 'utf8')
    if (bytes > Number(input.originalBytes)) {
      out.push(violation('context-compression', 'grew', `${bytes} B > ${input.originalBytes} B Original`))
    }
  }
  return result('context-compression', {
    status,
    evidence: index.length,
    bytes: Buffer.byteLength(text, 'utf8'),
  }, out)
}
