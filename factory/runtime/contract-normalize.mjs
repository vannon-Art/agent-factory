// Normalisiert Board-Felder, die Modelle als Objekt statt Text liefern
// (z. B. handoff), bevor der Vertrag geprueft wird. null und fehlende Felder
// bleiben Aufgabe der Validierung; hier wird nur verlustfrei Text daraus.
const isObject = (value) => value !== null && typeof value === 'object'

function textOf(value) {
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (isObject(value)) {
    if (Array.isArray(value) && value.every((entry) => typeof entry === 'string')) return value.join('; ')
    try { return JSON.stringify(value) } catch { return '' }
  }
  return ''
}

function listOf(value) {
  return value
    .map((entry) => (entry === null || entry === undefined ? '' : textOf(entry)))
    .filter((entry) => entry.length > 0)
}

export function normalizeBoardFields(board) {
  const patch = {}
  if (isObject(board.handoff) || typeof board.handoff === 'number' || typeof board.handoff === 'boolean') {
    patch.handoff = textOf(board.handoff)
  }
  for (const key of ['openTasks', 'knownIssues', 'checked']) {
    const value = board[key]
    // checked-Strings normalisiert weiterhin normalizeContract; hier nur Objekte in Listen.
    if (key !== 'checked' && typeof value === 'string') patch[key] = value.trim() ? [value.trim()] : []
    else if (Array.isArray(value) && value.some((entry) => typeof entry !== 'string')) patch[key] = listOf(value)
  }
  return patch
}
