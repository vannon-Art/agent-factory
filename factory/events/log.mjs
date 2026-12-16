// EIN Event-Log fuer HTTP, SSE und UI: jedes Ereignis bekommt eine streng
// monotone Sequenznummer ab 1. Die Nummer ist die Uhr der Oberflaeche — ohne
// sie muesste die UI aus Snapshots raten, was zwischen zwei Abfragen passiert
// ist. Optional wird jede Zeile als JSONL gespeichert; eine kaputte Datei ist
// ein benannter Fehler und wird nie still uebersprungen.
import fs from 'node:fs'
import path from 'node:path'
import { createEvent, validateEvent } from '../core/events.mjs'

function logError(message) {
  return new Error(`Event-Log ungueltig: ${message}`)
}

function parseLine(text, file, lineNumber) {
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    throw logError(`${file}, Zeile ${lineNumber}: kein gueltiges JSON (${error?.message || 'Syntaxfehler'})`)
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw logError(`${file}, Zeile ${lineNumber}: Ereignis muss ein Objekt sein`)
  }
  if (!Number.isInteger(parsed.seq) || parsed.seq < 1) {
    throw logError(`${file}, Zeile ${lineNumber}: Sequenznummer muss eine ganze Zahl >= 1 sein`)
  }
  const check = validateEvent(parsed)
  if (!check.ok) {
    const detail = check.errors.map((entry) => `${entry.code} (${entry.message})`).join('; ')
    throw logError(`${file}, Zeile ${lineNumber}: ${detail}`)
  }
  return Object.freeze(parsed)
}

function loadExisting(file) {
  let text
  try {
    text = fs.readFileSync(file, 'utf8')
  } catch (error) {
    if (error && error.code === 'ENOENT') return []
    throw logError(`${file} nicht lesbar (${error?.code || 'Fehler'})`)
  }
  const lines = text.split(/\r?\n/)
  const events = []
  let previousSeq = 0
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim()
    if (!line) continue
    const event = parseLine(line, file, index + 1)
    if (event.seq <= previousSeq) {
      throw logError(`${file}, Zeile ${index + 1}: Sequenz ${event.seq} ist nicht streng monoton (vorher ${previousSeq})`)
    }
    previousSeq = event.seq
    events.push(event)
  }
  return events
}

function normalizeAfter(after) {
  const cursor = after === undefined || after === null ? 0 : Number(after)
  if (!Number.isInteger(cursor) || cursor < 0) {
    throw logError(`after muss eine ganze Zahl >= 0 sein: ${JSON.stringify(after)}`)
  }
  return cursor
}

function normalizeLimit(limit) {
  if (limit === undefined || limit === null) return null
  if (!Number.isInteger(limit) || limit < 1) {
    throw logError(`limit muss eine ganze Zahl >= 1 sein: ${JSON.stringify(limit)}`)
  }
  return limit
}

export function createEventLog({ file = null, now = Date.now } = {}) {
  if (typeof now !== 'function') throw logError('now muss eine Funktion sein')
  if (file !== null && (typeof file !== 'string' || !file.trim())) throw logError('file muss ein Pfad oder null sein')
  const events = file ? loadExisting(file) : []
  let last = events.length ? events[events.length - 1].seq : 0
  const subscribers = new Set()
  if (file) {
    try {
      fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true })
    } catch (error) {
      throw logError(`${file}: Verzeichnis nicht anlegbar (${error?.code || 'Fehler'})`)
    }
  }

  return {
    append(input) {
      // createEvent validiert und friert ein; ungueltige Eingaben werfen, bevor
      // eine Sequenznummer verbraucht wird.
      const created = createEvent(input, { at: now() })
      const event = Object.freeze({ ...created, seq: last + 1 })
      if (file) {
        try {
          fs.appendFileSync(file, `${JSON.stringify(event)}\n`, 'utf8')
        } catch (error) {
          throw logError(`${file} nicht schreibbar (${error?.code || 'Fehler'})`)
        }
      }
      last = event.seq
      events.push(event)
      for (const subscriber of subscribers) {
        try {
          subscriber(event)
        } catch {
          // Ein kaputter Zuhoerer darf das Protokoll nicht anhalten; der
          // naechste Abruf ueber list() liefert das Ereignis ohnehin erneut.
        }
      }
      return event
    },
    list({ after = 0, limit } = {}) {
      const cursor = normalizeAfter(after)
      const max = normalizeLimit(limit)
      const result = events.filter((event) => event.seq > cursor)
      return max === null ? result.slice() : result.slice(0, max)
    },
    lastSeq() {
      return last
    },
    subscribe(fn) {
      if (typeof fn !== 'function') throw logError('subscribe braucht eine Funktion')
      subscribers.add(fn)
      return () => subscribers.delete(fn)
    },
  }
}
