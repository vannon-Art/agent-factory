// Pflichtfaelle fuer das Nachrichten-Gate: Kopf als Satz, ruhiger Rumpf,
// Mindestwoerter, Zeilenbreite, Bildsprache, Trailer-Verbot, Merge-Erklaerung
// und Dev-Tagebuch. Kein CLI-Aufruf, nur die exportierten Regeln.
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import {
  trailerProblem,
  headerProblem,
  bodyProblem,
  wordCount,
  bodyWordProblem,
  satzProblem,
  bildspracheProblem,
  sammlungProblem,
  messageProblem,
  diaryProblem,
  MIN_BODY_WORDS,
} from '../../devtools/gates/message-gate.mjs'

const GOOD_HEADER = 'Die Doku zieht die Missions-UI und ihre Belege nach.'
const GOOD_BODY = [
  'Der Rumpf erklaert jede Aenderung in vollstaendigen Saetzen und traegt',
  'dabei mindestens ein Bild wie ein Fenster zur Werkstatt.',
  '',
  'Die Pflichtfaelle sichern die Regel, damit kein Lauf still gruen wird',
  'und jede Aenderung einen klaren Beleg bekommt.',
  '',
  'Der Kopf bleibt ein Satz, der Rumpf bleibt ruhig und lesbar, und die',
  'Pruefungen greifen genau dort, wo ein Fehler sonst durchrutschen wuerde.',
  '',
  'Jeder Absatz beginnt mit einem Grossbuchstaben und endet mit einem',
  'Satzzeichen, so wie ein sauberer Bericht es von jedem Autor verlangt.',
  '',
  'So bleibt die Nachricht ein ruhiger Bericht statt einer Liste aus',
  'Stichworten, und der Leser findet den Grund fuer jede Zeile.',
].join('\n')
const GOOD_MESSAGE = `${GOOD_HEADER}\n\n${GOOD_BODY}`
const MERGE_HEADER = 'Merge branch feature in sammel.'
const MERGE_COLLECTION_BODY = [
  'Gesammelt wurde die Missions-UI mit ihren Pflichtfaellen und Belegen,',
  'und der Gedanke dahinter war ein ruhiger Weg von der Eingabe bis zur',
  'Anzeige wie ein sauberer Fluss durch die Werkstatt.',
  '',
  'Das aendert den Alltag, weil jede Aenderung jetzt sichtbar und',
  'pruefbar bleibt und kein Lauf mehr still gruen endet.',
  '',
  'Die Pflichtfaelle decken die Liste, den Start, die ehrlichen Fehler',
  'und den Abgleich nach einem Ereignis ab, damit die Oberflaeche nicht',
  'auf ein Neuladen wartet.',
  '',
  'Jeder Absatz traegt einen klaren Satz, und der Leser sieht sofort,',
  'warum eine Aenderung noetig war und welcher Beleg sie stuetzt.',
  '',
  'So bleibt der Merge eine Geschichte statt eines Etiketts auf dem Stapel.',
].join('\n')

export const required = [
  'devtools.message.good_passes',
  'devtools.message.empty_message',
  'devtools.message.header_rules',
  'devtools.message.header_prefix_and_merge',
  'devtools.message.header_trailer',
  'devtools.message.body_trailer_and_comment',
  'devtools.message.body_structure_and_blanks',
  'devtools.message.word_count_boundaries',
  'devtools.message.body_line_rules',
  'devtools.message.sentence_rules',
  'devtools.message.bildsprache_rules',
  'devtools.message.collection_rules',
  'devtools.message.diary_rules',
  'devtools.message.comment_lines_ignored',
  'devtools.message.message_body_failures',
  'devtools.message.merge_message_requires_collection',
  'devtools.message.diary_entry_missing_parts',
  'devtools.message.merge_prefix_and_length',
]

test('devtools.message.good_passes', () => {
  eq(wordCount(GOOD_BODY) >= MIN_BODY_WORDS, true, 'guter Rumpf mussmindestens 100 Woerter haben')
  eq(messageProblem(GOOD_MESSAGE), [])
  eq(trailerProblem('Ein normaler Satz ohne Anhang.'), '')
})

test('devtools.message.empty_message', () => {
  eq(messageProblem(''), ['Die Nachricht ist leer.'])
  eq(messageProblem('   \n\n  '), ['Die Nachricht ist leer.'])
  eq(messageProblem('# nur ein Kommentar'), ['Die Nachricht ist leer.'])
})

test('devtools.message.header_rules', () => {
  includes(headerProblem(''), 'Kopfzeile fehlt')
  const tooLong = `A${' b'.repeat(40)}.`
  ok(tooLong.length > 72, 'Testkopf muss laenger als 72 Zeichen sein')
  includes(headerProblem(tooLong), 'Zeichen (max. 72)')
  includes(headerProblem('die Werkstatt laeuft autonom.'), 'Grossbuchstaben')
  includes(headerProblem('Die Werkstatt laeuft autonom'), 'Satzzeichen')
  includes(headerProblem('Kurz.'), 'zu kurz')
})

test('devtools.message.header_prefix_and_merge', () => {
  includes(headerProblem('feat: Missions-UI startet Missionen.'), 'Prefix-Stichwort')
  includes(headerProblem('fix: ein Fehler wird behoben.'), 'Prefix-Stichwort')
  includes(headerProblem('docs/readme aktualisiert.'), 'Prefix-Stichwort')
  includes(headerProblem('Merge a b'), 'Quelle und Ziel')
  includes(headerProblem('Merge: Zweig feature in sammel eingegliedert.'), 'Prefix-Stichwort')
  eq(headerProblem('Merge branch feature into main.'), '')
  const longMerge = `Merge branch '${'x'.repeat(60)}' into sammel.`
  ok(longMerge.length > 72, 'Merge-Kopf muss laenger als 72 Zeichen sein')
  includes(headerProblem(longMerge), 'Zeichen (max. 72)')
})

test('devtools.message.header_trailer', () => {
  includes(trailerProblem('Co-Authored-By: Jemand <x@example.com>'), 'Co-Authored-By')
  includes(trailerProblem('Generated with Codebuff'), 'Generated with')
  includes(trailerProblem('🤖 Generated with Codebuff'), 'Generated with')
  includes(trailerProblem('noreply@codebuff'), 'noreply@codebuff')
  includes(headerProblem('Generated with Codebuff.'), 'Verbotener Trailer')
})

test('devtools.message.body_trailer_and_comment', () => {
  const problems = bodyProblem(`Ein sauberer Satz.\nCo-Authored-By: Jemand <x@example.com>`)
  eq(problems.length, 1)
  includes(problems[0], 'Verbotener Trailer')
  const comment = `${GOOD_MESSAGE}\n# Generated with Codebuff`
  includes(messageProblem(comment).join(' '), 'Verbotener Trailer')
})

test('devtools.message.body_structure_and_blanks', () => {
  includes(messageProblem(`${GOOD_HEADER}\n${GOOD_BODY}`).join(' '), 'fehlt die Leerzeile')
  includes(messageProblem(`${GOOD_HEADER}\n\n\n${GOOD_BODY}`).join(' '), 'mehr als eine Leerzeile')
  includes(messageProblem(GOOD_HEADER).join(' '), 'mindestens 100')
  includes(messageProblem(`${GOOD_HEADER}\n\nNur ein kurzer Satz.`).join(' '), 'mindestens 100')
})

test('devtools.message.word_count_boundaries', () => {
  eq(MIN_BODY_WORDS, 100)
  eq(wordCount(''), 0)
  eq(wordCount('  eins  zwei\n drei '), 3)
  eq(bodyWordProblem('x '.repeat(99)), 'Der Rumpf hat 99 Woerter (mindestens 100): er muss jede Aenderung des Commits erklaeren — was, warum und welcher Beleg sie traegt.')
  eq(bodyWordProblem('x '.repeat(100)), '')
  eq(bodyWordProblem('x '.repeat(101)), '')
})

test('devtools.message.body_line_rules', () => {
  const long = 'x'.repeat(101)
  const problems = bodyProblem(long)
  eq(problems.length, 1)
  includes(problems[0], '101 Zeichen (max. 100)')
  eq(bodyProblem('x'.repeat(100)), [])
  const url = `https://example.com/${'a'.repeat(130)}`
  ok(url.length > 100)
  eq(bodyProblem(`Siehe ${url}`), [])
})

test('devtools.message.sentence_rules', () => {
  const lower = satzProblem('klein geschrieben und ohne Anfang.')
  includes(lower.join(' '), 'Satzanfang ohne Grossbuchstaben')
  const open = satzProblem('Dieser Absatz endet nicht')
  includes(open.join(' '), 'Absatz ohne Satzschluss')
  eq(satzProblem('- Punkt eins\n* Punkt zwei\n# Titel\nGeaenderte Dateien: a.mjs\nSchritt 1 (abc123): Text'), [])
  const quote = satzProblem('Ein Zitat beginnt mit einem Grossbuchstaben.')
  eq(quote, [])
})

test('devtools.message.bildsprache_rules', () => {
  includes(bildspracheProblem('Ein Bericht ohne Vergleich und ohne Bild.'), 'Bildsprache fehlt')
  eq(bildspracheProblem('Das wirkt bildlich gesprochen sofort.'), '')
  eq(bildspracheProblem('Das ist wie eine Werkstatt.'), '')
  eq(bildspracheProblem('Es wirkt als ob der Schalter faellt.'), '')
  eq(bildspracheProblem('Gleichsam ein Fenster zur Regel.'), '')
  includes(messageProblem(`${GOOD_HEADER}\n\n${'Ein Satz ohne Bild und ohne Vergleich. '.repeat(15)}`).join(' '), 'Bildsprache fehlt')
})

test('devtools.message.collection_rules', () => {
  eq(sammlungProblem(GOOD_HEADER, GOOD_BODY), [])
  const problems = sammlungProblem(MERGE_HEADER, GOOD_BODY)
  eq(problems.length, 3)
  includes(problems.join(' '), 'gesammelt wurde')
  includes(problems.join(' '), 'Gedanke')
  includes(problems.join(' '), 'aendert')
  eq(sammlungProblem(MERGE_HEADER, MERGE_COLLECTION_BODY), [])
  eq(sammlungProblem('Merge branch feature into main.', 'Hier steht gesammelt wurde, der Gedanke und was sich aendert.'), [])
})

test('devtools.message.diary_rules', () => {
  const body = 'Die Aenderung wirkt wie ein Schalter, weil sie den Fehler sofort zeigt.'
  const headline = 'Der Schalter faellt jetzt sichtbar.'
  const source = { hash: 'abcdef1234567890', headline, body, files: ['factory/app/App.jsx'] }
  const diary = `Dev-Tagebuch:\n${headline}\n${body}\n${source.files[0]}`
  eq(diaryProblem(diary, [source]), [])
  const missing = diaryProblem(`${headline}\n${body}`, [source])
  includes(missing.join(' '), 'Merge-Tagebuch fehlt')
  const absentHeadline = diaryProblem('Dev-Tagebuch:\nEtwas anderes.', [source])
  includes(absentHeadline.join(' '), `Schritt "${headline}"`)
  includes(absentHeadline.join(' '), 'Body von abcdef12')
  includes(absentHeadline.join(' '), 'Datei "factory/app/App.jsx"')
})

test('devtools.message.comment_lines_ignored', () => {
  eq(messageProblem(`${GOOD_MESSAGE}\n# Ein harmloser Kommentar`), [])
  eq(messageProblem(`# Kommentar oben\n${GOOD_HEADER}\n\n${GOOD_BODY}`), [])
})

test('devtools.message.message_body_failures', () => {
  const body = `${'Ein Satz mit Grund und Bild wie ein Fenster bleibt ruhig. '.repeat(10)}\n\nklein geschrieben ohne Anfang.`
  const problems = messageProblem(`${GOOD_HEADER}\n\n${body}`)
  includes(problems.join(' '), 'Satzanfang ohne Grossbuchstaben')
  const lines = bodyProblem(`Kurz.\n${'y'.repeat(105)}`)
  eq(lines.length, 1)
  includes(lines[0], '105 Zeichen (max. 100)')
})

test('devtools.message.merge_message_requires_collection', () => {
  const missing = messageProblem(`${MERGE_HEADER}\n\n${GOOD_BODY}`)
  includes(missing.join(' '), 'Merge-Erklaerung fehlt')
  const okMerge = messageProblem(`${MERGE_HEADER}\n\n${MERGE_COLLECTION_BODY}`)
  eq(okMerge, [])
})

test('devtools.message.diary_entry_missing_parts', () => {
  const noReason = { hash: '1111222233334444', headline: 'Ein Schritt ohne Grund.', body: 'Ein Satz wie ein Bild.', files: ['a.mjs'] }
  const problems = diaryProblem('Dev-Tagebuch:\nEin Schritt ohne Grund.\nEin Satz wie ein Bild.\na.mjs', [noReason])
  includes(problems.join(' '), 'Begruendung')
  const bodyWithoutImage = { hash: '5555666677778888', headline: 'Ein Schritt ohne Bild.', body: 'Die Aenderung wirkt sofort, weil sie den Fehler zeigt.', files: [] }
  const noImage = diaryProblem('Dev-Tagebuch:\nEin Schritt ohne Bild.\nDie Aenderung wirkt sofort, weil sie den Fehler zeigt.', [bodyWithoutImage])
  includes(noImage.join(' '), 'Bildsprache fehlt')
  ok(!noImage.join(' ').includes('Datei "'), 'ohne Dateien darf keine Datei-Klage entstehen')
})

test('devtools.message.merge_prefix_and_length', () => {
  includes(headerProblem('Merge: Zweig test in sammel eingegliedert.'), 'Prefix-Stichwort')
  includes(headerProblem('Merge: Zweig test in sammel eingegliedert'), 'Prefix-Stichwort')
  includes(headerProblem('Merge: etwas anderes.'), 'Prefix-Stichwort')
  includes(headerProblem('feat/Missions-UI startet Missionen.'), 'Prefix-Stichwort')
  eq(headerProblem('Merge branch test in sammel.'), '')
  includes(headerProblem(`Merge branch '${'y'.repeat(66)}' into sammel.`), 'Zeichen (max. 72)')
})
