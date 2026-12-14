// Stimme je Figur. Eine Bauform pro (Art, Tonlage), die Fakten sind Parameter.
//
// Kein Zufallspool: derselbe Fakt ergibt bei derselben Figur denselben Text.
// Die Persoenlichkeit kommt aus Name und Ton der Figur, nicht aus einer
// Floskelrotation. Fehlt ein Pflichtfakt, gibt es keinen Text — der Schreiber
// legt dann keinen Post an.
// Eine Liste der Post-Arten stand hier (`POST_KINDS`) und hatte keinen Leser;
// die Arten stehen in `MOOD_OF`, und dort werden sie gebraucht.

// Die Tonlage der Figur entscheidet ueber den Schlusssatz, die Art ueber die
// Stimmung. Vier Stimmungen reichen; mehr waeren nur mehr Varianten desselben.
const MOOD_OF = Object.freeze({
  erledigt: 'gut',
  gestiegen: 'gut',
  verloren: 'schlecht',
  ueberrascht: 'schlecht',
  stichelei: 'stich',
  zurueckgekehrt: 'rueck',
})

const DEFAULT_TONE = 'trocken'

export const TAILS = Object.freeze({
  gut: Object.freeze({
    trocken: 'Applaus ist optional.',
    bestimmt: 'So sieht ein Abschluss aus.',
    knapp: 'Naechster.',
    neugierig: 'Was daran wohl als naechstes kaputtgeht?',
    schnell: 'Schnell, sauber, weiter.',
    handwerklich: 'Sauber geschnitten, keine Spaene.',
    spoettisch: 'Und jetzt bitte nicht alle gleichzeitig.',
    ruhig: 'Es ist still. Das ist verdient.',
    spielerisch: 'Punkt fuer mich, sage ich mal.',
  }),
  schlecht: Object.freeze({
    trocken: 'Das war kein guter Lauf.',
    bestimmt: 'Ich uebernehme den Nachweis.',
    knapp: 'Neu.',
    neugierig: 'Woran genau ist es gescheitert?',
    schnell: 'Kurz aergern, dann neu.',
    handwerklich: 'Da ist Material verloren gegangen.',
    spoettisch: 'Grossartig. Wieder was gelernt.',
    ruhig: 'Ich lese das noch einmal.',
    spielerisch: 'Runde verloren, Spiel nicht.',
  }),
  stich: Object.freeze({
    trocken: 'Sachlich bleibt es trotzdem.',
    bestimmt: 'Belegt, nicht behauptet.',
    knapp: 'Steht da.',
    neugierig: 'Wollen wir das gemeinsam pruefen?',
    schnell: 'Gefunden, abgehakt.',
    handwerklich: 'Das war unsauber gearbeitet.',
    spoettisch: 'Ich sage nichts. Ich habe Belege.',
    ruhig: 'Kein Kommentar noetig.',
    spielerisch: 'Punkt fuer mich.',
  }),
  rueck: Object.freeze({
    trocken: 'Die Buehne ist wieder besetzt.',
    bestimmt: 'Ich trete an.',
    knapp: 'Bin da.',
    neugierig: 'Mal sehen, was liegen geblieben ist.',
    schnell: 'Kein Leerlauf.',
    handwerklich: 'Werkbank ist frei.',
    spoettisch: 'Hat ja keiner gemerkt.',
    ruhig: 'Ich bin wieder hier.',
    spielerisch: 'Zweite Runde.',
  }),
})

const clean = (value, max = 160) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)

function durationText(seconds) {
  const n = Math.max(0, Math.round(Number(seconds) || 0))
  if (n < 60) return `${n} s`
  const minutes = Math.floor(n / 60)
  const rest = n % 60
  return rest ? `${minutes} min ${rest} s` : `${minutes} min`
}

// Die Faktensaetze. Jeder Satz traegt den Beleg im Text; ohne Beleg kein Satz.
const FACT_CLAUSE = Object.freeze({
  erledigt: (facts) => {
    if (!facts.jobRef || facts.contractOk === undefined) return null
    const contract = facts.contractOk ? 'Contract gueltig' : 'ohne gueltigen Contract'
    return `Job ${facts.jobRef} ist durch: Exit 0, ${contract}, ${durationText(facts.durationSec)}.`
  },
  verloren: (facts) => {
    if (!facts.jobRef || !Number.isFinite(Number(facts.exit))) return null
    return `Job ${facts.jobRef} ist mit Exit ${Number(facts.exit)} ausgefallen: ${clean(facts.error, 120) || 'ohne Fehlertext'}.`
  },
  ueberrascht: (facts) => {
    if (!facts.missionRef || !facts.stage) return null
    return `Mission ${facts.missionRef}, Stufe ${clean(facts.stage, 40)}: ${clean(facts.note, 140) || 'unbekannter Grund'}.`
  },
  stichelei: (facts) => {
    if (!facts.rivalName || !facts.jobRef) return null
    const count = Math.max(1, Number(facts.confirmed) || 1)
    return `${clean(facts.rivalName, 60)}: ${count} belegte ${count === 1 ? 'Befund' : 'Befunde'} in Job ${facts.jobRef}.`
  },
  zurueckgekehrt: (facts) => {
    if (!facts.roleName) return null
    const count = Math.max(1, Number(facts.predecessors) || 1)
    return `${clean(facts.roleName, 60)} ist wieder da; ${count} Vorgaenger ${count === 1 ? 'ist' : 'sind'} pensioniert.`
  },
  gestiegen: (facts) => {
    if (!Number(facts.level)) return null
    return `Stufe ${Number(facts.level)} erreicht, ${Math.max(0, Number(facts.xp) || 0)} XP.`
  },
})

export function toneKey(tone) {
  const key = String(tone || '').trim()
  return Object.hasOwn(TAILS.gut, key) ? key : DEFAULT_TONE
}

// Der eine Textbaustein. Gibt `null` zurueck, wenn ein Pflichtfakt fehlt.
export function composePost({ kind, tone, facts = {} } = {}) {
  const clause = FACT_CLAUSE[kind]
  const mood = MOOD_OF[kind]
  if (!clause || !mood) return null
  const factText = clause(facts)
  if (!factText) return null
  const tail = TAILS[mood][toneKey(tone)]
  return clean(`${factText} ${tail}`, 500)
}
