// Crash- und Parallelitaetsprobe fuer den Patcher. Kein Mock: das Kind wird
// nach dem ersten Schreibvorgang per SIGKILL beendet, die Elternpruefung liest
// genau das, was auf der Platte liegt. POSIX-only (SIGKILL).
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { applyBundle } from '../lib/patcher/apply.mjs'
import { listJournals, rollbackJournal } from '../lib/patcher/journal.mjs'

const SELF = fileURLToPath(import.meta.url)
let passed = 0
const failures = []

function check(name, fn) {
  try {
    fn()
    passed += 1
    console.log(`PASS  ${name}`)
  } catch (error) {
    failures.push(`${name}: ${error.message}`)
    console.log(`FAIL  ${name} — ${error.message}`)
  }
}

function eq(actual, expected, what) {
  if (actual !== expected) throw new Error(`${what}: ${JSON.stringify(actual)} != ${JSON.stringify(expected)}`)
}

// Kindmodus: nach dem ersten Schreibvorgang hart sterben. Genau der Fall
// "Strom weg zwischen zwei Journal-Schreibvorgaengen".
if (process.argv[2] === '--child') {
  const root = process.argv[3]
  const bundle = JSON.parse(readFileSync(process.argv[4], 'utf8'))
  applyBundle(root, bundle, {
    afterWrite: ({ index }) => {
      if (index === 0) process.kill(process.pid, 'SIGKILL')
    },
  })
  process.exit(0)
}

if (process.platform === 'win32') {
  console.log('SKIP patch-crash: SIGKILL-Abbruch ist auf Windows kein POSIX-Signal')
  process.exit(0)
}

const tmp = mkdtempSync(path.join(os.tmpdir(), 'factory-patch-crash-'))

function freshRoot(name) {
  const root = path.join(tmp, name)
  mkdirSync(root, { recursive: true })
  writeFileSync(path.join(root, 'a.txt'), 'alpha\n')
  writeFileSync(path.join(root, 'b.txt'), 'beta\n')
  return root
}

function crashAfterFirstWrite(root, id) {
  const bundleFile = path.join(tmp, `${id}.json`)
  writeFileSync(bundleFile, JSON.stringify({
    id,
    files: [
      { path: 'a.txt', edits: [{ find: 'alpha', replace: 'ALPHA' }] },
      { path: 'b.txt', edits: [{ find: 'beta', replace: 'BETA' }] },
    ],
  }))
  return spawnSync(process.execPath, [SELF, '--child', root, bundleFile], { encoding: 'utf8' })
}

check('Kind stirbt nach der ersten Datei', () => {
  const root = freshRoot('crash')
  const result = crashAfterFirstWrite(root, 'crash-a')
  eq(result.signal, 'SIGKILL', 'Signal')
  eq(readFileSync(path.join(root, 'a.txt'), 'utf8'), 'ALPHA\n', 'a.txt nach Absturz')
  eq(readFileSync(path.join(root, 'b.txt'), 'utf8'), 'beta\n', 'b.txt nach Absturz')
})

check('Journal ist nach dem Absturz lesbar und ehrlich', () => {
  const root = path.join(tmp, 'crash')
  const [entry] = listJournals(root)
  if (!entry) throw new Error('kein Journal gefunden')
  eq(entry.state, 'applying', 'Zustand')
  const journal = JSON.parse(readFileSync(entry.file, 'utf8'))
  eq(journal.files[0].wrote, true, 'Datei 0 wrote')
  eq(journal.files[1].wrote, false, 'Datei 1 wrote')
})

check('Rollback uebernimmt den verwaisten Lock und stellt wieder her', () => {
  const root = path.join(tmp, 'crash')
  const [entry] = listJournals(root)
  const result = rollbackJournal(root, entry.file)
  eq(result.restored.includes('a.txt'), true, 'a.txt restauriert')
  eq(readFileSync(path.join(root, 'a.txt'), 'utf8'), 'alpha\n', 'a.txt Inhalt')
  eq(readFileSync(path.join(root, 'b.txt'), 'utf8'), 'beta\n', 'b.txt unangetastet')
  eq(listJournals(root)[0].state, 'rolled_back', 'Journal-Zustand')
})

check('Fremde Aenderung nach dem Absturz wird nicht ueberschrieben', () => {
  const root = freshRoot('foreign')
  crashAfterFirstWrite(root, 'crash-b')
  writeFileSync(path.join(root, 'a.txt'), 'extern\n')
  const [entry] = listJournals(root)
  let failed = null
  try {
    rollbackJournal(root, entry.file)
  } catch (error) {
    failed = error
  }
  if (!failed) throw new Error('Rollback haette ablehnen muessen')
  eq(failed.code, 'patch_failed', 'Fehlercode')
  eq(readFileSync(path.join(root, 'a.txt'), 'utf8'), 'extern\n', 'fremder Inhalt bleibt')
  eq(listJournals(root)[0].state, 'rollback_failed', 'Journal-Zustand')
  eq(listJournals(root)[0].rollbackErrors ?? JSON.parse(readFileSync(entry.file, 'utf8')).rollbackErrors.length, 1, 'ein Fehler')
})

check('Abgeschnittenes Journal ist ein Befund, kein leerer Ordner', () => {
  const root = freshRoot('broken')
  const dir = path.join(root, '.factory-patch', 'kaputt')
  mkdirSync(dir, { recursive: true })
  writeFileSync(path.join(dir, 'journal.json'), '{"id":')
  const [entry] = listJournals(root)
  eq(entry.state, 'unlesbar', 'Zustand')
  if (!entry.error) throw new Error('Fehlertext fehlt')
  let failed = null
  try {
    rollbackJournal(root, entry.file)
  } catch (error) {
    failed = error
  }
  if (!failed) throw new Error('Rollback haette ablehnen muessen')
  eq(failed.code, 'patch_invalid', 'Fehlercode')
})

rmSync(tmp, { recursive: true, force: true })
console.log(`\nPatch-Crash: ${passed} PASS, ${failures.length} FAIL`)
if (failures.length) process.exit(1)
