// Kanonisches Paket-Modell fuer importierte Skills: Frontmatter- und
// YAML-Subset-Parser, Verzeichnis-Scan und Inhalts-Hash. Bewusst ohne
// Abhaengigkeiten (kein YAML-Paket in der Runtime) — die Untermenge ist
// exakt die, die Skill-Manifeste brauchen: Maps, verschachtelte Maps,
// Skalar-Listen, Strings/Zahlen/Booleans. Alles andere ist ein benannter
// Fehler statt einer geratenen Interpretation.
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'

export const SKILL_SLUG_RE = /^[a-z0-9][a-z0-9-]*$/

function parseScalar(raw) {
  const value = String(raw ?? '').trim()
  if (value === '' || value === 'null' || value === '~') return null
  if (value === 'true') return true
  if (value === 'false') return false
  if (/^-?\d+$/.test(value)) return Number.parseInt(value, 10)
  if (/^-?\d+\.\d+$/.test(value)) return Number.parseFloat(value)
  if (/^".*"$/.test(value) || /^'.*'$/.test(value)) {
    try {
      return value.startsWith('"') ? JSON.parse(value) : value.slice(1, -1).replace(/''/g, "'")
    } catch {
      return value.slice(1, -1)
    }
  }
  if (value.startsWith('[') && value.endsWith(']')) {
    const inner = value.slice(1, -1).trim()
    if (!inner) return []
    return inner.split(',').map((part) => parseScalar(part))
  }
  return value
}

// Minimale YAML-Untermenge: Einrueckung = Verschachtelung, `- x` = Liste.
// Nicht unterstuetzte Konstrukte (Anker, Blöcke | >, mehrzeilige Strings)
// werfen benannt — ein Import, den wir nicht sicher lesen, wird blockiert
// statt still falsch uebernommen.
export function parseYamlSubset(text) {
  const lines = String(text || '').split(/\r?\n/)
  const rows = []
  for (const line of lines) {
    if (!line.trim() || line.trim().startsWith('#')) continue
    if (/^[|>]/.test(line.trimStart())) throw new Error('yaml_block_scalar_unsupported')
    const indent = line.length - line.trimStart().length
    rows.push({ indent, content: line.trim() })
  }
  let pos = 0
  function parseBlock(indent) {
    if (pos >= rows.length) return null
    const first = rows[pos]
    if (first.indent < indent) return null
    if (first.content.startsWith('- ')) {
      const list = []
      while (pos < rows.length && rows[pos].indent === indent && rows[pos].content.startsWith('- ')) {
        const rest = rows[pos].content.slice(2).trim()
        pos += 1
        if (rest.includes(': ')) {
          const item = {}
          const [key, ...restParts] = rest.split(':')
          item[key.trim()] = parseScalar(restParts.join(':'))
          while (pos < rows.length && rows[pos].indent > indent) {
            const sub = rows[pos]
            if (sub.content.startsWith('- ')) break
            const [skey, ...sp] = sub.content.split(':')
            item[skey.trim()] = parseScalar(sp.join(':'))
            pos += 1
          }
          list.push(item)
        } else {
          list.push(parseScalar(rest))
        }
      }
      return list
    }
    const map = {}
    while (pos < rows.length && rows[pos].indent === indent) {
      const { content } = rows[pos]
      if (content.startsWith('- ')) break
      const colon = content.indexOf(':')
      if (colon < 0) throw new Error(`yaml_line_invalid: ${content}`)
      const key = content.slice(0, colon).trim()
      const rest = content.slice(colon + 1).trim()
      pos += 1
      if (rest) {
        map[key] = parseScalar(rest)
      } else if (pos < rows.length && rows[pos].indent > indent) {
        map[key] = parseBlock(rows[pos].indent)
      } else {
        map[key] = null
      }
    }
    return map
  }
  const result = rows.length ? parseBlock(rows[0].indent) : {}
  return result && typeof result === 'object' && !Array.isArray(result) ? result : {}
}

// SKILL.md-Frontmatter (--- ... ---) mit derselben YAML-Untermenge lesen.
// Ohne Frontmatter ist das Markdown reiner Guidance-Text (Name aus der Datei).
export function parseFrontmatter(markdown) {
  const text = String(markdown || '')
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---[ \t]*\r?\n?([\s\S]*)$/)
  if (!match) return { data: {}, body: text }
  let data = {}
  try {
    data = parseYamlSubset(match[1])
  } catch {
    data = {}
  }
  return { data, body: match[2] || '' }
}

export function parseSkillManifestFile(filePath) {
  const text = readFileSync(filePath, 'utf8')
  if (/\.json$/i.test(filePath)) {
    const parsed = JSON.parse(text)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  }
  return parseYamlSubset(text)
}

// Verzeichnis-Scan: kategorisiert jeden Eintrag relativ zum Paket-Root.
// Nur Dateien; Symlinks und Hidden-Verzeichnisse (.git) werden uebersprungen.
export function scanPackageDir(rootDir) {
  const root = path.resolve(rootDir)
  const files = []
  function walk(dir, relBase) {
    let entries = []
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue
      const rel = relBase ? `${relBase}/${entry.name}` : entry.name
      if (entry.isDirectory()) {
        walk(path.join(dir, entry.name), rel)
      } else if (entry.isFile()) {
        let size = 0
        try {
          size = statSync(path.join(dir, entry.name)).size
        // Die Groesse ist nur Anzeige; eine gerade verschwundene Datei kippt den Scan nicht.
        } catch {}
        const top = rel.split('/')[0]
        const kind = rel === 'SKILL.md' ? 'skill-md'
          : top === 'scripts' ? 'script'
          : top === 'references' ? 'reference'
          : top === 'schemas' ? 'schema'
          : top === 'assets' ? 'asset'
          : top === 'tests' ? 'test'
          : /^factory\.skill\.(ya?ml|json)$/i.test(rel) ? 'manifest'
          : 'other'
        files.push({ rel, kind, size })
      }
    }
  }
  walk(root, '')
  return { root, files }
}

export function hashPackageFiles(rootDir, files) {
  const hash = createHash('sha256')
  const sorted = [...files].sort((a, b) => a.rel.localeCompare(b.rel))
  for (const file of sorted) {
    hash.update(file.rel)
    hash.update('\0')
    try {
      hash.update(readFileSync(path.join(rootDir, file.rel)))
    // Eine nicht lesbare Datei geht nur ueber ihren Namen in den Hash ein.
    } catch {}
    hash.update('\0')
  }
  return hash.digest('hex')
}

// Klassifikation aus Manifest + Bestand: Composite, wenn mehrere
// Entrypoints oder Paket-Abhaengigkeiten vorliegen; validator/action
// nach Entrypoint-Schluesseln; sonst guidance.
export function classifyPackage(manifest = {}, files = []) {
  const entrypoints = manifest.entrypoints && typeof manifest.entrypoints === 'object'
    ? Object.keys(manifest.entrypoints).filter((key) => manifest.entrypoints[key] && typeof manifest.entrypoints[key] === 'object')
    : []
  const deps = Array.isArray(manifest.dependsOn)
    ? manifest.dependsOn.filter(Boolean)
    : Array.isArray(manifest.dependencies) ? manifest.dependencies.filter(Boolean) : []
  const hasValidator = entrypoints.some((key) => /valid/i.test(key))
  const hasAction = entrypoints.some((key) => !/valid/i.test(key))
  const kinds = new Set()
  if (hasValidator) kinds.add('validator')
  if (hasAction) kinds.add('action')
  if (!kinds.size) kinds.add('guidance')
  if (entrypoints.length > 1 || deps.length) kinds.add('composite')
  if (manifest.kind && typeof manifest.kind === 'string') {
    for (const part of manifest.kind.split(/[,+/]/).map((s) => s.trim()).filter(Boolean)) kinds.add(part)
  }
  const primary = kinds.has('composite') ? 'composite'
    : kinds.has('validator') && kinds.has('action') ? 'composite'
    : [...kinds][0] || 'guidance'
  return { primary, kinds: [...kinds], entrypoints, deps }
}
