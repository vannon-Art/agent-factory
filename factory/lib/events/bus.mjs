// Ein Bus fuer alle Runtime-Events. `emitEvent` schreibt die Zeile und
// publiziert sie hier; `trace`, SSE und die UI lesen dieselbe Form. Vorher
// publizierte nur `trace`, waehrend `emitStage`/`capability.*`/`handoff.*`
// direkt in SQLite landeten — die UI sah diese Klassen nur als Replay.
import { EventEmitter } from 'node:events'

export const bus = new EventEmitter()
bus.setMaxListeners(0)

// Eine Form fuer Live, `tail` und SSE-Replay. Keine Kopie in `payload`, keine
// abgeleiteten Felder: der Producer schreibt, der Client liest.
// Der Envelope besitzt `id`, `t`, `type`: der Client adressiert und sortiert
// damit, ein Producer-Feld darf das nicht ueberschreiben. Vorher verschwand
// ein abweichendes Producer-Feld still; jetzt bleibt es unter `producer`
// erhalten — die Zeile ist damit lesbar UND redlich.
export function eventEnvelope({ id, t, type, data = {} }) {
  const source = data && typeof data === 'object' ? data : {}
  const envelope = {
    ...source,
    id: Number(id),
    t: String(t || ''),
    type: String(type || 'unknown'),
  }
  const shadowed = {}
  if (source.id !== undefined && String(source.id) !== String(envelope.id)) shadowed.id = source.id
  if (source.t !== undefined && String(source.t) !== envelope.t) shadowed.t = source.t
  if (source.type !== undefined && String(source.type) !== envelope.type) shadowed.type = source.type
  if (Object.keys(shadowed).length) envelope.producer = shadowed
  return envelope
}
