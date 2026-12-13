// Idle-Dialog-Counter-Routen: ruhende Agenten erzeugen einen kurzen,
// arbeitsbezogenen Dialog. Optionen der letzten 200 Idle-Events werden
// ausgeschlossen, ungenutzte priorisiert. Gibt es keine nicht-redundante
// Option, faellt der Sprecher auf einen Platzhalter in seinem Ton zurueck
// und setzt ein Outjob-Flag.
export const IDLE_DIALOG_HISTORY_LIMIT = 200

const WORK_PHRASES = [
  'Auftrag liegt bereit, warte auf Freigabe.',
  'Pruefe die offenen Punkte im aktuellen Job.',
  'Halte den naechsten Schritt vor.',
  'Sammle Kontext fuer den folgenden Lauf.',
  'Bereite den naechsten Handgriff vor.',
]

function tonePlaceholder(tone) {
  const t = String(tone || '').toLowerCase()
  if (t.includes('schnell')) return 'dazu kann ich dir nichts sagen, bin aber schnell wieder da.'
  if (t.includes('gruendlich') || t.includes('gründlich')) return 'dazu kann ich dir nichts sagen, pruefe das noch.'
  return 'dazu kann ich dir nichts sagen.'
}

export function idleDialogOptions(agent) {
  const name = agent?.name || agent?.role || 'Agent'
  return WORK_PHRASES.map((phrase, i) => ({
    key: `${name}::${i}`,
    speaker: name,
    tone: agent?.tone || agent?.toneLabel || '',
    text: phrase,
  }))
}

export function resolveIdleDialog({ agents = [], history = [], rng = Math.random } = {}) {
  if (!agents?.length) {
    return { speaker: null, text: null, key: null, placeholder: true, outjobFlag: true }
  }
  const usedKeys = new Set((history || []).slice(-IDLE_DIALOG_HISTORY_LIMIT))
  const unused = []
  for (const agent of agents) {
    for (const opt of idleDialogOptions(agent)) {
      if (!usedKeys.has(opt.key)) unused.push(opt)
    }
  }
  if (unused.length) {
    const chosen = unused[Math.floor(rng() * unused.length)]
    return { speaker: chosen.speaker, text: chosen.text, key: chosen.key, placeholder: false, outjobFlag: false }
  }
  const pick = agents[Math.floor(rng() * agents.length)]
  const speaker = pick?.name || pick?.role || 'Agent'
  const tone = pick?.tone || pick?.toneLabel || ''
  return { speaker, text: tonePlaceholder(tone), key: null, placeholder: true, outjobFlag: true }
}