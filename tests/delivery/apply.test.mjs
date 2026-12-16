import { test, eq, ok, throws } from '../helpers/harness.mjs'
import { createUnifiedDiff } from '../../factory/delivery/udiff.mjs'
import { parseUnifiedDiff, applyUnifiedDiff, patchFiles } from '../../factory/delivery/apply.mjs'

export const required = [
  'delivery.apply.roundtrip_modify',
  'delivery.apply.roundtrip_new_and_delete',
  'delivery.apply.no_newline_roundtrip',
  'delivery.apply.context_mismatch_rejected',
  'delivery.apply.hunk_count_mismatch_rejected',
  'delivery.apply.path_traversal_rejected',
  'delivery.apply.malformed_patch_rejected',
]

test('delivery.apply.roundtrip_modify', () => {
  const patch = createUnifiedDiff({ file: 'a.txt', before: 'a\nb\nc\n', after: 'a\nB\nc\n' })
  const applied = applyUnifiedDiff({ 'a.txt': 'a\nb\nc\n' }, patch)
  eq(applied.files, { 'a.txt': 'a\nB\nc\n' })
  eq(applied.changed, ['a.txt'])
})

test('delivery.apply.roundtrip_new_and_delete', () => {
  const patch = createUnifiedDiff({ file: 'alt.txt', before: 'weg\n', after: null })
    + createUnifiedDiff({ file: 'neu.txt', before: null, after: 'hallo\n' })
  eq(patchFiles(patch), ['alt.txt', 'neu.txt'])
  const applied = applyUnifiedDiff({ 'alt.txt': 'weg\n' }, patch)
  eq(applied.files, { 'alt.txt': null, 'neu.txt': 'hallo\n' })
  eq(applied.changed, ['alt.txt', 'neu.txt'])
})

test('delivery.apply.no_newline_roundtrip', () => {
  const addNewline = createUnifiedDiff({ file: 'x.txt', before: 'a\nb', after: 'a\nb\n' })
  eq(applyUnifiedDiff({ 'x.txt': 'a\nb' }, addNewline).files['x.txt'], 'a\nb\n')
  const dropNewline = createUnifiedDiff({ file: 'x.txt', before: 'a\nb\n', after: 'a\nb' })
  eq(applyUnifiedDiff({ 'x.txt': 'a\nb\n' }, dropNewline).files['x.txt'], 'a\nb')
})

test('delivery.apply.empty_new_file_roundtrip', () => {
  const patch = createUnifiedDiff({ file: 'leer.txt', before: null, after: '' })
  const applied = applyUnifiedDiff({}, patch)
  eq(applied.files, { 'leer.txt': '' })
  const removed = createUnifiedDiff({ file: 'leer.txt', before: '', after: null })
  eq(applyUnifiedDiff({ 'leer.txt': '' }, removed).files, { 'leer.txt': null })
})

test('delivery.apply.context_mismatch_rejected', () => {
  const patch = createUnifiedDiff({ file: 'a.txt', before: 'a\nb\nc\n', after: 'a\nB\nc\n' })
  throws(() => applyUnifiedDiff({ 'a.txt': 'a\nX\nc\n' }, patch), /Kontext/i)
})

test('delivery.apply.hunk_count_mismatch_rejected', () => {
  const good = createUnifiedDiff({ file: 'a.txt', before: 'a\nb\nc\n', after: 'a\nB\nc\n' })
  const bad = good.replace('@@ -1,3 +1,3 @@', '@@ -1,4 +1,3 @@')
  ok(bad !== good)
  throws(() => parseUnifiedDiff(bad), /Hunk|Zaehl/i)
  const badNew = good.replace('@@ -1,3 +1,3 @@', '@@ -1,3 +1,4 @@')
  throws(() => parseUnifiedDiff(badNew), /Hunk|Zaehl/i)
})

test('delivery.apply.path_traversal_rejected', () => {
  const evil = [
    '--- a/../evil.txt',
    '+++ b/../evil.txt',
    '@@ -0,0 +1,1 @@',
    '+boese',
    '',
  ].join('\n')
  throws(() => parseUnifiedDiff(evil), /Pfad/i)
  const abs = [
    '--- /dev/null',
    '+++ b//tmp/evil.txt',
    '@@ -0,0 +1,1 @@',
    '+boese',
    '',
  ].join('\n')
  throws(() => parseUnifiedDiff(abs), /Pfad/i)
})

test('delivery.apply.malformed_patch_rejected', () => {
  throws(() => parseUnifiedDiff('hello world'), /ungueltig/i)
  throws(() => parseUnifiedDiff('--- a/x\n+++ b/y\n@@ -1,1 +1,1 @@\n-a\n+b\n'), /ungueltig|Pfad/i)
  throws(() => parseUnifiedDiff('--- a/x\n+++ b/x\n@@ -1,1 +1,1 @@\n-a\n'), /Hunk|Zaehl/i)
  throws(() => applyUnifiedDiff({}, 'kaputt'), /ungueltig/i)
  throws(() => applyUnifiedDiff({}, ''), /leer|ungueltig/i)
})

test('delivery.apply.new_file_existing_rejected', () => {
  const patch = createUnifiedDiff({ file: 'neu.txt', before: null, after: 'x\n' })
  throws(() => applyUnifiedDiff({ 'neu.txt': 'alt\n' }, patch), /existiert/i)
})

test('delivery.apply.delete_missing_rejected', () => {
  const patch = createUnifiedDiff({ file: 'weg.txt', before: 'x\n', after: null })
  throws(() => applyUnifiedDiff({}, patch), /fehlt/i)
})

test('delivery.apply.atomic_on_second_file_error', () => {
  const patch = createUnifiedDiff({ file: 'a.txt', before: 'a\n', after: 'A\n' })
    + createUnifiedDiff({ file: 'b.txt', before: 'b\n', after: 'B\n' })
  const baseline = { 'a.txt': 'a\n', 'b.txt': 'X\n' }
  throws(() => applyUnifiedDiff(baseline, patch), /Kontext/i)
  eq(baseline, { 'a.txt': 'a\n', 'b.txt': 'X\n' })
})

test('delivery.apply.tampered_added_line_detected_by_compare', () => {
  const good = createUnifiedDiff({ file: 'a.txt', before: 'a\n', after: 'b\n' })
  const tampered = good.replace('+b', '+c')
  const applied = applyUnifiedDiff({ 'a.txt': 'a\n' }, tampered)
  eq(applied.files['a.txt'], 'c\n')
  ok(applied.files['a.txt'] !== 'b\n')
})
