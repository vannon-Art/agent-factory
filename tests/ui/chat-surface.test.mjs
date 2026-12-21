// Pflichtfaelle fuer die Chat-Oberflaeche: Verstanden-Zeile aus echten Daten,
// ueberholte Fehlschlaege als Geschichte markiert, Fehlertexte ohne Code-Zitat.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, includes, notOk } from '../helpers/harness.mjs'
import { understandingFor, supersededErrorIds } from '../../factory/app/client/chat.mjs'
import { humanError } from '../../factory/runtime/reports.mjs'

export const required = [
  'ui.chat.understanding_line',
  'ui.chat.superseded_error_marked',
  'ui.chat.error_text_plain',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

test('ui.chat.understanding_line', () => {
  const user = { id: 'm1', author: 'user', text: 'Baue ein Schachspiel mit Roguelite-Elementen.' }
  const reply = { id: 'm2', author: 'assistant', role: 'orchestrator', text: 'Fertig.', jobId: 'j1' }
  eq(understandingFor([], 0, 'Shinon'), null)
  eq(understandingFor([user], 0, 'Shinon'), null, 'ohne Antwort noch keine Verstanden-Zeile')
  eq(understandingFor([reply], 0, 'Shinon'), null, 'nur Nutzernachrichten bekommen die Zeile')
  eq(understandingFor([user, reply], 0, 'Shinon'), { who: 'Shinon', goal: 'Baue ein Schachspiel mit Roguelite-Elementen.' })
  eq(understandingFor([user, reply], 0, ''), { who: 'Shinon', goal: 'Baue ein Schachspiel mit Roguelite-Elementen.' }, 'Rueckfall auf die Antwortrolle')
  const long = { id: 'm3', author: 'user', text: 'x'.repeat(200) }
  const clipped = understandingFor([long, reply], 0, 'Shinon')
  eq(clipped.goal.length, 90)
  ok(clipped.goal.endsWith('…'))
  eq(understandingFor([{ id: 'a', author: 'user', text: '' }, reply], 0, ''), null)
})

test('ui.chat.superseded_error_marked', () => {
  const messages = [
    { id: 'm1', author: 'user', text: 'Los.' },
    { id: 'm2', author: 'assistant', status: 'error', text: 'Kein Vertrag.' },
    { id: 'm3', author: 'user', text: 'Nochmal.' },
    { id: 'm4', author: 'assistant', status: 'ok', text: 'Fertig.' },
  ]
  ok(supersededErrorIds(messages).has('m2'), 'alte Fehlermeldung ist ueberholt')
  notOk(supersededErrorIds(messages).has('m4'), 'Antwort ohne Fehler zaehlt nicht')
  eq([...supersededErrorIds([messages[0], messages[1]])].length, 0, 'letzte Fehlermeldung bleibt aktuell')
  const chat = read('factory/app/ChatMessage.jsx')
  includes(chat, 'understandingFor(')
  includes(chat, 'supersededErrorIds(')
  includes(chat, 'ueberholt')
  includes(chat, 'data-testid="message-understood"')
  includes(read('factory/app/ChatView.jsx'), '<ChatMessage')
  includes(read('factory/app/chat-rail.css'), '.message-understood {')
})

test('ui.chat.error_text_plain', () => {
  const text = humanError({ code: 'contract_invalid', error: 'Antwort enthielt keinen gueltigen Ergebnisvertrag' })
  includes(text, 'Ergebnisvertrag')
  notOk(text.includes('contract_invalid'), 'kein Code-Zitat in der Chat-Antwort')
  eq(humanError({ code: 'provider_unavailable', error: '' }), 'Der Anbieter war nicht erreichbar.')
})
