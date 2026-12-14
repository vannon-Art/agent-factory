// Skill `search-hits` als Skript: ein Treffer braucht Pfad, echte Zeile und
// Kontext. Eine Zeilennummer ohne gelesenen Inhalt ist ein Befund.
import {
  asText, isPlaceholderPath, isPositiveInt, isRelativePath,
  parseJsonOutput, result, violation,
} from './_shared.mjs'

export const meta = {
  id: 'search-hits',
  file: 'factory/skill/search-hits.md',
  purpose: 'Suchtreffer mit Pfad, Zeilenbereich, Treffer und Originalkontext.',
  roles: ['code-searcher', 'code-researcher'],
}

export const MAX_HITS = 100

export function run(input = {}) {
  const out = []
  const { value, error } = parseJsonOutput(asText(input))
  if (error) {
    return result('search-hits', { status: 'invalid_output', query: '', hits: [], truncated: false, warnings: [error] },
      [violation('search-hits', 'json', error)])
  }
  if (!['complete', 'partial', 'blocked'].includes(value.status)) {
    out.push(violation('search-hits', 'status', `status ${value.status || '(leer)'} ungueltig`))
  }
  if (typeof value.query !== 'string') out.push(violation('search-hits', 'query', 'query fehlt'))
  const hits = Array.isArray(value.hits) ? value.hits : null
  if (!hits) {
    out.push(violation('search-hits', 'hits', 'hits fehlt oder ist kein Array'))
    return result('search-hits', { status: value.status || null, query: value.query || '', hits: [], truncated: false, warnings: [] }, out)
  }
  const verified = []
  for (const [index, hit] of hits.entries()) {
    const where = `hits[${index}]`
    const path = String(hit?.path || '').trim()
    if (!path) { out.push(violation('search-hits', 'path', where)); continue }
    if (!isRelativePath(path) || isPlaceholderPath(path)) {
      out.push(violation('search-hits', 'path_form', `${where}: ${path}`))
      continue
    }
    if (!isPositiveInt(hit?.line_start)) {
      out.push(violation('search-hits', 'line_start', `${where}: ${hit?.line_start}`))
      continue
    }
    const end = hit?.line_end === undefined ? hit.line_start : hit.line_end
    if (!isPositiveInt(end) || Number(end) < Number(hit.line_start)) {
      out.push(violation('search-hits', 'line_end', `${where}: ${end}`))
      continue
    }
    if (typeof hit?.match !== 'string' || !hit.match.trim()) {
      out.push(violation('search-hits', 'match', where))
      continue
    }
    if (typeof hit?.context !== 'string' || !hit.context.trim()) {
      out.push(violation('search-hits', 'context', where))
      continue
    }
    if (input.lineCount && typeof input.lineCount === 'function') {
      const count = Number(input.lineCount(path))
      if (count > 0 && Number(end) > count) {
        out.push(violation('search-hits', 'line_out_of_range', `${where}: ${end} > ${count}`))
        continue
      }
    }
    verified.push({ ...hit, line_end: Number(end) })
  }
  const truncated = verified.length > MAX_HITS || value.truncated === true
  if (verified.length > MAX_HITS) {
    out.push(violation('search-hits', 'over_limit', `${verified.length} Treffer, Grenze ${MAX_HITS}`))
  }
  return result('search-hits', {
    status: value.status || null,
    query: value.query || '',
    hits: verified.slice(0, MAX_HITS),
    truncated,
    warnings: Array.isArray(value.warnings) ? value.warnings : [],
  }, out)
}
