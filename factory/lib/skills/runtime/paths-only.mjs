// Skill `paths-only` als Skript: die Pfadliste ist eine Liste, keine Prosa.
// Prueft Form, Relative, Platzhalter, Duplikate und — wenn ein Pruefer
// uebergeben wird — die Existenz. Existenz wird nicht geraten.
import {
  asText, isPlaceholderPath, isRelativePath, parseJsonOutput,
  result, violation,
} from './_shared.mjs'

export const meta = {
  id: 'paths-only',
  file: 'factory/skill/paths-only.md',
  purpose: 'Nur verifizierte, relative Dateipfade; keine Prosa, keine Platzhalter.',
  roles: ['file-picker', 'code-searcher', 'code-researcher'],
}

export const MAX_PATHS = 50

export function run(input = {}) {
  const out = []
  const { value, error } = parseJsonOutput(asText(input))
  if (error) return result('paths-only', { status: 'invalid_output', paths: [], truncated: false, warnings: [error] },
    [violation('paths-only', 'json', error)])
  if (!['complete', 'partial'].includes(value.status)) {
    out.push(violation('paths-only', 'status', `status ${value.status || '(leer)'} ist nicht complete/partial`))
  }
  if (!Array.isArray(value.paths)) {
    out.push(violation('paths-only', 'paths', 'paths fehlt oder ist kein Array'))
    return result('paths-only', { status: value.status || null, paths: [], truncated: false, warnings: [] }, out)
  }
  const seen = new Set()
  const kept = []
  for (const entry of value.paths) {
    const path = String(entry || '').trim()
    if (!path) { out.push(violation('paths-only', 'empty_path', 'leerer Eintrag')); continue }
    if (!isRelativePath(path)) { out.push(violation('paths-only', 'absolute_path', path)); continue }
    if (isPlaceholderPath(path)) { out.push(violation('paths-only', 'placeholder', path)); continue }
    if (seen.has(path)) { out.push(violation('paths-only', 'duplicate', path)); continue }
    if (typeof input.isDir === 'function' && input.isDir(path)) {
      out.push(violation('paths-only', 'directory', path))
      continue
    }
    if (typeof input.exists === 'function' && !input.exists(path)) {
      out.push(violation('paths-only', 'missing', path))
      continue
    }
    seen.add(path)
    kept.push(path)
  }
  const max = Number(input.max) > 0 ? Number(input.max) : MAX_PATHS
  const truncated = kept.length > max || value.truncated === true
  if (kept.length > max) {
    out.push(violation('paths-only', 'over_limit', `${kept.length} Pfade, Grenze ${max}`))
  }
  return result('paths-only', {
    status: value.status || null,
    paths: kept.slice(0, max),
    truncated,
    warnings: Array.isArray(value.warnings) ? value.warnings : [],
  }, out)
}
