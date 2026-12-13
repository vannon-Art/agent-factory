// Reine L4-Ableitungen: Briefe aus Board/Delegationen und Level-Aufstiege.
// Kein Browser, keine Store-Instanz, keine erfundenen Daten.
import { register } from 'node:module'

register(new URL('./ui-app-loader.mjs', import.meta.url))
const { deriveLetters, deriveLevelUps, shortText } = await import('../ui/l4-selectors.js')
const { createStore } = await import('../ui/store.js')

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

const board = {
  threads: [
    {
      id: 'thread-1',
      role: 'editor',
      comments: [{ author: 'kuro', body: 'Ein echter Brief fuer die Buehne.' }],
    },
    { id: 'thread-empty', role: 'editor', comments: [] },
  ],
}
const letters = deriveLetters(board, [])
ok('l4.letters_from_board', letters.length === 1 && letters[0].kind === 'note', `count=${letters.length}`)
// `from` ist ein Anzeigename, keine Kennung. Der gespeicherte Autor `kuro`
// loest auf denselben Eintrag auf wie die Rolle und zeigt deshalb Shinon —
// ein alter Rollenwert bricht nicht, aber er bringt auch keinen zweiten Namen
// zurueck.
ok('l4.letter_route_and_text',
  letters[0].from === 'Shinon' && letters[0].to === 'Lhytaria' &&
  letters[0].text.startsWith('Ein echter Brief'),
  `${letters[0].from} → ${letters[0].to}`)
ok('l4.letter_key_stable', deriveLetters(board, [])[0].key === letters[0].key)
ok('l4.letter_key_changes_with_comment',
  deriveLetters({ threads: [{ ...board.threads[0], comments: [...board.threads[0].comments, { author: 'aoi', body: 'Nachtrag.' }] }] }, [])[0].key !== letters[0].key)

const delegated = deriveLetters({ threads: [] }, [{ id: 'ev-1', type: 'job.delegated', role: 'editor', task: 'Prüfe die mobile Ansicht.' }])
ok('l4.letter_from_delegation',
  delegated.length === 1 && delegated[0].kind === 'order' &&
  delegated[0].from === 'Orchestrator' && delegated[0].to === 'Lhytaria',
  `${delegated[0]?.from} → ${delegated[0]?.to}`)
ok('l4.letter_ignores_other_events', deriveLetters({ threads: [] }, [{ id: 'ev-2', type: 'job.running', role: 'editor' }]).length === 0)
ok('l4.letter_short_text', shortText('x'.repeat(200)).length === 110 && shortText('  a\n b  ') === 'a b')

const first = deriveLevelUps(new Map(), { roles: { editor: { level: 2 }, thinker: { level: 0 } } })
ok('l4.level_first_snapshot_does_not_pop', first.raised.length === 0 && first.levels.get('editor') === 2)
const raised = deriveLevelUps(first.levels, { roles: { editor: { level: 3 }, thinker: { level: 1 } } })
ok('l4.level_real_raise',
  raised.raised.length === 1 &&
  raised.raised[0].role === 'editor' && raised.raised[0].level === 3 &&
  raised.levels.get('thinker') === 1)
const flat = deriveLevelUps(raised.levels, { roles: { editor: { level: 3 }, thinker: { level: 1 } } })
ok('l4.level_same_snapshot_does_not_pop', flat.raised.length === 0)
const lower = deriveLevelUps(new Map([['editor', 4]]), { roles: { editor: { level: 2 } } })
ok('l4.level_drop_does_not_pop', lower.raised.length === 0 && lower.levels.get('editor') === 2)

// Retention kann eine ausgewaehlte Session zwischen zwei Polls entfernen.
// Der Store darf dann nicht mit einer toten ID weiterarbeiten.
const store = createStore({
  env: {},
  apiFn: async (url) => {
    if (url === '/api/sessions') return { sessions: [] }
    return {}
  },
})
store.setState({
  sessions: [{ id: 'session-gone', name: 'weg', state: 'active', project: '' }],
  selectedSessionId: 'session-gone',
  optimisticChat: [{ id: 'old', body: 'old' }],
})
await store.refreshDomains(['sessions'])
ok('l4.store_stale_selection_cleared',
  store.getState().selectedSessionId === '' && store.getState().optimisticChat.length === 0,
  JSON.stringify({ selected: store.getState().selectedSessionId, chat: store.getState().optimisticChat.length }))

if (failed) {
  console.log(`L4-Ableitungen rot: ${failed} FAIL`)
  process.exitCode = 1
} else {
  console.log('L4-Ableitungen gruen')
}
