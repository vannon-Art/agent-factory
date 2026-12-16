// Unified-Diff-Erzeugung fuer die Lieferung.
//
// Die Lieferung ist der Kern-Hebel der Factory: ein Auftrag endet nicht mit
// Prosa, sondern mit einem anwendbaren Patch plus Bericht. Dieser Baustein
// erzeugt den Patch rein und deterministisch aus Basis- und Ergebnisinhalt.
// Kein Git, kein Dateisystem, keine Fremdlibs — nur Zeilen, Regeln, Text.

const NO_NEWLINE = '\\ No newline at end of file'

export function assertSafePath(file) {
  if (typeof file !== 'string' || !file) throw new Error('Pfad ungueltig: leer')
  if (file.includes('\0') || /[\r\n\t]/.test(file)) throw new Error(`Pfad ungueltig: Steuerzeichen in ${JSON.stringify(file)}`)
  if (file.includes('\\')) throw new Error(`Pfad ungueltig: Backslash in ${JSON.stringify(file)}`)
  if (file.startsWith('/') || /^[A-Za-z]:/.test(file)) throw new Error(`Pfad ungueltig: absolut ${JSON.stringify(file)}`)
  if (/\s/.test(file)) throw new Error(`Pfad ungueltig: Leerzeichen in ${JSON.stringify(file)}`)
  const segments = file.split('/')
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    throw new Error(`Pfad ungueltig: ausserhalb des Baums ${JSON.stringify(file)}`)
  }
  return file
}

function checkContent(content, file) {
  if (content === null) return
  if (typeof content !== 'string') throw new Error(`Inhalt ungueltig fuer ${file}: Text oder null erwartet`)
  if (content.includes('\0')) throw new Error(`Binaerdatei nicht erlaubt: ${file}`)
}

// Zerlegt Text in Zeilen mit ihrem echten Zeilenende-Zustand. Ein fehlendes
// Zeilenende am Dateiende ist Inhalt, kein Rundungsfehler.
export function toLines(text) {
  if (typeof text !== 'string') throw new Error('Inhalt ungueltig: Text erwartet')
  if (text === '') return []
  const parts = text.split('\n')
  const endsWithNewline = text.endsWith('\n')
  if (endsWithNewline) parts.pop()
  return parts.map((line, index) => ({
    text: line,
    nl: index < parts.length - 1 ? true : endsWithNewline,
  }))
}

export function fromLines(lines) {
  let out = ''
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    out += line.text
    if (line.nl) out += '\n'
    else if (index !== lines.length - 1) throw new Error('Zeile ohne Zeilenende mitten im Inhalt')
  }
  return out
}

const sameLine = (a, b) => a.text === b.text && a.nl === b.nl

// Myers-Diff: kuerzeste Bearbeitungsfolge in O((N+M)*D). Die gemeinsame
// Praefix-/Suffixlinie wird vorher abgeschnitten, damit grosse Dateien mit
// kleinen Aenderungen billig bleiben.
function diffLines(before, after) {
  const prefix = []
  let start = 0
  while (start < before.length && start < after.length && sameLine(before[start], after[start])) {
    prefix.push({ type: 'equal', line: before[start] })
    start += 1
  }
  const suffix = []
  let endBefore = before.length
  let endAfter = after.length
  while (endBefore > start && endAfter > start && sameLine(before[endBefore - 1], after[endAfter - 1])) {
    endBefore -= 1
    endAfter -= 1
    suffix.push({ type: 'equal', line: before[endBefore] })
  }
  const a = before.slice(start, endBefore)
  const b = after.slice(start, endAfter)
  if (a.length === 0) {
    return [...prefix, ...b.map((line) => ({ type: 'insert', line })), ...suffix.reverse()]
  }
  if (b.length === 0) {
    return [...prefix, ...a.map((line) => ({ type: 'delete', line })), ...suffix.reverse()]
  }
  return [...prefix, ...myers(a, b), ...suffix.reverse()]
}

function myers(a, b) {
  const n = a.length
  const m = b.length
  const max = n + m
  const offset = max
  const v = new Int32Array(2 * max + 1)
  const trace = []
  let found = -1
  for (let d = 0; d <= max && found < 0; d += 1) {
    trace.push(v.slice())
    for (let k = -d; k <= d; k += 2) {
      const idx = offset + k
      let x
      if (k === -d || (k !== d && v[idx - 1] < v[idx + 1])) x = v[idx + 1]
      else x = v[idx - 1] + 1
      let y = x - k
      while (x < n && y < m && sameLine(a[x], b[y])) { x += 1; y += 1 }
      v[idx] = x
      if (x >= n && y >= m) { found = d; break }
    }
  }
  if (found < 0) throw new Error('Diff konnte nicht berechnet werden')
  const ops = []
  let x = n
  let y = m
  for (let d = found; d > 0; d -= 1) {
    const prev = trace[d]
    const k = x - y
    const idx = offset + k
    const prevK = (k === -d || (k !== d && prev[idx - 1] < prev[idx + 1])) ? k + 1 : k - 1
    const prevX = prev[offset + prevK]
    const prevY = prevX - prevK
    while (x > prevX && y > prevY) {
      ops.push({ type: 'equal', line: a[x - 1] })
      x -= 1
      y -= 1
    }
    if (x === prevX) { ops.push({ type: 'insert', line: b[y - 1] }); y -= 1 }
    else { ops.push({ type: 'delete', line: a[x - 1] }); x -= 1 }
  }
  while (x > 0 && y > 0) {
    if (!sameLine(a[x - 1], b[y - 1])) throw new Error('Diff-Rueckverfolgung inkonsistent')
    ops.push({ type: 'equal', line: a[x - 1] })
    x -= 1
    y -= 1
  }
  if (x > 0 || y > 0) throw new Error('Diff-Rueckverfolgung inkonsistent')
  return ops.reverse()
}

function hunkRanges(ops, context) {
  const changes = []
  ops.forEach((op, index) => { if (op.type !== 'equal') changes.push(index) })
  if (changes.length === 0) return []
  const ranges = []
  let start = Math.max(0, changes[0] - context)
  let end = Math.min(ops.length - 1, changes[0] + context)
  for (let index = 1; index < changes.length; index += 1) {
    const position = changes[index]
    if (position - context <= end + 1) end = Math.min(ops.length - 1, position + context)
    else { ranges.push([start, end]); start = Math.max(0, position - context); end = Math.min(ops.length - 1, position + context) }
  }
  ranges.push([start, end])
  return ranges
}

function renderHunks(ops, context) {
  const prefixType = { equal: ' ', delete: '-', insert: '+' }
  let oldDone = 0
  let newDone = 0
  let scanned = 0
  let output = ''
  for (const [start, end] of hunkRanges(ops, context)) {
    while (scanned < start) {
      if (ops[scanned].type !== 'insert') oldDone += 1
      if (ops[scanned].type !== 'delete') newDone += 1
      scanned += 1
    }
    let oldCount = 0
    let newCount = 0
    let body = ''
    for (let index = start; index <= end; index += 1) {
      const op = ops[index]
      if (op.type !== 'insert') oldCount += 1
      if (op.type !== 'delete') newCount += 1
      body += `${prefixType[op.type]}${op.line.text}\n`
      if (!op.line.nl) body += `${NO_NEWLINE}\n`
    }
    const oldHead = oldCount > 0 ? oldDone + 1 : oldDone
    const newHead = newCount > 0 ? newDone + 1 : newDone
    output += `@@ -${oldHead},${oldCount} +${newHead},${newCount} @@\n${body}`
    oldDone += oldCount
    newDone += newCount
    scanned = end + 1
  }
  return output
}

export function createUnifiedDiff({ file, before, after, context = 3 } = {}) {
  assertSafePath(file)
  checkContent(before, file)
  checkContent(after, file)
  if (before === null && after === null) throw new Error(`Inhalt ungueltig fuer ${file}: vorher und nachher fehlen`)
  if (before === after) return ''
  if (before === null && after === '') return `--- /dev/null\n+++ b/${file}\n`
  if (after === null && before === '') return `--- a/${file}\n+++ /dev/null\n`
  if (!Number.isInteger(context) || context < 0) throw new Error('Kontext ungueltig: ganze Zahl >= 0 erwartet')
  const ops = diffLines(before === null ? [] : toLines(before), after === null ? [] : toLines(after))
  const oldName = before === null ? '/dev/null' : `a/${file}`
  const newName = after === null ? '/dev/null' : `b/${file}`
  return `--- ${oldName}\n+++ ${newName}\n${renderHunks(ops, context)}`
}

export function createDeliveryPatch(changes, { context = 3 } = {}) {
  if (!Array.isArray(changes)) throw new Error('Aenderungsliste ungueltig: Array erwartet')
  const seen = new Set()
  let patch = ''
  for (const change of changes) {
    if (!change || typeof change !== 'object') throw new Error('Aenderung ungueltig: Objekt erwartet')
    assertSafePath(change.file)
    if (seen.has(change.file)) throw new Error(`Datei doppelt im Patch: ${change.file}`)
    seen.add(change.file)
    patch += createUnifiedDiff({ file: change.file, before: change.before, after: change.after, context })
  }
  return patch
}
