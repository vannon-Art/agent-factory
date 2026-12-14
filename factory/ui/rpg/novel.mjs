// Eine Zeile aus dem Ereignisstrom. Der Satz kommt aus ereignis-sprache,
// niemals aus dem Rohtext des Modells. Ein Ereignis rein, eine Zeile raus.
import { narrateEventParts, narrateTraceEvent, roleName } from '../../shared/ereignis-sprache.mjs'

const asText = (value) => (typeof value === 'string' ? value.trim() : (value == null ? '' : String(value).trim()))

export function buildNovelLine(event = null) {
  if (!event || typeof event !== 'object') return null
  const type = asText(event.type)
  if (!type) return null
  const parts = narrateEventParts(event)
  if (parts.gap) return null
  const role = asText(event.role || event.author || event.von)
  const speaker = role ? roleName(role) : ''
  const time = event.t || event.createdAt || event.created_at || event.time || null
  return {
    speaker,
    time,
    text: narrateTraceEvent(event),
    type,
    gap: false,
  }
}

export function latestNovelLine(events = []) {
  const list = Array.isArray(events) ? events : []
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const line = buildNovelLine(list[i])
    if (line) return line
  }
  return null
}

export default buildNovelLine
