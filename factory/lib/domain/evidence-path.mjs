// Evidenzpfad aufloesen. Modelle nennen oft nur den Dateinamen statt des
// vollen relativen Pfads; gibt es genau eine Datei mit diesem Namen im
// Arbeitsbaum, ist der Beleg eindeutig und wird akzeptiert. Bei mehreren
// Treffern bleibt es beim Fehler, damit kein falscher Beleg geraten wird.
import { existsSync, readdirSync } from 'node:fs'
import path from 'node:path'

function inside(base, target) {
  const rel = path.relative(base, target)
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
}

export function resolveEvidencePath(base, file) {
  const direct = path.resolve(base, file)
  if (!inside(base, direct)) return { error: `Evidenz-Pfad verlaesst den Arbeitsbaum: ${file}` }
  if (existsSync(direct)) return { path: direct }
  if (file.includes('/') || file.includes('\\')) return { error: `Evidenz-Datei fehlt: ${file}` }
  const skip = new Set(['.git', 'node_modules', '.venv', '__pycache__'])
  const matches = []
  const walk = (dir, depth) => {
    if (depth > 12 || matches.length > 1) return
    let entries = []
    try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const entry of entries) {
      if (skip.has(entry.name)) continue
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full, depth + 1)
      else if (entry.isFile() && entry.name === file) matches.push(full)
    }
  }
  walk(base, 0)
  if (matches.length === 1) return { path: matches[0] }
  return { error: `Evidenz-Datei fehlt: ${file}` }
}
