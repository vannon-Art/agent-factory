// Buehnen-Dialog ohne Browser: Dauerformel, Farbzuordnung je Identitaet und
// Ableitung der Wechsel aus echten Board-/Event-Zeilen. Kein DOM, kein Timer,
// kein Math.random — dieselbe Eingabe ergibt dieselbe Ausgabe.
import { register } from 'node:module'

register(new URL('./ui-app-loader.mjs', import.meta.url))
const {
  deriveDialogues,
  readingMs,
  colorForIdentity,
  identityKeyOf,
  DIALOGUE_MAX_TURNS,
  DIALOGUE_TTL_MS,
  DIALOGUE_BASE_MS,
  DIALOGUE_PER_CHAR_MS,
  DIALOGUE_MIN_MS,
  DIALOGUE_MAX_MS,
} = await import('../ui/l4-selectors.js')
import fs from 'node:fs'

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

// --- 1. Dauerformel ------------------------------------------------------
ok('dialog.duration_floor_empty', readingMs('') === DIALOGUE_MIN_MS, `${readingMs('')} ms`)
ok('dialog.duration_floor_short', readingMs('Kurz.') === DIALOGUE_MIN_MS, `${readingMs('Kurz.')} ms`)
ok('dialog.duration_formula', readingMs('x'.repeat(34)) === DIALOGUE_BASE_MS + DIALOGUE_PER_CHAR_MS * 34,
  `${readingMs('x'.repeat(34))} ms bei 34 Zeichen`)
ok('dialog.duration_mid', readingMs('x'.repeat(100)) === 8000, `${readingMs('x'.repeat(100))} ms bei 100 Zeichen`)
ok('dialog.duration_ceiling', readingMs('x'.repeat(400)) === DIALOGUE_MAX_MS, `${readingMs('x'.repeat(400))} ms`)
ok('dialog.duration_monotone',
  readingMs('x'.repeat(50)) <= readingMs('x'.repeat(51)) &&
  readingMs('x'.repeat(150)) <= readingMs('x'.repeat(151)),
  'laengere Zeile ist nie kuerzer')

// --- 2. Farbe je Identitaet ---------------------------------------------
const guildA = { key: 'stub/model-a', name: 'Lhytaria', role: 'editor' }
const guildB = { key: 'stub/model-b', name: 'Vannon', role: 'main' }
const colorA = colorForIdentity(guildA)
const colorB = colorForIdentity(guildB)
ok('dialog.color_stable_same_identity',
  colorA.accent === colorForIdentity({ key: 'stub/model-a' }).accent && colorA.hue === colorA.hue,
  colorA.accent)
ok('dialog.color_independent_of_order',
  colorForIdentity(guildB).accent === colorForIdentity({ role: 'main', name: 'Vannon', key: 'stub/model-b' }).accent,
  colorB.accent)
ok('dialog.color_differs_between_identities', colorA.accent !== colorB.accent, `${colorA.accent} != ${colorB.accent}`)
ok('dialog.color_has_paper_and_ink',
  Boolean(colorA.paper) && Boolean(colorA.ink) && Boolean(colorA.strip) && colorA.ink !== colorA.paper,
  `${colorA.paper} / ${colorA.ink}`)
ok('dialog.identity_key_from_key', identityKeyOf(guildA) === 'stub/model-a', identityKeyOf(guildA))
const selectorSource = fs.readFileSync(new URL('../ui/l4-selectors.js', import.meta.url), 'utf8')
ok('dialog.colors_without_random', !selectorSource.includes('Math.random('), 'kein Math.random() in l4-selectors.js')

// --- 3. Dialog aus Board-Kommentaren ------------------------------------
const comments = [
  { author: 'editor', body: 'Der Schnitt ist gesetzt.', at: '2026-12-10T11:59:00.000Z' },
  { author: 'crosscheck', body: 'Dann pruefe ich die Kante.', at: '2026-12-10T11:59:05.000Z' },
  { author: 'editor', body: 'Nimm den zweiten Beleg dazu.', at: '2026-12-10T11:59:10.000Z' },
]
const board = { threads: [{ id: 't-1', role: 'orchestrator', comments }] }
const turns = deriveDialogues({ board, now: Date.parse('2026-12-10T12:00:00.000Z') })
ok('dialog.board_builds_turns', turns.length === 3, `${turns.length} Turns`)
ok('dialog.board_text_is_real',
  turns.map((turn) => turn.text).join('|') === comments.map((c) => c.body).join('|'),
  turns.map((turn) => turn.text).join(' / '))
ok('dialog.alternates_speakers',
  turns[0].role === 'editor' && turns[1].role === 'crosscheck' && turns[2].role === 'editor',
  turns.map((turn) => turn.role).join(' > '))
ok('dialog.answer_names_next_speaker',
  turns[0].toRole === 'crosscheck' && turns[1].toRole === 'editor' && turns[2].toRole === 'crosscheck',
  `${turns[0].toRole}, ${turns[1].toRole}, ${turns[2].toRole}`)
ok('dialog.turn_carries_duration',
  turns.every((turn) => turn.durationMs === readingMs(turn.text)),
  `${turns.map((turn) => turn.durationMs).join(', ')}`)

const single = deriveDialogues({
  board: { threads: [{ id: 't-2', role: 'crosscheck', comments: [{ author: 'editor', body: 'Ein Satz allein.', at: '2026-12-10T11:59:30.000Z' }] }] },
  now: Date.parse('2026-12-10T12:00:00.000Z'),
})
ok('dialog.single_sentence_stays_single', single.length === 1 && single[0].text === 'Ein Satz allein.', single[0]?.text)
ok('dialog.single_sentence_uses_thread_recipient', single[0]?.toRole === 'crosscheck', single[0]?.toRole)

const far = deriveDialogues({
  board: {
    threads: [{
      id: 't-3',
      comments: [
        { author: 'editor', body: 'Frueh.', at: '2026-12-10T10:00:00.000Z' },
        { author: 'crosscheck', body: 'Spaet.', at: '2026-12-10T10:02:30.000Z' },
      ],
    }],
  },
  now: Date.parse('2026-12-10T10:03:00.000Z'),
})
ok('dialog.window_splits_distant_sentences',
  far.length === 2 && far[0].toRole === '' && far[1].toRole === '',
  far.map((turn) => turn.toRole).join(','))

// --- 4. Deckel und Alter ------------------------------------------------
const manyBase = Date.parse('2026-12-10T11:59:00.000Z')
const many = []
for (let index = 0; index < 40; index += 1) {
  many.push({ author: index % 2 ? 'editor' : 'crosscheck', body: `Satz ${index}.`, at: new Date(manyBase + index * 1000).toISOString() })
}
const capped = deriveDialogues({ board: { threads: [{ id: 't-4', comments: many }] }, now: Date.parse('2026-12-10T12:00:00.000Z') })
ok('dialog.queue_is_capped', capped.length <= DIALOGUE_MAX_TURNS, `${capped.length} <= ${DIALOGUE_MAX_TURNS}`)
ok('dialog.queue_keeps_newest',
  capped.length > 0 && capped.at(-1).text === 'Satz 39.',
  capped.at(-1)?.text)

const now = Date.parse('2026-12-10T12:00:00.000Z')
const stale = deriveDialogues({
  board: { threads: [{ id: 't-5', comments: [{ author: 'editor', body: 'Alter Satz.', at: '2026-12-10T11:50:00.000Z' }] }] },
  now,
})
ok('dialog.stale_turns_dropped', stale.length === 0, `TTL ${DIALOGUE_TTL_MS} ms`)

// --- 5. Gilden-Identitaet neben Cast-Figur ------------------------------
const guild = {
  team: [{
    id: 'identity-1', key: 'stub/model-a', name: 'Lhytaria', role: 'editor',
    roleLabel: 'Die Edit-Expertin', model: 'model-a', provider: 'stub', level: 7,
  }],
}
const scoped = deriveDialogues({
  board: { threads: [{ id: 't-6', comments: [{ author: 'editor', body: 'Nur eine Stimme.', at: '2026-12-10T11:59:40.000Z' }] }] },
  guild,
  now,
})
ok('dialog.guild_name_is_speaker', scoped[0]?.speaker === 'Lhytaria', scoped[0]?.speaker)
ok('dialog.cast_name_stays_visible', scoped[0]?.castName === 'Lhytaria' && Boolean(scoped[0]?.castAccent), scoped[0]?.castName)
ok('dialog.color_comes_from_guild_identity',
  scoped[0]?.identityKey === 'stub/model-a' && scoped[0]?.color.accent === colorA.accent,
  scoped[0]?.identityKey)
ok('dialog.guild_meta_carried',
  scoped[0]?.level === 7 && scoped[0]?.model === 'model-a' && scoped[0]?.roleLabel === 'Die Edit-Expertin',
  `${scoped[0]?.level} / ${scoped[0]?.model}`)

// --- 6. Events und Idle-Fallback ---------------------------------------
const eventTurns = deriveDialogues({
  board: { threads: [] },
  recentEvents: [
    { id: 11, t: '2026-12-10T11:59:00.000Z', type: 'board.answered', data: { role: 'crosscheck', body: 'Antwort aus dem Ereignis.' } },
  ],
  now,
})
ok('dialog.event_text_used',
  eventTurns.length === 1 && eventTurns[0].text === 'Antwort aus dem Ereignis.' && eventTurns[0].role === 'crosscheck',
  eventTurns[0]?.text)

// Derselbe Satz kommt einmal aus dem Board und einmal aus dem Event. Der
// Schluessel darf nicht an der Quelle haengen, sonst spricht die Buehne ihn
// zweimal: erst als Event-Turn, dann als Board-Turn.
const sameLine = 'Ein Satz aus zwei Quellen.'
const fromBoardOnly = deriveDialogues({
  board: { threads: [{ id: 't-8', role: 'crosscheck', comments: [{ author: 'editor', body: sameLine, at: '2026-12-10T11:59:00.000Z' }] }] },
  now,
})
const fromEventOnly = deriveDialogues({
  board: { threads: [] },
  recentEvents: [{ id: 77, t: '2026-12-10T11:59:00.000Z', type: 'board.comment', data: { role: 'editor', body: sameLine } }],
  now,
})
ok('dialog.id_independent_of_source',
  fromBoardOnly.length === 1 && fromEventOnly.length === 1 && fromBoardOnly[0].id === fromEventOnly[0].id,
  `${fromBoardOnly[0]?.id} == ${fromEventOnly[0]?.id}`)

const idle = deriveDialogues({ board: { threads: [] }, recentEvents: [], idleDialog: { speaker: 'Vannon', text: 'Ein ruhiger Satz.' }, now })
ok('dialog.idle_sentence_preserved',
  idle.length === 1 && idle[0].text === 'Ein ruhiger Satz.' && idle[0].speaker === 'Vannon',
  idle[0]?.text)

const empty = deriveDialogues({ board: { threads: [{ id: 'leer', comments: [] }] }, recentEvents: [], now })
ok('dialog.no_source_no_turn', empty.length === 0, 'leere Quellen erfinden keinen Satz')

// Technischer Schutt aus der Quelle wird zur ruhigen Zeile verdichtet und
// nie roh auf der Buehne gespielt.
const dirtyTurns = deriveDialogues({
  board: {
    threads: [{
      id: 't-9', role: 'crosscheck',
      comments: [{ author: 'editor', body: 'Plan sb-01..sb-06 in 3 Teamaufträge zerlegt; out/x.json fehlt (ENOENT), 5/6 Steps offen.', at: '2026-12-10T11:59:50.000Z' }],
    }],
  },
  now,
})
ok('dialog.debris_becomes_cozy',
  dirtyTurns.length === 1 && !dirtyTurns[0].text.includes('ENOENT') && !dirtyTurns[0].text.includes('/') && dirtyTurns[0].text.includes('drei'),
  dirtyTurns[0]?.text)

if (failed) {
  console.log(`Buehnen-Dialog rot: ${failed} FAIL`)
  process.exitCode = 1
} else {
  console.log('Buehnen-Dialog gruen')
}
