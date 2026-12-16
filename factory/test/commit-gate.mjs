#!/usr/bin/env node
// Die Pipeline ist mechanisch: kein Autofix-Job, keine Heil-Stage. Der lokale
// Commit-Gate blockiert offene Eskalationen im globalen und in den Workspace-
// Stores, normalisiert Metadaten und loest nur mit ausdruecklicher Notiz auf.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
let pass = 0
let fail = 0
const check = (name, ok, detail = '') => {
  if (ok) { pass += 1; console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`) }
  else { fail += 1; console.error(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}
const tmp = () => mkdtempSync(path.join(os.tmpdir(), 'commit-gate-'))
const run = (args, { db = null, data = null } = {}) => {
  const env = { ...process.env }
  delete env.FACTORY_DB
  delete env.FACTORY_DATA_DIR
  if (db) env.FACTORY_DB = db
  if (data) env.FACTORY_DATA_DIR = data
  return spawnSync(process.execPath, ['factory/tools/commit-gate.mjs', ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 20000,
    env,
  })
}
const output = (result) => `${result.stdout || ''}${result.stderr || ''}`
const makeDb = (file) => {
  mkdirSync(path.dirname(file), { recursive: true })
  const db = new DatabaseSync(file)
  db.exec(`CREATE TABLE escalations (
    id TEXT PRIMARY KEY, mission_id TEXT, job_id TEXT, cause TEXT, evidence TEXT,
    severity TEXT, owner TEXT, next_action TEXT, state TEXT, created_at TEXT, resolved_at TEXT
  )`)
  return db
}
const insert = (db, row) => db.prepare(
  `INSERT INTO escalations(id, cause, evidence, severity, owner, next_action, state, created_at)
   VALUES (?, ?, ?, ?, ?, ?, 'open', ?)`,
).run(row.id, row.cause ?? 'gate_failed', row.evidence ?? 'factory/test/commit-gate.mjs:1', row.severity ?? 'normal', row.owner ?? 'orchestrator', row.next_action ?? 'reparieren', '2026-12-14T00:00:00.000Z')

// 1. Pipeline ohne AI-Autofix: die GitHub-CI ist die einzige Wahrheit.
const yaml = readFileSync(path.join(ROOT, '.github', 'workflows', 'ci.yml'), 'utf8')
check('commit.ci_no_autofix', !/^autofix:/m.test(yaml) && !/stage: heal/m.test(yaml) && !/ci-autofix/.test(yaml) && !existsSync(path.join(ROOT, 'factory', 'tools', 'ci-autofix.mjs')), 'kein autofix/heal/Datei')
check('commit.ci_mechanical_gate', /^  gate:/m.test(yaml) && /npm run test:full/.test(yaml) && /^  separated:/m.test(yaml), 'gate + separated')
const hook = readFileSync(path.join(ROOT, '.githooks', 'pre-commit'), 'utf8')
check('commit.hook_present', /commit-gate\.mjs/.test(hook) && !/verify\.mjs/.test(hook), 'nur Eskalation, Tests am Pre-Push')

// 2. Konfigurierte, aber fehlende DB ist ein Fehler
const missingDir = tmp()
const missing = run(['--check'], { db: path.join(missingDir, 'missing.db') })
check('commit.missing_db_fails', missing.status === 2 && /fehlt/.test(output(missing)), `Exit ${missing.status}`)

// 3. Bestehende DB ohne Tabelle ist ein Fehler
const emptyDir = tmp()
const empty = path.join(emptyDir, 'empty.db')
const emptyHandle = new DatabaseSync(empty)
emptyHandle.exec('CREATE TABLE unrelated (id TEXT)')
emptyHandle.close()
const noTable = run(['--check'], { db: empty })
check('commit.missing_table_fails', noTable.status === 2 && /Tabelle escalations fehlt/.test(output(noTable)), `Exit ${noTable.status}`)

// 4. Offene, gueltige Eskalation blockiert
const dir1 = tmp()
const db1 = path.join(dir1, 'factory.db')
const handle1 = makeDb(db1)
insert(handle1, { id: 'esc-1' })
handle1.close()
const blocked = run(['--check'], { db: db1 })
check('commit.open_blocks', blocked.status === 1 && /BLOCK to resolve/.test(output(blocked)), `Exit ${blocked.status}`)
check('commit.blocks_with_id', /esc-1/.test(output(blocked)) && /reparieren/.test(output(blocked)), 'ID und naechste Aktion')

// 5. Resolve braucht Notiz, dann frei
const noNote = run(['--resolve', 'esc-1'], { db: db1 })
check('commit.resolve_requires_note', noNote.status === 2 && /--note/.test(output(noNote)), `Exit ${noNote.status}`)
const resolved = run(['--resolve', 'esc-1', '--note', 'Ursache behoben'], { db: db1 })
const checkDb = new DatabaseSync(db1)
const row = checkDb.prepare('SELECT state, resolved_at FROM escalations WHERE id = ?').get('esc-1')
checkDb.close()
check('commit.resolve_writes', resolved.status === 0 && row?.state === 'resolved' && row?.resolved_at, `${row?.state} / ${row?.resolved_at}`)
const after = run(['--check'], { db: db1 })
check('commit.resolved_passes', after.status === 0 && /pass/i.test(output(after)), `Exit ${after.status}`)

// 6. Fehlende Pflichtfelder: normalisieren, aber nicht erfinden
const dir2 = tmp()
const db2 = path.join(dir2, 'factory.db')
const handle2 = makeDb(db2)
insert(handle2, { id: 'esc-2', evidence: '', owner: '', next_action: '', severity: 'kaputt', cause: '  gate_failed  ' })
handle2.close()
const invalid = run(['--check', '--normalize'], { db: db2 })
check('commit.normalize_metadata', /nicht normalisierbar: evidence/.test(output(invalid)) && invalid.status === 1, `Exit ${invalid.status}`)
const verifyDb = new DatabaseSync(db2)
const normalized = verifyDb.prepare('SELECT owner, severity, cause FROM escalations WHERE id = ?').get('esc-2')
verifyDb.close()
check('commit.normalize_fields', normalized?.owner === 'orchestrator' && normalized?.severity === 'normal' && normalized?.cause === 'gate_failed', JSON.stringify(normalized))
const refuse = run(['--resolve', 'esc-2', '--note', 'passt'], { db: db2 })
check('commit.resolve_refuses_invalid', refuse.status === 1 && /nicht normalisierbar/.test(output(refuse)), `Exit ${refuse.status}`)

// 7. Workspace-Store wird gescannt und kann aufgeloest werden
const wsRoot = tmp()
const data = path.join(wsRoot, 'data')
const globalDb = makeDb(path.join(data, 'factory.db'))
globalDb.close()
const wsDb = path.join(data, 'stores', 'ws1', 'factory.db')
const wsHandle = makeDb(wsDb)
insert(wsHandle, { id: 'esc-ws', cause: 'workspace_gate', next_action: 'workspace reparieren' })
wsHandle.close()
const wsBlocked = run(['--check'], { data })
check('commit.workspace_blocks', wsBlocked.status === 1 && /stores\/ws1/.test(output(wsBlocked)) && /esc-ws/.test(output(wsBlocked)), `Exit ${wsBlocked.status}`)
const wsResolved = run(['--resolve', 'esc-ws', '--note', 'Workspace behoben'], { data })
const wsCheck = new DatabaseSync(wsDb)
const wsRow = wsCheck.prepare('SELECT state FROM escalations WHERE id = ?').get('esc-ws')
wsCheck.close()
check('commit.workspace_resolves', wsResolved.status === 0 && wsRow?.state === 'resolved', `${wsRow?.state}`)

// 8. JSON und Pre-Push
const emptyRoot = tmp()
const emptyData = path.join(emptyRoot, 'data')
const emptyGlobal = makeDb(path.join(emptyData, 'factory.db'))
emptyGlobal.close()
const json = run(['--check', '--json'], { data: emptyData })
check('commit.json_shape', json.status === 0 && JSON.parse(json.stdout).ok === true, JSON.parse(json.stdout).blocked)
const prepush = readFileSync(path.join(ROOT, '.githooks', 'pre-push'), 'utf8')
check('commit.prepush_gate', /commit-gate\.mjs/.test(prepush), 'zweite Sperre')

// 9. Nachrichten-Gate: Satz im Kopf, ruhiger Rumpf, keine Trailer.
const messageDir = tmp()
const messageFile = (text) => {
  const file = path.join(messageDir, `msg-${Math.random().toString(16).slice(2)}.txt`)
  writeFileSync(file, text)
  return file
}
const message = (text) => spawnSync(process.execPath, ['factory/tools/message-gate.mjs', '--file', messageFile(text)], {
  cwd: ROOT, encoding: 'utf8', timeout: 20000,
})
const sentence = 'Der Sammelzweig traegt jeden Commit.'
// Pflichtgate: der Rumpf hat mindestens 100 Woerter und erklaert jede
// Aenderung. Der gute Fall traegt deshalb einen vollen Erklaerungsrumpf.
const longBody = Array.from({ length: 12 }, (_, i) =>
  `Satz ${i + 1} erklaert eine Aenderung mit Grund und Beleg aus dem Lauf.`).join('\n')
  + '\nBildlich gesprochen traegt der Sammelzweig die Commits wie ein Flussbett das Wasser.'
const plainBody = Array.from({ length: 13 }, (_, i) =>
  `Satz ${i + 1} erklaert eine Aenderung mit Grund und Beleg aus dem Lauf.`).join('\n')
const mergeBody = longBody + '\nGesammelt wurde der Inhalt des Zweigs.\nDer Gedanke dahinter war die Pruefbarkeit.\nDas aendert die Ablage zu einer Chronik.'
const good = message(`${sentence}\n\n${longBody}\n`)
check('commit.message_gate_accepts_sentence', good.status === 0 && /pass/.test(output(good)), `Exit ${good.status}: ${output(good)}`)
const shortBody = message(`${sentence}\n\nGrund: ein Zweig, eine Basis.\n`)
check('commit.message_gate_requires_100_words', shortBody.status === 1 && /mindestens 100/.test(output(shortBody)), `Exit ${shortBody.status}: ${output(shortBody)}`)
const noBody = message(`${sentence}\n`)
check('commit.message_gate_requires_body', noBody.status === 1 && /mindestens 100/.test(output(noBody)), `Exit ${noBody.status}: ${output(noBody)}`)
const trailer = message(`${sentence}\n\nGenerated with Codebuff\n`)
check('commit.message_gate_trailer', trailer.status === 1 && /Trailer/.test(output(trailer)), `Exit ${trailer.status}: ${output(trailer)}`)
const coauthor = message(`${sentence}\n\nCo-Authored-By: Codebuff <noreply@codebuff.com>\n`)
check('commit.message_gate_coauthor', coauthor.status === 1 && /Trailer/.test(output(coauthor)), `Exit ${coauthor.status}`)
// Regression: ein Trailer als Kommentarzeile (`# Generated with ...`) darf
// nicht durchrutschen — mit `commit.cleanup=whitespace/verbatim` landet er
// sonst im Commit, obwohl das Gate ihn als Vorlage-Kommentar wegfilterte.
const hashTrailer = message(`${sentence}\n\n${longBody}\n\n# Generated with Muse\n`)
check('commit.message_gate_hash_trailer', hashTrailer.status === 1 && /Trailer/.test(output(hashTrailer)), `Exit ${hashTrailer.status}: ${output(hashTrailer)}`)
const hashCoauthor = message(`${sentence}\n\n${longBody}\n\n# Co-Authored-By: jemand\n`)
check('commit.message_gate_hash_coauthor', hashCoauthor.status === 1 && /Trailer/.test(output(hashCoauthor)), `Exit ${hashCoauthor.status}: ${output(hashCoauthor)}`)
const hyphenTrailer = message(`${sentence}\n\nGenerated-by Muse\n`)
check('commit.message_gate_hyphen_trailer', hyphenTrailer.status === 1 && /Trailer/.test(output(hyphenTrailer)), `Exit ${hyphenTrailer.status}: ${output(hyphenTrailer)}`)
// Harmlose Kommentarzeilen der Vorlage bleiben erlaubt.
const hashComment = message(`${sentence}\n\n${longBody}\n\n# Bitte kurz halten\n`)
check('commit.message_gate_hash_comment_ok', hashComment.status === 0, `Exit ${hashComment.status}: ${output(hashComment)}`)
const noPeriod = message('Sammelzweig traegt jeden Commit\n')
check('commit.message_gate_requires_sentence', noPeriod.status === 1 && /Satz/.test(output(noPeriod)), `Exit ${noPeriod.status}: ${output(noPeriod)}`)
const oneLine = message(`${sentence}\nGrund: ein Zweig.\n`)
check('commit.message_gate_body_blank_line', oneLine.status === 1 && /Leerzeile/.test(output(oneLine)), `Exit ${oneLine.status}`)
const merge = message(`Merge pull request #4 from vannon-Art/merge/rc-0.0.1\n\n${mergeBody}\n`)
check('commit.message_gate_merge_header', merge.status === 0, `Exit ${merge.status}: ${output(merge)}`)
const featSlug = message(`feat/queue-fix behebt den Datenverlust.\n\n${longBody}\n`)
check('commit.message_gate_forbids_feat_prefix', featSlug.status === 1 && /Stichwort/.test(output(featSlug)), `Exit ${featSlug.status}: ${output(featSlug)}`)
const mergeSlug = message(`merge/sammlung geht weiter.\n\n${mergeBody}\n`)
check('commit.message_gate_forbids_merge_slug', mergeSlug.status === 1 && /Stichwort/.test(output(mergeSlug)), `Exit ${mergeSlug.status}: ${output(mergeSlug)}`)
const noBild = message(`${sentence}\n\n${plainBody}\n`)
check('commit.message_gate_requires_bildsprache', noBild.status === 1 && /Bildsprache/.test(output(noBild)), `Exit ${noBild.status}: ${output(noBild)}`)
const fragBody = plainBody + '\nBildlich gesprochen traegt der Zweig die Schritte wie ein Flussbett das Wasser.\n\ndie aenderung ist fertig ohne satzschluss'
const fragments = message(`${sentence}\n\n${fragBody}\n`)
check('commit.message_gate_requires_complete_sentences', fragments.status === 1 && /Grossbuchstaben|vollstaendiger Satz/.test(output(fragments)), `Exit ${fragments.status}: ${output(fragments)}`)
const mergeNoExplain = message(`Merge: Zweig x in sammel eingegliedert.\n\n${longBody}\n`)
check('commit.message_gate_merge_requires_explanation', mergeNoExplain.status === 1 && /Merge-Erklaerung/.test(output(mergeNoExplain)), `Exit ${mergeNoExplain.status}: ${output(mergeNoExplain)}`)
// Merge ohne Tagebuch: der Body ist zu kurz, das Pflichtgate blockt.
const mergeShort = message('Merge: Zweig x in sammel eingegliedert.\n')
check('commit.message_gate_merge_requires_diary', mergeShort.status === 1 && /mindestens 100/.test(output(mergeShort)), `Exit ${mergeShort.status}: ${output(mergeShort)}`)
// Tagebuch-Pruefung als reine Funktion: der Body muss die Quell-Bodies
// woertlich enthalten, jeden Schritt mit Kopfzeile nennen, jede Datei
// nennen und je Schritt eine Begruendung tragen — sonst ist der Merge
// kein Tagebuch, sondern eine Aufzaehlung ohne Geschichte.
const { diaryProblem } = await import('../tools/message-gate.mjs')
const diaryBodyText = 'Der Schritt aendert die Datei, weil das Gate sonst wie ein offenes Tor still durchlaeuft.'
const sammlungSaetze = 'Gesammelt wurde der Schritt. Der Gedanke dahinter war die Pruefbarkeit. Das aendert die Ablage.'
const diaryOk = diaryProblem(
  `Merge: Zweig x in sammel eingegliedert.\n\nDev-Tagebuch: Gesammelt wurde der Schritt abc1234. Der Gedanke dahinter war die Pruefbarkeit. Das aendert die Ablage.\n\nSchritt 1 (abc1234): Der Schritt aendert die Datei.\n\n${diaryBodyText}\n\nGeaenderte Dateien: factory/tools/message-gate.mjs.`,
  [{ hash: 'abc1234', headline: 'Der Schritt aendert die Datei.', body: diaryBodyText, files: ['factory/tools/message-gate.mjs'] }],
)
check('commit.message_gate_diary_contains_bodies', diaryOk.length === 0, diaryOk.join('; ') || 'woertlich enthalten')
const diaryMissing = diaryProblem('Merge: Zweig x in sammel eingegliedert.\n\nNur eine Zusammenfassung ohne die Bodies.', [{ hash: 'abc1234', headline: 'Der Schritt aendert die Datei.', body: diaryBodyText, files: ['factory/tools/message-gate.mjs'] }])
check('commit.message_gate_diary_missing_blocks', diaryMissing.length > 0 && diaryMissing.some((p) => /Tagebuch/.test(p)), diaryMissing.join('; ') || 'kein Befund')
const diaryNoFile = diaryProblem(
  `Merge: Zweig x in sammel eingegliedert.\n\nDev-Tagebuch: ${sammlungSaetze}\n\nSchritt 1 (abc1234): Der Schritt aendert die Datei.\n\n${diaryBodyText}`,
  [{ hash: 'abc1234', headline: 'Der Schritt aendert die Datei.', body: diaryBodyText, files: ['factory/tools/message-gate.mjs'] }],
)
check('commit.message_gate_diary_names_files', diaryNoFile.length === 1 && /Datei/.test(diaryNoFile[0]), diaryNoFile.join('; ') || 'kein Befund')
const diaryNoReason = diaryProblem(
  `Merge: Zweig x in sammel eingegliedert.\n\nDev-Tagebuch: ${sammlungSaetze}\n\nSchritt 1 (abc1234): Der Schritt aendert die Datei.\n\nDie Datei wurde wie ein frischer Anstrich geaendert und der Test laeuft.\n\nGeaenderte Dateien: factory/tools/message-gate.mjs.`,
  [{ hash: 'abc1234', headline: 'Der Schritt aendert die Datei.', body: 'Die Datei wurde wie ein frischer Anstrich geaendert und der Test laeuft.', files: ['factory/tools/message-gate.mjs'] }],
)
check('commit.message_gate_diary_requires_reason', diaryNoReason.length === 1 && /Begruendung/.test(diaryNoReason[0]), diaryNoReason.join('; ') || 'kein Befund')
const commitMsg = readFileSync(path.join(ROOT, '.githooks', 'commit-msg'), 'utf8')
check('commit.commit_msg_hook',
  /message-gate\.mjs/.test(commitMsg) && (statSync(path.join(ROOT, '.githooks', 'commit-msg')).mode & 0o111) !== 0,
  'Hook gerufen und ausfuehrbar')
check('commit.prepush_sammel_only', /refs\/heads\/main/.test(prepush) && /sammel/.test(prepush), 'main nur ueber sammel')

for (const dir of [dir1, dir2, emptyDir, missingDir, wsRoot, emptyRoot, messageDir]) rmSync(dir, { recursive: true, force: true })
console.log(`\n${pass} PASS, ${fail} FAIL`)
process.exit(fail ? 1 : 0)
