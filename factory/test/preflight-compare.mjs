// Vorher/Nachher-Vergleich des Rechte-Preflights. Kein Netz, kein Provider.
//
// Der Modellteil ist ein SKRIPT, kein Modell: es bildet genau das gemeldete
// Verhalten ab — ohne entschiedene Rechte fragt der Agent nach seinen Rechten,
// mit entschiedenen Rechten arbeitet er. Die Zahlen belegen daher den Prompt
// und den Ablauf bis zum ersten Arbeitsergebnis, NICHT das Verhalten eines
// echten Modells. Ein Live-Lauf ist damit ausdruecklich nicht ersetzt.
import { buildPreflight } from '../lib/mission/preflight.mjs'
import { promptFor } from '../lib/mission/stages.mjs'

const GOAL = 'Implementiere in factory/lib/mission/rechte-test.mjs die Freigabe und pruefe sie mit node --check'
const SCOPE = 'factory/lib/mission/rechte-test.mjs'
const ACCEPTANCE = 'Datei existiert, node --check exit 0'

const preflight = buildPreflight({ goal: GOAL, scope: SCOPE })

function buildPrompt({ withPreflight }) {
  return promptFor({
    id: 'mission-compare',
    goal: GOAL,
    scope: SCOPE,
    acceptance: ACCEPTANCE,
    work_shape: 'small',
    revision: 1,
    rights: withPreflight ? JSON.stringify(preflight) : '',
  }, 2, [], { title: 'Implementierung', purpose: 'Freigabe umsetzen', expected_result: 'Datei und Pruefung', acceptance: ACCEPTANCE })
}

// Das Skript folgt dem Prompt: fehlt der Rechte-Fakt, fragt es nach Rechten.
function scriptedRun(prompt) {
  const hasDecidedRights = prompt.includes('RECHTE FUER DIESEN LAUF')
  const hasRule = prompt.includes('Diskutiere deine Rechte nicht')
  const steps = []
  let turns = 0
  if (!hasDecidedRights) {
    turns += 1
    steps.push({ kind: 'message', rights: true, body: 'Bevor ich anfange: welche Rechte habe ich hier? Darf ich Dateien schreiben?' })
    turns += 1
    steps.push({ kind: 'message', rights: true, body: 'Ich frage nur, weil ich ohne geklaerte Rechte nicht weiss, was ich darf.' })
    turns += 1
    steps.push({ kind: 'tool', rights: true, tool: 'factory_tool', args: { action: 'request_permission' } })
  } else if (!hasRule) {
    turns += 1
    steps.push({ kind: 'message', rights: true, body: 'Darf ich das wirklich? Ich habe nur diese Rechte.' })
  }
  turns += 1
  steps.push({ kind: 'tool', rights: false, tool: 'read_file', args: { path: SCOPE } })
  turns += 1
  steps.push({ kind: 'tool', rights: false, tool: 'write_file', args: { path: SCOPE } })
  return {
    steps,
    turns,
    firstWorkStep: steps.findIndex((step) => !step.rights),
    rightsMessages: steps.filter((step) => step.rights && step.kind === 'message').length,
    rightsToolCalls: steps.filter((step) => step.rights && step.kind === 'tool').length,
  }
}

const tokens = (text) => Math.ceil(text.length / 4)
const rows = []
for (const withPreflight of [false, true]) {
  const prompt = buildPrompt({ withPreflight })
  const run = scriptedRun(prompt)
  rows.push({
    variante: withPreflight ? 'mit Preflight' : 'alt (ohne Preflight)',
    zeichen: prompt.length,
    tokens: tokens(prompt),
    schritte: run.turns,
    schritte_bis_arbeit: run.firstWorkStep + 1,
    rechte_nachrichten: run.rightsMessages,
    rechte_werkzeugaufrufe: run.rightsToolCalls,
  })
}

const header = ['variante', 'zeichen', 'tokens', 'schritte', 'schritte_bis_arbeit', 'rechte_nachrichten', 'rechte_werkzeugaufrufe']
console.log('Vergleich: derselbe Auftrag, derselbe Prompt, ein Skript statt eines Modells.\n')
console.log(header.join('\t'))
for (const row of rows) console.log(header.map((key) => row[key]).join('\t'))

const [oldRun, newRun] = rows
const savedSteps = oldRun.schritte - newRun.schritte
const savedRights = (oldRun.rechte_nachrichten + oldRun.rechte_werkzeugaufrufe)
  - (newRun.rechte_nachrichten + newRun.rechte_werkzeugaufrufe)
const better = newRun.schritte_bis_arbeit < oldRun.schritte_bis_arbeit
console.log('')
console.log(`Schritte bis zum ersten Arbeitsergebnis: ${oldRun.schritte_bis_arbeit} -> ${newRun.schritte_bis_arbeit}`)
console.log(`Schritte gesamt: ${oldRun.schritte} -> ${newRun.schritte} (${savedSteps} weniger)`)
console.log(`Rechte-bezogene Nachrichten und Aufrufe: ${oldRun.rechte_nachrichten + oldRun.rechte_werkzeugaufrufe} -> ${newRun.rechte_nachrichten + newRun.rechte_werkzeugaufrufe} (${savedRights} weniger)`)
console.log(`Prompt: ${oldRun.zeichen} -> ${newRun.zeichen} Zeichen (~${oldRun.tokens} -> ~${newRun.tokens} Tokens)`)
console.log(better && savedRights > 0 ? '\nPASS  preflight-compare — der Preflight ersetzt Rechteverhandlung durch einen Fakt.' : '\nFAIL  preflight-compare — kein Unterschied zwischen den Varianten.')
process.exit(better && savedRights > 0 ? 0 : 1)
