// Skill `unified-diff` als Skript: ein kohaerenter Patch, kein Dateidump.
// Prueft Ergebnis-Status, Dateiheader, Hunk-Kopf und die Pflichtabschnitte.
import {
  asText, isPlaceholderPath, isRelativePath, result, section, sections, violation,
} from './_shared.mjs'

export const meta = {
  id: 'unified-diff',
  file: 'factory/skill/unified-diff.md',
  purpose: 'Ein minimaler Unified-Diff mit Begruendung und gezielter Verifikation.',
  roles: ['editor', 'git-integrator'],
}

const RESULTS = ['diff_proposed', 'no_change_needed', 'blocked']

export function run(input = {}) {
  const text = asText(input)
  const out = []
  const map = sections(text)
  const statusLine = (section(map, 'Ergebnis') || '').split(/\r?\n/)[0] || ''
  const status = (statusLine.match(/diff_proposed|no_change_needed|blocked/) || [''])[0]
  if (!RESULTS.includes(status)) {
    out.push(violation('unified-diff', 'result', `Ergebnis ${statusLine || '(leer)'} ungueltig`))
  }
  const diffBody = section(map, 'Unified Diff')
  const fenced = diffBody.match(/```diff\s*([\s\S]*?)```/i)
  const diff = fenced ? fenced[1] : diffBody.replace(/```\s*/g, '').trim()
  const files = [...new Set([...diff.matchAll(/^\+\+\+\s+b\/(.+)$/gm)].map((match) => match[1].trim()))]
  const hunks = [...diff.matchAll(/^@@\s+-(\d+)(?:,(\d+))?\s+\+(\d+)(?:,(\d+))?\s+@@/gm)]
    .map((match) => ({
      oldStart: Number(match[1]),
      oldLines: match[2] === undefined ? 1 : Number(match[2]),
      newStart: Number(match[3]),
      newLines: match[4] === undefined ? 1 : Number(match[4]),
    }))
  if (status === 'diff_proposed') {
    if (!diff.trim()) out.push(violation('unified-diff', 'diff_missing', 'diff_proposed ohne Diff'))
    if (!files.length) out.push(violation('unified-diff', 'file_header', 'kein +++ b/<pfad>'))
    if (!hunks.length) out.push(violation('unified-diff', 'hunk_header', 'kein @@-Hunk'))
    for (const file of files) {
      if (!isRelativePath(file) || isPlaceholderPath(file)) {
        out.push(violation('unified-diff', 'path', file))
      }
      if (typeof input.isDir === 'function' && input.isDir(file)) {
        out.push(violation('unified-diff', 'directory', file))
      }
    }
    // Ein Dateidump hat viele +/- Zeilen und keinen Hunk-Kopf.
    if (diff.split(/\r?\n/).length > 400 && !hunks.length) {
      out.push(violation('unified-diff', 'full_file', 'Diff sieht wie ein Dateidump aus'))
    }
    if (!section(map, 'Hunk-Begründungen', 'Hunk-Begruendungen')) {
      out.push(violation('unified-diff', 'hunk_reasons', 'Hunk-Begruendungen fehlen'))
    }
    if (!section(map, 'Verifikation nach Anwendung')) {
      out.push(violation('unified-diff', 'verification', 'Verifikation nach Anwendung fehlt'))
    }
  }
  if (status === 'no_change_needed' && diff.trim()) {
    out.push(violation('unified-diff', 'unexpected_diff', 'no_change_needed mit Diff'))
  }
  if (status === 'blocked' && !String(section(map, 'Blocker / Annahmen')).trim()) {
    out.push(violation('unified-diff', 'blocker', 'blocked ohne benannten Blocker'))
  }
  if (!new RegExp(`\\b${status || 'blocked'}\\b`).test(text)) {
    out.push(violation('unified-diff', 'status_body', 'Ergebnis steht nicht im Text'))
  }
  return result('unified-diff', {
    status: status || null,
    files,
    hunks,
    blocked: status === 'blocked',
  }, out)
}
