// Werkstueckphasen: wo ein Vorgang wirklich steht.
//
// Die Ledger-Zeile zeigte bis hierher ein Statuswort ("running", "blocked").
// Das sagt, dass etwas laeuft, aber nicht, wie weit. Fuer die Sichtbarkeit
// aller Vorgaenge braucht es eine Spur: angenommen, unterwegs, beantwortet,
// geprueft, fertig.
//
// Jede Phase wird aus einem Feld abgeleitet, das die API wirklich liefert.
// Was nicht belegt ist, wird nicht erfunden — ein Schritt bleibt "todo", auch
// wenn das plausibel klingt.
import { esc } from '/ui/core.js'

export const PHASE_KEYS = ['angenommen', 'unterwegs', 'beantwortet', 'geprueft', 'fertig']

export const PHASE_LABELS = {
  angenommen: 'angenommen',
  unterwegs: 'unterwegs',
  beantwortet: 'beantwortet',
  geprueft: 'geprueft',
  fertig: 'fertig',
}

// Zustaende, in denen der Daemon den Contract bewertet hat.
const VERDICT_STATES = new Set(['complete', 'blocked', 'failed', 'invalid_contract'])

// Kuerzel je Schrittzustand, fuer die Screenreader-Beschreibung der Spur.
const STEPS_ARIA = { done: 'erledigt', active: 'läuft', todo: 'offen', bad: 'gescheitert' }

// Die Spur eines Vorgangs. `steps` traegt je Schritt einen Zustand:
// done (erledigt), active (dort steht er gerade), todo (kommt noch),
// bad (dort ist er gescheitert).
export function jobPhases(job) {
  const j = job || {}
  const state = String(j.state || '')
  const finished = !!j.finishedAt
  const exit = j.exit === null || j.exit === undefined ? null : Number(j.exit)
  const failed = finished && exit !== null && exit !== 0
  const verdict = VERDICT_STATES.has(state)
  const queued = state === 'queued'
  const moving = state === 'running' || state === 'waiting'
  const answered = (Number(j.completion) || 0) > 0 || finished

  const steps = [
    // 1 angenommen: der Vorgang steht im Ledger. Ein gequeueeter Auftrag ist
    // noch nicht angenommen, sondern wartet auf einen Slot.
    { key: 'angenommen', state: queued ? 'active' : 'done' },
    // 2 unterwegs: ein Worker traegt ihn — belegt durch state oder agentId.
    { key: 'unterwegs', state: moving ? 'active' : (j.agentId || state !== 'queued' ? 'done' : 'todo') },
    // 3 beantwortet: das Modell hat geliefert (Completion-Token oder Ende).
    { key: 'beantwortet', state: moving ? 'todo' : (answered ? 'done' : 'todo') },
    // 4 geprueft: der Daemon hat den Contract bewertet.
    { key: 'geprueft', state: verdict ? (failed ? 'bad' : 'done') : 'todo' },
    // 5 fertig: beendet mit exit 0.
    { key: 'fertig', state: finished ? (failed ? 'bad' : 'done') : 'todo' },
  ]
  // Ein Fehlschlag zieht alle spaeteren Schritte mit: nach einem Abbruch
  // wird nicht weiter "geprueft".
  if (failed) {
    for (const step of steps) {
      if (step.key === 'fertig') break
      if (step.state === 'todo') step.state = 'bad'
    }
  }
  const index = steps.findIndex((s) => s.state === 'active')
  return {
    steps,
    index: index === -1
      ? (steps.every((s) => s.state === 'done') ? steps.length : steps.findIndex((s) => s.state === 'todo'))
      : index,
    failed,
    exit,
  }
}
