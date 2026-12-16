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

// Evidence-Eintraege kommen in mehreren Modellformaten: String "pfad:zeile",
// Objekt {path,line}, {file,line} oder {file:"pfad:zeile"} sowie gemischte
// Listen mit einem Prosa-Eintrag. Normalisiert wird an einer Stelle; ein
// Prosa-Eintrag ohne Pfad wird uebersprungen, solange andere Belege bleiben.
export function normalizeEvidenceEntry(entry) {
  const isObj = Boolean(entry) && typeof entry === 'object'
  if (isObj) {
    const raw = entry.path ?? entry.file ?? entry.datei ?? entry.source
    if (typeof raw !== 'string' || !raw.trim()) return { error: 'Evidenz-Eintrag ist kein Pfad' }
    let file = raw.trim()
    let line = Number(entry.line ?? entry.zeile)
    const match = file.match(/^([^\s:]+):(\d+)(?:-(\d+))?$/)
    if (!Number.isInteger(line) || line <= 0) {
      if (!match) return { error: `Evidenz-Eintrag ohne Zeile: ${file.slice(0, 60)}` }
      line = Number(match[2] || match[1])
      file = match[1]
    } else {
      file = file.replace(/:\d+(?:-\d+)?$/, '')
    }
    if (/\s/.test(file) || file.includes(':')) return { error: `Evidenz-Eintrag ist kein datei:zeile: ${file.slice(0, 60)}` }
    return { file, lineTo: line }
  }
  const text = String(entry ?? '').trim()
  const token = text.split(/\s+/)[0]
  if (!/^[^\s:]+:\d+(?:-\d+)?$/.test(token)) return { skip: true }
  const range = token.match(/:(\d+)(?:-(\d+))?$/)
  return { file: token.replace(/:\d+(?:-\d+)?$/, ''), lineTo: range ? Number(range[2] || range[1]) : null }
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
