// Skill `export-inventory` als Skript: nur echte Exports, exakte Namen und
// Signaturen. Eine geratene Signatur ist ein Befund, `null` ist erlaubt.
import {
  asText, isPlaceholderPath, isPositiveInt, isRelativePath,
  parseJsonOutput, result, violation,
} from './_shared.mjs'

export const meta = {
  id: 'export-inventory',
  file: 'factory/skill/export-inventory.md',
  purpose: 'Oeffentliche API mit Exportart, exakter Signatur und Herkunft.',
  roles: ['export-mapper', 'static-analyst'],
}

const STATUS = ['complete', 'partial', 'blocked']
const KINDS = ['function', 'class', 'constant', 'variable', 'type', 'interface', 'enum', 'namespace', 'unknown']
const EXPORT_TYPES = ['named', 'default', 're-export', 'type-only', 'unknown']

export function run(input = {}) {
  const out = []
  const { value, error } = parseJsonOutput(asText(input))
  if (error) {
    return result('export-inventory', { status: 'invalid_output', modules: [], unresolved: [], warnings: [] },
      [violation('export-inventory', 'json', error)])
  }
  if (!STATUS.includes(value.status)) out.push(violation('export-inventory', 'status', `status ${value.status || '(leer)'}`))
  const modules = Array.isArray(value.modules) ? value.modules : null
  if (!modules) {
    out.push(violation('export-inventory', 'modules', 'modules fehlt'))
    return result('export-inventory', { status: value.status || null, modules: [], unresolved: [], warnings: [] }, out)
  }
  let exportsTotal = 0
  const seen = new Set()
  for (const [index, mod] of modules.entries()) {
    const where = `modules[${index}]`
    const path = String(mod?.path || '')
    if (!path || !isRelativePath(path) || isPlaceholderPath(path)) {
      out.push(violation('export-inventory', 'module_path', `${where}: ${path || '(leer)'}`))
    }
    const exports = Array.isArray(mod?.exports) ? mod.exports : null
    if (!exports) { out.push(violation('export-inventory', 'exports', where)); continue }
    for (const [inner, entry] of exports.entries()) {
      const at = `${path || where}:${entry?.name || `exports[${inner}]`}`
      exportsTotal += 1
      if (typeof entry?.name !== 'string' || !entry.name.trim()) {
        out.push(violation('export-inventory', 'name', at))
        continue
      }
      const key = `${path}:${entry.name}`
      if (seen.has(key)) out.push(violation('export-inventory', 'duplicate', key))
      seen.add(key)
      if (!KINDS.includes(entry?.kind)) out.push(violation('export-inventory', 'kind', `${at}: ${entry?.kind}`))
      if (!EXPORT_TYPES.includes(entry?.export_type)) out.push(violation('export-inventory', 'export_type', `${at}: ${entry?.export_type}`))
      if (entry?.signature !== null && typeof entry.signature !== 'string') {
        out.push(violation('export-inventory', 'signature', `${at}: Signatur weder String noch null`))
      }
      const defined = entry?.defined_at
      if (!defined || typeof defined !== 'object') {
        out.push(violation('export-inventory', 'defined_at', at))
      } else {
        if (!isRelativePath(defined.path)) out.push(violation('export-inventory', 'defined_path', at))
        if (defined.line !== undefined && !isPositiveInt(defined.line)) {
          out.push(violation('export-inventory', 'defined_line', at))
        }
      }
    }
  }
  if (exportsTotal === 0 && value.status === 'complete') {
    out.push(violation('export-inventory', 'empty', 'complete ohne einen Export'))
  }
  for (const field of ['unresolved', 'warnings']) {
    if (value[field] !== undefined && !Array.isArray(value[field])) {
      out.push(violation('export-inventory', field, `${field} ist kein Array`))
    }
  }
  return result('export-inventory', {
    status: value.status || null,
    modules,
    unresolved: Array.isArray(value.unresolved) ? value.unresolved : [],
    warnings: Array.isArray(value.warnings) ? value.warnings : [],
    exportsTotal,
  }, out)
}
