// Chat-Absicht (pur, testbar): Was meint der Nutzer mit einer
// Nachricht — Abbruch-Befehl, Antwort an einen wartenden Job oder
// neuer Auftrag? Die Absicht entscheidet hier allein, nie der
// Zufall: Ein Stop-Wort ist nur dann ein Befehl, wenn die ganze
// Nachricht daraus besteht (oder daraus plus einer Job-Kennung).
// Ein Wort im Fließtext („bitte nicht stoppen, sondern ...“)
// bricht keine Arbeit ab.
import { jobGroupState } from './status-taxonomy.mjs'

const STOP_WORD = /^(abbrechen|abbrich|stopp|stop|cancel)$/i

export function planIntent(text, jobs = []) {
  const value = String(text || '').trim()
  const waiting = jobs.find((job) => String(job.state) === 'waiting')
  const tokens = value.split(/\s+/).filter(Boolean)
  if (tokens.length && STOP_WORD.test(tokens[0])) {
    const rest = tokens.slice(1)
    const named = rest.length === 1
      ? jobs.find((job) => job.id === rest[0] || String(job.id || '').endsWith(rest[0]))
      : null
    if (tokens.length === 1 || named) {
      const target = named || jobs.find((job) => jobGroupState(job.state) === 'laeuft') || waiting
      return { kind: 'cancel', jobId: target?.id || null, text: value }
    }
    // Stop-Wort mit weiterem Text ist eine Nachricht, kein Befehl:
    // Sie fällt unten in Antwort/Auftrag wie jeder andere Text.
  }
  if (waiting && !/^(neu|neuer auftrag|auftrag:)/i.test(value)) {
    return { kind: 'reply', jobId: waiting.id, text: value }
  }
  return { kind: 'command', jobId: null, text: value }
}
