// Strikte Anwendung einer Lieferung auf ein echtes Verzeichnis: erst pruefen,
// dann schreiben. Ein Kontextfehler oder Pfadausbruch darf nichts anfassen.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test, eq, ok, throws } from '../helpers/harness.mjs'
import { createDeliverable } from '../../factory/delivery/deliverable.mjs'
import { applyDeliverableToDirectory } from '../../factory/delivery/fs-apply.mjs'
import { createUnifiedDiff } from '../../factory/delivery/udiff.mjs'

export const required = [
  'delivery.fsapply.applies_modify_and_new',
  'delivery.fsapply.context_mismatch_changes_nothing',
  'delivery.fsapply.path_escape_rejected',
  'delivery.fsapply.deletes_file',
  'delivery.fsapply.invalid_deliverable_rejected',
  'delivery.fsapply.symlink_escape_rejected',
]

const NOW = '2026-12-16T11:00:00.000Z'

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'factory-fsapply-'))
}

function deliverableFor(baseline, result, extra = {}) {
  const files = [...new Set([...Object.keys(baseline), ...Object.keys(result)])]
    .filter((file) => (baseline[file] ?? null) !== (result[file] ?? null))
  const report = {
    summary: 'Die Dateien sind jetzt auf dem neuen Stand.',
    changes: files.map((file) => ({ file, reason: 'Vom Auftrag geaendert.' })),
    tests: [{ name: 'unit', status: 'passed', evidence: 'exit 0' }],
  }
  return createDeliverable({ baseline, result, report, status: 'complete', now: NOW, ...extra })
}

test('delivery.fsapply.applies_modify_and_new', () => {
  const dir = tempDir()
  fs.writeFileSync(path.join(dir, 'a.txt'), 'eins\nzwei\ndrei\n')
  const baseline = { 'a.txt': 'eins\nzwei\ndrei\n' }
  const result = { 'a.txt': 'eins\nZWEI\ndrei\n', 'neu/b.txt': 'hallo\n' }
  const deliverable = deliverableFor(baseline, result)
  const out = applyDeliverableToDirectory(deliverable, dir)
  eq(out.applied.sort(), ['a.txt', 'neu/b.txt'])
  eq(out.removed, [])
  eq(fs.readFileSync(path.join(dir, 'a.txt'), 'utf8'), 'eins\nZWEI\ndrei\n')
  eq(fs.readFileSync(path.join(dir, 'neu/b.txt'), 'utf8'), 'hallo\n')
  fs.rmSync(dir, { recursive: true, force: true })
})

test('delivery.fsapply.context_mismatch_changes_nothing', () => {
  const dir = tempDir()
  fs.writeFileSync(path.join(dir, 'a.txt'), 'eins\nzwei\ndrei\n')
  const deliverable = deliverableFor({ 'a.txt': 'eins\nzwei\ndrei\n' }, { 'a.txt': 'eins\nZWEI\ndrei\n', 'neu.txt': 'da\n' })
  // Andere Datei im Ziel: der Patch passt nicht mehr.
  fs.writeFileSync(path.join(dir, 'a.txt'), 'eins\nFALSCH\ndrei\n')
  throws(() => applyDeliverableToDirectory(deliverable, dir), /Kontext|anwendbar|passt/i)
  eq(fs.readFileSync(path.join(dir, 'a.txt'), 'utf8'), 'eins\nFALSCH\ndrei\n')
  eq(fs.existsSync(path.join(dir, 'neu.txt')), false)
  fs.rmSync(dir, { recursive: true, force: true })
})

test('delivery.fsapply.path_escape_rejected', () => {
  const dir = tempDir()
  const parent = path.dirname(dir)
  const evil = path.basename(dir) + '-evil.txt'
  const good = deliverableFor({}, { 'ok.txt': 'gut\n' })
  const badPatch = createUnifiedDiff({ file: 'ok.txt', before: null, after: 'gut\n' })
    .replace('+++ b/ok.txt', '+++ b/../' + evil)
  const tampered = { ...good, patch: badPatch, files: ['../' + evil] }
  throws(() => applyDeliverableToDirectory(tampered, dir), /ungueltig|Pfad/i)
  eq(fs.existsSync(path.join(parent, evil)), false)
  throws(() => applyDeliverableToDirectory(good, path.join(dir, 'fehlt')), /Zielverzeichnis|existiert|Verzeichnis/i)
  fs.rmSync(dir, { recursive: true, force: true })
})

test('delivery.fsapply.deletes_file', () => {
  const dir = tempDir()
  fs.writeFileSync(path.join(dir, 'alt.txt'), 'weg damit\n')
  fs.writeFileSync(path.join(dir, 'bleibt.txt'), 'bleibt\n')
  const deliverable = deliverableFor({ 'alt.txt': 'weg damit\n' }, { 'alt.txt': null })
  const out = applyDeliverableToDirectory(deliverable, dir)
  eq(out.removed, ['alt.txt'])
  eq(out.applied, [])
  eq(fs.existsSync(path.join(dir, 'alt.txt')), false)
  eq(fs.readFileSync(path.join(dir, 'bleibt.txt'), 'utf8'), 'bleibt\n')
  fs.rmSync(dir, { recursive: true, force: true })
})

test('delivery.fsapply.invalid_deliverable_rejected', () => {
  const dir = tempDir()
  throws(() => applyDeliverableToDirectory(null, dir), /ungueltig|Objekt/i)
  throws(() => applyDeliverableToDirectory({ id: 'dlv-x', createdAt: NOW, status: 'complete', patch: '', report: {}, files: ['a.txt'] }, dir), /ungueltig|Bericht|Patch/i)
  eq(fs.readdirSync(dir), [])
  fs.rmSync(dir, { recursive: true, force: true })
})

test('delivery.fsapply.symlink_escape_rejected', () => {
  const dir = tempDir()
  const outside = tempDir()
  // Windows braucht fuer Verzeichnis-Links eine Junction; kein stiller Skip mehr.
  fs.symlinkSync(outside, path.join(dir, 'link'), process.platform === 'win32' ? 'junction' : 'dir')
  const deliverable = deliverableFor({}, { 'link/x.txt': 'ausbruch\n' })
  throws(() => applyDeliverableToDirectory(deliverable, dir), /Pfad|Symlink|Zielverzeichnis/i)
  eq(fs.existsSync(path.join(outside, 'x.txt')), false)
  fs.rmSync(dir, { recursive: true, force: true })
  fs.rmSync(outside, { recursive: true, force: true })
})
