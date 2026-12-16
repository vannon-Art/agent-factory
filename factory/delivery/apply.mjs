// Strikte Anwendung eines Unified Diffs auf einen In-Memory-Basisbaum.
//
// "Anwendbar" ist kein Versprechen, sondern eine Pruefung: Kontextzeilen
// muessen Zeile fuer Zeile passen, Hunk-Zaehler stimmen, Pfade bleiben im
// Baum. Ein kaputter Patch bricht die ganze Anwendung ab, bevor irgendein
// Ergebnis zurueckgegeben wird — kein halb angewendeter Baum.

import { assertSafePath, toLines, fromLines } from './udiff.mjs'

const HUNK_HEADER = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/

function invalid(message) {
  return new Error(`Patch ungueltig: ${message}`)
}

function parsePath(header, prefix, lineNumber) {
  if (header === '/dev/null') return null
  if (!header.startsWith(prefix)) throw invalid(`Pfad erwartet mit ${prefix} in Zeile ${lineNumber}`)
  const file = header.slice(prefix.length)
  try {
    assertSafePath(file)
  } catch (error) {
    throw invalid(`Pfad ungueltig (${error.message})`)
  }
  return file
}

function parseHeader(lines, index) {
  if (lines[index] !== undefined && lines[index].startsWith('--- ') && lines[index + 1] !== undefined && lines[index + 1].startsWith('+++ ')) {
    const oldFile = parsePath(lines[index].slice(4), 'a/', index + 1)
    const newFile = parsePath(lines[index + 1].slice(4), 'b/', index + 2)
    if (oldFile === null && newFile === null) throw invalid('vorher und nachher sind /dev/null')
    if (oldFile !== null && newFile !== null && oldFile !== newFile) throw invalid(`Pfade passen nicht (${oldFile} != ${newFile})`)
    return { oldFile, newFile, file: newFile ?? oldFile, next: index + 2 }
  }
  throw invalid(`Header erwartet in Zeile ${index + 1}`)
}

function parseHunkHeader(line) {
  const match = HUNK_HEADER.exec(line)
  if (!match) return null
  const hunk = {
    oldStart: Number(match[1]),
    oldCount: match[2] === undefined ? 1 : Number(match[2]),
    newStart: Number(match[3]),
    newCount: match[4] === undefined ? 1 : Number(match[4]),
    lines: [],
  }
  if (hunk.oldCount > 0 && hunk.oldStart === 0) throw invalid('Hunk-Zaehler stimmt nicht: alte Startzeile 0 bei Inhalt')
  if (hunk.newCount > 0 && hunk.newStart === 0) throw invalid('Hunk-Zaehler stimmt nicht: neue Startzeile 0 bei Inhalt')
  return hunk
}

function parseHunkBody(lines, startIndex, hunk) {
  let index = startIndex
  let oldSeen = 0
  let newSeen = 0
  while (index < lines.length) {
    const line = lines[index]
    if (line.startsWith('\\')) {
      const previous = hunk.lines[hunk.lines.length - 1]
      if (!previous) throw invalid(`Marker ohne Zeile bei Zeile ${index + 1}`)
      if (line !== '\\ No newline at end of file') throw invalid(`unbekannter Marker in Zeile ${index + 1}`)
      if (!previous.nl) throw invalid(`doppelter Zeilenende-Marker bei Zeile ${index + 1}`)
      previous.nl = false
      index += 1
      continue
    }
    if (oldSeen === hunk.oldCount && newSeen === hunk.newCount) break
    if (line === '') throw invalid(`Leerzeile in Hunk bei Zeile ${index + 1}`)
    if (line.startsWith('@@ ') || line.startsWith('--- ')) break
    const marker = line[0]
    if (marker !== ' ' && marker !== '-' && marker !== '+') throw invalid(`unerwartete Zeile ${index + 1}`)
    const entry = { type: marker === ' ' ? 'context' : marker === '-' ? 'delete' : 'insert', text: line.slice(1), nl: true }
    if (marker !== '+') oldSeen += 1
    if (marker !== '-') newSeen += 1
    if (oldSeen > hunk.oldCount || newSeen > hunk.newCount) throw new Error(`Hunk-Zaehler stimmt nicht: zu viele Zeilen in Hunk bei Zeile ${index + 1}`)
    hunk.lines.push(entry)
    index += 1
  }
  if (oldSeen !== hunk.oldCount || newSeen !== hunk.newCount) {
    throw new Error(`Hunk-Zaehler stimmt nicht: erwartet -${hunk.oldCount}/+${hunk.newCount}, gelesen -${oldSeen}/+${newSeen}`)
  }
  return { hunk, next: index }
}

export function parseUnifiedDiff(patch) {
  if (typeof patch !== 'string' || !patch.trim()) throw invalid('leer oder kein Text')
  const raw = patch.split('\n').map((line) => (line.endsWith('\r') ? line.slice(0, -1) : line))
  if (raw[raw.length - 1] === '') raw.pop()
  const files = []
  let index = 0
  while (index < raw.length) {
    const header = parseHeader(raw, index)
    index = header.next
    const hunks = []
    while (index < raw.length && !raw[index].startsWith('--- ')) {
      const hunk = parseHunkHeader(raw[index])
      if (!hunk) throw invalid(`Hunk-Header erwartet in Zeile ${index + 1}`)
      const parsed = parseHunkBody(raw, index + 1, hunk)
      hunks.push(parsed.hunk)
      index = parsed.next
    }
    const isNew = header.oldFile === null
    const isDeleted = header.newFile === null
    if (hunks.length === 0 && !(isNew || isDeleted)) throw invalid(`Hunk fehlt fuer ${header.file}`)
    for (const hunk of hunks) {
      if (isNew && hunk.oldCount !== 0) throw new Error(`Hunk-Zaehler stimmt nicht: neue Datei ${header.file} hat alte Zeilen`)
      if (isDeleted && hunk.newCount !== 0) throw new Error(`Hunk-Zaehler stimmt nicht: geloeschte Datei ${header.file} hat neue Zeilen`)
    }
    files.push({ file: header.file, oldFile: header.oldFile, newFile: header.newFile, isNew, isDeleted, hunks })
  }
  if (files.length === 0) throw invalid('kein Dateiabschnitt')
  return files
}

export function patchFiles(patch) {
  return parseUnifiedDiff(patch).map((entry) => entry.file)
}

const sameLine = (a, b) => a.text === b.text && a.nl === b.nl

function applyNewFile(filePatch) {
  const lines = []
  for (const hunk of filePatch.hunks) {
    for (const line of hunk.lines) {
      if (line.type !== 'insert') throw invalid(`Kontext in neuer Datei ${filePatch.file}`)
      lines.push({ text: line.text, nl: line.nl })
    }
  }
  return fromLines(lines)
}

function applyExisting(filePatch, base) {
  const baseLines = toLines(base)
  const out = []
  let cursor = 0
  for (const hunk of filePatch.hunks) {
    const startIndex = hunk.oldCount === 0 ? hunk.oldStart : hunk.oldStart - 1
    if (startIndex < cursor || startIndex > baseLines.length) throw new Error(`Kontext passt nicht: Hunk ausserhalb in ${filePatch.file}`)
    while (cursor < startIndex) { out.push(baseLines[cursor]); cursor += 1 }
    const expectedNewStart = hunk.newCount > 0 ? out.length + 1 : out.length
    if (hunk.newStart !== expectedNewStart) throw new Error(`Hunk-Zaehler stimmt nicht: neue Startzeile in ${filePatch.file}`)
    for (const line of hunk.lines) {
      if (line.type === 'insert') { out.push({ text: line.text, nl: line.nl }); continue }
      const baseLine = baseLines[cursor]
      if (!baseLine || !sameLine(baseLine, line)) throw new Error(`Kontext passt nicht in ${filePatch.file} bei Zeile ${cursor + 1}`)
      if (line.type === 'context') out.push({ text: line.text, nl: line.nl })
      cursor += 1
    }
  }
  while (cursor < baseLines.length) { out.push(baseLines[cursor]); cursor += 1 }
  const next = fromLines(out)
  if (filePatch.isDeleted && next !== '') throw invalid(`Loeschung hinterlaesst Inhalt in ${filePatch.file}`)
  return next
}

export function applyUnifiedDiff(baseline, patch) {
  if (!baseline || typeof baseline !== 'object' || Array.isArray(baseline)) throw new Error('Basis ungueltig: Objekt erwartet')
  const parsed = parseUnifiedDiff(patch)
  const current = new Map(Object.entries(baseline))
  const changed = []
  for (const filePatch of parsed) {
    const { file } = filePatch
    const base = current.get(file) ?? null
    if (filePatch.isNew) {
      if (base !== null) throw new Error(`Datei existiert bereits: ${file}`)
      current.set(file, applyNewFile(filePatch))
    } else {
      if (typeof base !== 'string') throw new Error(`Basisdatei fehlt: ${file}`)
      const next = applyExisting(filePatch, base)
      current.set(file, filePatch.isDeleted ? null : next)
    }
    changed.push(file)
  }
  return { files: Object.fromEntries(current), changed }
}
