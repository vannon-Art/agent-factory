// Research und mechanische Vorpruefung (Kern 1): rein lesend, keine DB,
// kein Netz, kein Modell. Research ermittelt deterministisch, was im
// Repo existiert (Dateien, Exporte, Importe, Erwaehnungen) — Unbekanntes
// bleibt `unknown`, nie eine plausible Vermutung als Referenz.
import fs from 'node:fs'
import path from 'node:path'

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'coverage', '.next', 'build', 'vendor', '.venv', '__pycache__'])
const MAX_DEPTH = 5
const MAX_SCANNED = 400
const MAX_BYTES = 200 * 1024
const TEXT_EXT = /\.(mjs|cjs|js|jsx|ts|tsx|json|md|py|yml|yaml)$/i

function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function walkFiles(root, dir, depth, out) {
  if (depth > MAX_DEPTH || out.length >= MAX_SCANNED) return
  let entries
  try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
  entries.sort((a, b) => a.name.localeCompare(b.name))
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) walkFiles(root, full, depth + 1, out)
    } else if (entry.isFile() && TEXT_EXT.test(entry.name)) {
      out.push(path.relative(root, full).replace(/\\/g, '/'))
      if (out.length >= MAX_SCANNED) return
    }
  }
}

function classifyLine(line) {
  if (/^\s*import\b/.test(line)) return 'import'
  if (/^\s*export\b/.test(line)) return 'export'
  if (/\bfunction\s+[A-Za-z_$][\w$]*\s*\(/.test(line)) return 'definition'
  if (/^\s*(const|let|var)\s+[A-Za-z_$][\w$]*\s*=/.test(line)) return 'definition'
  return 'mention'
}

export function researchProject(rootInput, terms = []) {
  const root = path.resolve(String(rootInput || '').trim() || process.cwd())
  const files = []
  walkFiles(root, root, 0, files)
  const cleanTerms = [...new Set((terms || []).map((t) => String(t || '').trim()).filter(Boolean))].slice(0, 8)
  const hits = []
  if (cleanTerms.length) {
    const pattern = new RegExp(cleanTerms.map(escapeRegExp).join('|'))
    for (const rel of files) {
      if (hits.length >= 200) break
      let text
      try {
        const stat = fs.statSync(path.join(root, rel))
        if (stat.size > MAX_BYTES) continue
        text = fs.readFileSync(path.join(root, rel), 'utf8')
      } catch { continue }
      const lines = text.split(/\r?\n/)
      for (let index = 0; index < lines.length && hits.length < 200; index += 1) {
        if (pattern.test(lines[index])) {
          hits.push({
            file: rel,
            line: index + 1,
            kind: classifyLine(lines[index]),
            snippet: lines[index].trim().slice(0, 120),
          })
        }
      }
    }
  }
  return {
    root,
    filesScanned: files.length,
    truncated: files.length >= MAX_SCANNED,
    terms: cleanTerms,
    hits,
    unknown: cleanTerms.length ? hits.length === 0 : true,
  }
}

const IMPORT_RE = /^\s*import\s+(?:[^'"]*\s+from\s+)?['"]([^'"]+)['"]/gm
const PLACEHOLDER_RE = /\b(TODO|FIXME|TBD)\b/g

function resolveRelativeImport(root, fromFile, spec) {
  const base = path.resolve(root, path.posix.dirname(fromFile), spec)
  const candidates = [base, `${base}.mjs`, `${base}.js`, `${base}.cjs`, `${base}.json`, path.join(base, 'index.mjs'), path.join(base, 'index.js')]
  return candidates.some((candidate) => { try { return fs.statSync(candidate).isFile() } catch { return false } })
}

export function precheckPackage(file, rootInput) {
  const root = path.resolve(String(rootInput || '').trim() || process.cwd())
  const rel = String(file || '').replace(/\\/g, '/')
  const checks = []
  let text = null
  try {
    const stat = fs.statSync(path.join(root, rel))
    checks.push({ name: 'file-exists', status: stat.isFile() ? 'pass' : 'fail', detail: stat.isFile() ? rel : 'keine Datei' })
    if (stat.isFile()) text = fs.readFileSync(path.join(root, rel), 'utf8')
  } catch {
    checks.push({ name: 'file-exists', status: 'fail', detail: 'nicht gefunden' })
  }
  if (text === null) {
    checks.push({ name: 'imports-resolve', status: 'unknown', detail: 'Datei nicht lesbar — Importe unbekannt' })
    checks.push({ name: 'exports-present', status: 'unknown', detail: 'Datei nicht lesbar — Exporte unbekannt' })
    checks.push({ name: 'placeholder-scan', status: 'unknown', detail: 'Datei nicht lesbar' })
  } else {
    const specs = [...text.matchAll(IMPORT_RE)].map((m) => m[1]).filter((s) => s.startsWith('.'))
    const missing = specs.filter((spec) => !resolveRelativeImport(root, rel, spec))
    checks.push(missing.length
      ? { name: 'imports-resolve', status: 'fail', detail: `unaufloesbar: ${missing.join(', ')}` }
      : { name: 'imports-resolve', status: 'pass', detail: `${specs.length} relative Importe pruefbar` })
    const hasExport = /^\s*export\b/m.test(text)
    checks.push(hasExport
      ? { name: 'exports-present', status: 'pass', detail: 'Exporte vorhanden' }
      : { name: 'exports-present', status: 'warn', detail: 'kein Export gefunden (Seiteneffekt-Modul moeglich)' })
    const placeholders = [...text.matchAll(PLACEHOLDER_RE)].map((m) => m[1])
    checks.push(placeholders.length
      ? { name: 'placeholder-scan', status: 'warn', detail: `${placeholders.length}× ${[...new Set(placeholders)].join(', ')}` }
      : { name: 'placeholder-scan', status: 'pass', detail: 'keine Platzhalter' })
  }
  return { ok: !checks.some((c) => c.status === 'fail'), checks }
}
