// Eingangsentscheidung als reine Funktion: keine DB, kein Netz, kein Zustand.
//
// Die Regeln sind eine Leiter, keine Zahlenreihe. Jede Sprosse beantwortet
// genau eine Frage, in dieser Reihenfolge:
//
//   1. Hat der Nutzer die Line erzwungen?
//   2. Braucht der Auftrag mehr Kontext, als ein Prompt traegt?
//   3. Steht ein STARKES Missionswort im Auftrag (Refactor, Migration, ...)?
//   4. Braucht die Antwort Werkzeuge (Datei/Code)?
//   5. Ist es eine Frage?              -> Chat, auch wenn "Plan" drinsteht.
//   6. Steht ein schwaches Missionswort im Auftrag (Plan, Stufen, Agenten)?
//   7. Ist es eine Handlung (Verb oder "bitte/soll/muss")?
//   8. Sonst: eine Nachricht. Der Chat antwortet.
//
// "Klein" ist damit keine Zeichenzahl, sondern "keine Absicht, etwas zu
// aendern". Die Reihenfolge ist die Logik; jede Sprosse hat einen Test.
import { badRequest } from '../domain/errors.mjs'
import { prefilter } from './prefilter.mjs'

export const LANES = Object.freeze(['chat', 'quick', 'mission'])

// Eine Frage oder ein kleiner Auftrag darf so lang sein wie ein Prompt traegt.
// Darueber ist es ein Rechercheauftrag und braucht Werkzeuge.
export const CHAT_MAX = 600

// Stark: der Auftrag braucht fast immer mehrere Schritte, Rollen oder eine
// Abnahme. Diese Woerter schlagen sogar eine Frage — "Refactor die
// Auth-Schicht?" ist ein Auftrag mit Fragezeichen, kein Chat.
const STRONG_MISSION = /\b(pipeline|mehrschritt\w*|refactor\w*|migrat\w*|deploy\w*|release|audit|architektur|schwarm|umfassend\w*)\b/i

// Schwach: nur im Aussagesatz ein Missionssignal. "Was ist der Plan fuer
// morgen?" ist eine Frage, "Erstelle einen Plan" ein Auftrag.
const WEAK_MISSION = /\b(stufen?|mehrere|plan|komplett\w*|agenten|ganze[srn]?)\b/i

// Code im Text heisst: die Antwort braucht Werkzeuge. Der Chat-Modus hat keine,
// also ist das ein kurzer Job und keine Direktantwort. Datei vor Frage: "Was
// steht in config.json?" sieht keine Datei und wuerde raten.
const FILE_HINT = /`|\.(?:mjs|js|json|md|ts|tsx|css|html|yml|yaml|sh)\b/i

// Absoluter Pfad (Windows-Laufwerk oder mindestens drei POSIX-Segmente, damit
// Routen wie /api/board keine Freigabe ausloesen).
const ABS_PATH = /(?:[A-Za-z]:\\|\/(?:[\w.\-]+\/){2,}[\w.\-]*)/

const QUESTION_WORDS = /^(was|wer|wie|warum|wieso|weshalb|welche[srn]?|wo|wann|kannst du|kann man|gibt es|ist es|sind wir|erkl[äa]r\w*|zeig\w*|status|wie ?viel)\b/i

// Handlungsverben. Die Endungen sind Pflicht, wo der Stamm sonst ein Nomen
// waere ("bau" in "Baum", "start" in "Start"); der Imperativ ohne Endung
// ("Mach das Fenster zu") bleibt erlaubt. Eine deutsche Morphologie ist das
// nicht — eine Heuristik mit bekannten Kanten, keine Grammatik.
const ACTION_WORDS = /\b(?:fix(?:e|en|st|t)?|reparier(?:e|en|st|t)?|änder(?:e|n|st|t)?|aender(?:e|n|st|t)?|change|rename|update|pull|anpass(?:e|en|st|t)?|bearbeit(?:e|en|st|t)?|optimier(?:e|en|st|t)?|verbesser(?:e|n|st|t)?|erweiter(?:e|n|st|t)?|aktualisier(?:e|en|st|t)?|setz(?:e|en|st|t)?|ergänz(?:e|en|st|t)?|ergaenz(?:e|en|st|t)?|add|hinzufüg(?:e|en|st|t)?|hinzufueg(?:e|en|st|t)?|entfern(?:e|en|st|t)?|lösch(?:e|en|st|t)?|loesch(?:e|en|st|t)?|schreib(?:e|en|st|t)?|bau(?:e|en|st|t)?|implementier(?:e|en|st|t)?|installier(?:e|en|st|t)?|start(?:e|en|st|et|est)|stopp(?:e|en|st|t)?|prüf(?:e|en|st|t)?|pruef(?:e|en|st|t)?|test(?:e|en|st|t)?|commit|push|benenn(?:e|en|st|t)?|umbenenn(?:e|en|st|t)?|verschieb(?:e|en|st|t)?|korrigier(?:e|en|st|t)?|mach(?:e|en|st|t)?|beheb(?:e|en|st|t)?|erstell(?:e|en|st|t)?|füg(?:e|en|st|t)?|fueg(?:e|en|st|t)?|öffne(?:n|st|t)?|oeffne(?:n|st|t)?|schließ(?:e|en|st|t)?|schliess(?:e|en|st|t)?|speicher(?:e|n|st|t)?|lad(?:e|en|st|t)?|send(?:e|en|st|t)?|schick(?:e|en|st|t)?|lies|nimm)\b/i

// Auftragsabsicht ohne Imperativ: "bitte", "soll", "muss" sind keine Frage und
// keine Plauderei. Sie halten den kurzen Auftrag aus dem Chat.
const INTENT_WORDS = /\b(soll\w*|muss|möchte|moechte|brauche)\b/i

// Die Lane sagt, wie viel Struktur noetig ist. Die Rolle sagt, wer den
// kurzen Auftrag zuerst anfassen soll. Beides ist eine Heuristik auf dem
// Auftragstext, keine zweite Aufgabenplanung: der Agent darf im Job weiter
// delegieren oder an eine andere Rolle verweisen.
const TEST_INTENT = /\b(test(?:e|en|est|et)?|prüf(?:e|en|st|t)?|pruef(?:e|en|st|t)?|verifizier(?:e|en|st|t)?|review|abnahme|audit)\b/i
const RESEARCH_INTENT = /\b(was steht|untersuche|untersuchen|analysiere|analysieren|recherchier(?:e|en|st|t)?|recherche|finde|finden|suche|suchen|lies|lesen|zeig(?:e|en)?|wo ist|wo liegt)\b/i
const PLAN_INTENT = /\b(plane|planen|entwirf|entwerfen|konzipier(?:e|en|st|t)?|strategie|architektur)\b/i

// Kleine, konkrete Aufgaben sollen nicht durch dieselbe Sieben-Stationen-
// Maschine laufen wie ein Umbau. Die Form ist ein Hinweis an den Plan, keine
// zweite Stufenwahrheit: die Runtime skippt weiterhin jede Stufe ohne Schritt.
const DEEP_SHAPE = /\b(architektur|migration|migrier(?:e|en|st|t)?|refactor\w*|release|deploy\w*|komplett\w*|umfassend\w*|mehrere (?:systeme|module|dienste)|pipeline|mission)\b/i
const SMALL_SHAPE = /\b(typo|klein\w*|eine datei|einzelne datei|kurz\w*|schnell\w*|umbenenn\w*|benenn\w*|kommentar)\b/i

export function suggestRole(task) {
  const text = String(task || '')
  if (TEST_INTENT.test(text)) return 'test-agent'
  if (PLAN_INTENT.test(text)) return 'thinker'
  // Ein Dateiname allein macht noch keine Recherche: "fix typo in README"
  // bleibt ein Editierauftrag, "was steht in README?" nicht. Die Recherche
  // steht vor dem Verb: "analysiere nach einem pull" ist zuerst Lesen, auch
  // wenn "pull" als Handlung im Satz steht.
  if (RESEARCH_INTENT.test(text) || FILE_HINT.test(text)) return 'code-searcher'
  if (ACTION_WORDS.test(text)) return 'editor'
  return 'editor'
}

export function classifyMissionShape(task) {
  const text = String(task || '')
  if (DEEP_SHAPE.test(text)) return 'deep'
  // Ein einzelnes Wort wie "klein" macht aus einer 14.000-Zeichen-Spezifikation
  // keine kleine Aufgabe. Die Laenge ist die harte Grenze; das Signal darf
  // nur innerhalb eines kurzen Auftrags nach unten ziehen.
  if (text.length <= 280) return 'small'
  if (text.length <= 600 && SMALL_SHAPE.test(text)) return 'small'
  return 'standard'
}

export function shapeGuide(shape) {
  if (shape === 'small') {
    return 'Klein: 1-3 Schritte, keine kuenstliche Parallelitaet. Plan-Review und Haertung nur, wenn der Auftrag sie wirklich braucht; Endabnahme bleibt Pflicht.'
  }
  if (shape === 'deep') {
    return 'Tief: Zerlege in belastbare, parallele Arbeitspakete; nutze Review und Haertung, wo Risiko oder Evidenz es verlangen. Keine Schritte als Dekoration.'
  }
  return 'Standard: 3-6 Schritte, Abhaengigkeiten statt Reihenfolge um der Reihenfolge willen; Review nur bei echtem Risiko.'
}

export function classifyLane({ task, context = '', mode = '', role = '' } = {}) {
  // Der Vorfilter uebersetzt Tool-Syntax in einen Auftrag. Der Text, den die
  // Leiter danach liest, enthaelt kein rohes Kommando mehr.
  const pre = prefilter(task)
  const text = pre.text
  if (!text) throw badRequest('Auftrag fehlt')
  const lines = text.split('\n').length
  const chosen = String(mode || '').trim().toLowerCase()
  if (chosen) {
    if (!LANES.includes(chosen)) throw badRequest(`mode muss ${LANES.join(', ')} sein`)
    // Ein erzwungener Chat ist immer noch ein Chat: ein 300-kB-Text geht
    // nicht als "kurze Frage" an den Provider.
    if (chosen === 'chat' && (text.length > CHAT_MAX || lines > 5)) {
      throw badRequest(`chat ist fuer kurze Fragen (max ${CHAT_MAX} Zeichen, 5 Zeilen)`)
    }
    return {
      lane: chosen,
      reason: 'explizit',
      role: chosen === 'quick' ? suggestRole(text) : chosen === 'mission' ? 'orchestrator' : '',
      task: text,
      intent: pre.intent,
      command: pre.command,
    }
  }
  if (String(role || '').trim().toLowerCase() === 'orchestrator') {
    return { lane: 'mission', reason: 'Rolle orchestrator', role: 'orchestrator', task: text, intent: pre.intent, command: pre.command }
  }
  if (text.length > CHAT_MAX || lines > 5 || text.includes('```')) {
    return { lane: 'mission', reason: 'Umfang braucht Stufen', role: 'orchestrator', task: text }
  }
  const strong = text.match(STRONG_MISSION)
  if (strong) return { lane: 'mission', reason: `Schluesselwort: ${strong[0].toLowerCase()}`, role: 'orchestrator', task: text }

  // Der Vorfilter hat ein Kommando erkannt. Diese Entscheidung steht vor der
  // Chat-Frage: "git status" ist ein Auftrag, kein Satz zum Plaudern.
  if (pre.lane) {
    return { lane: pre.lane, reason: pre.reason, role: pre.role, task: pre.text, intent: pre.intent, command: pre.command }
  }

  const full = context ? `${text}\n${String(context)}` : text
  if (FILE_HINT.test(full)) return { lane: 'quick', reason: 'Datei oder Code', role: suggestRole(text), task: text }

  // Ein absoluter Pfad im Satz ist die Zugriffsfreigabe: die Runtime bindet
  // ihn als lesenden Workspace und startet einen Lese-Job (siehe intake.mjs).
  // Die Vorschau sagt dieselbe Entscheidung, die runIntake dann ausfuehrt.
  if (ABS_PATH.test(text)) return { lane: 'quick', reason: 'Zugriffspfad', role: 'code-searcher', task: text }

  // Recherche braucht Werkzeuge, auch als Frage formuliert. "Analysiere die
  // main" und "Kannst du analysieren, was..." sind kein Chat: der Chat sieht
  // keine Dateien und wuerde raten oder den Nutzer nach einem Job fragen.
  const researchIntent = text.match(RESEARCH_INTENT)
  if (researchIntent) return { lane: 'quick', reason: `Recherche (${researchIntent[0].toLowerCase()})`, role: suggestRole(text), task: text }

  if (text.endsWith('?') || QUESTION_WORDS.test(text)) return { lane: 'chat', reason: 'Frage', role: '', task: text }

  const weak = text.match(WEAK_MISSION)
  if (weak) return { lane: 'mission', reason: `Schluesselwort: ${weak[0].toLowerCase()}`, role: 'orchestrator', task: text }

  const action = text.match(ACTION_WORDS)
  if (action) return { lane: 'quick', reason: `Auftrag (${action[0]})`, role: suggestRole(text), task: text }
  if (INTENT_WORDS.test(text)) return { lane: 'quick', reason: 'Auftragsabsicht', role: suggestRole(text), task: text }

  return { lane: 'chat', reason: 'Nachricht ohne Auftrag', role: '', task: text }
}
