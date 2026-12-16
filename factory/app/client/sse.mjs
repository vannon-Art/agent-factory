// SSE-Frames kommen als Textstuecke: Der Parser puffert, bis ein leerer
// Zeilenabschnitt einen Frame abschliesst. Kommentare (: ping) erzeugen keine
// Ereignisse; die numerische id wird zur Sequenznummer.
export function createSseParser(onFrame) {
  if (typeof onFrame !== 'function') throw new Error('onFrame fehlt')
  let buffer = ''

  function emit(raw) {
    let seq = null
    let event = 'message'
    let data = ''
    for (const line of raw.split('\n')) {
      if (!line || line.startsWith(':')) continue
      const colon = line.indexOf(':')
      const field = colon < 0 ? line : line.slice(0, colon)
      let value = colon < 0 ? '' : line.slice(colon + 1)
      if (value.startsWith(' ')) value = value.slice(1)
      if (field === 'id') {
        const trimmed = value.trim()
        seq = /^\d+$/.test(trimmed) ? Number(trimmed) : null
      } else if (field === 'event') {
        event = value.trim() || 'message'
      } else if (field === 'data') {
        data += (data ? '\n' : '') + value
      }
    }
    if (!data) return
    let parsed = null
    try {
      parsed = JSON.parse(data)
    } catch {
      parsed = null
    }
    onFrame({ seq, event, data: parsed, raw: data })
  }

  return {
    push(chunk) {
      buffer += String(chunk ?? '')
      let index = buffer.indexOf('\n\n')
      while (index >= 0) {
        const raw = buffer.slice(0, index).replace(/\r/g, '')
        buffer = buffer.slice(index + 2)
        emit(raw)
        index = buffer.indexOf('\n\n')
      }
    },
    reset() {
      buffer = ''
    },
  }
}
