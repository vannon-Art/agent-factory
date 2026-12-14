// Prompt-Groesse und Abschlussfloskel des LLM-Aufrufs.
//
// Eine Quelle der Wahrheit fuer die Prompt-Groesse: UTF-8-Bytes des ganzen
// Nachrichten-Arrays, nicht Zeichen. `content.length` oder ein einmal vor der
// Schleife gemessener Wert sind eine Luege ueber den aktuellen Prompt: der
// waechst durch FINAL_PROMPT, stepHook-Notizen, Assistant-Antworten und jedes
// Tool-Ergebnis. Wer damit routet, schickt einen zu kleinen Kontext an das
// naechste Modell und stirbt am Provider statt an einer sauberen Umleitung.

export function promptBytesOf(messages) {
  return Buffer.byteLength(JSON.stringify(Array.isArray(messages) ? messages : []), 'utf8')
}

export const FINAL_PROMPT = [
  'Das Werkzeugbudget ist erschoepft. Rufe keine Tools mehr auf.',
  'Fasse jetzt die bereits gelesenen Befunde als vollstaendigen Report zusammen',
  'und beende mit genau einem gueltigen CONTRACT-JSON-Block gemaess Vorgabe.',
  'Fehlende Belege werden als offen markiert, nicht geraten.',
].join(' ')
