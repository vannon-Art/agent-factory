import { test, eq, ok, includes, throws } from '../helpers/harness.mjs'
import { createUnifiedDiff, createDeliveryPatch } from '../../factory/delivery/udiff.mjs'

export const required = [
  'delivery.udiff.modify_hunk',
  'delivery.udiff.new_file',
  'delivery.udiff.deleted_file',
  'delivery.udiff.no_trailing_newline',
  'delivery.udiff.binary_rejected',
  'delivery.udiff.path_traversal_rejected',
]

test('delivery.udiff.identical_empty', () => {
  eq(createUnifiedDiff({ file: 'a.txt', before: 'x\n', after: 'x\n' }), '')
})

test('delivery.udiff.modify_hunk', () => {
  const diff = createUnifiedDiff({ file: 'a.txt', before: 'a\nb\nc\n', after: 'a\nB\nc\n' })
  eq(diff, [
    '--- a/a.txt',
    '+++ b/a.txt',
    '@@ -1,3 +1,3 @@',
    ' a',
    '-b',
    '+B',
    ' c',
    '',
  ].join('\n'))
})

test('delivery.udiff.new_file', () => {
  const diff = createUnifiedDiff({ file: 'neu.txt', before: null, after: 'hallo\nwelt\n' })
  eq(diff, [
    '--- /dev/null',
    '+++ b/neu.txt',
    '@@ -0,0 +1,2 @@',
    '+hallo',
    '+welt',
    '',
  ].join('\n'))
})

test('delivery.udiff.deleted_file', () => {
  const diff = createUnifiedDiff({ file: 'alt.txt', before: 'weg\n', after: null })
  eq(diff, [
    '--- a/alt.txt',
    '+++ /dev/null',
    '@@ -1,1 +0,0 @@',
    '-weg',
    '',
  ].join('\n'))
})

test('delivery.udiff.no_trailing_newline', () => {
  const diff = createUnifiedDiff({ file: 'x.txt', before: 'a\nb', after: 'a\nb\n' })
  eq(diff, [
    '--- a/x.txt',
    '+++ b/x.txt',
    '@@ -1,2 +1,2 @@',
    ' a',
    '-b',
    '\\ No newline at end of file',
    '+b',
    '',
  ].join('\n'))
})

test('delivery.udiff.multiple_hunks', () => {
  const before = 'a\nb\nc\nd\ne\nf\ng\nh\ni\n'
  const after = 'a\nB\nc\nd\ne\nf\ng\nH\ni\n'
  const diff = createUnifiedDiff({ file: 'm.txt', before, after, context: 1 })
  eq(diff, [
    '--- a/m.txt',
    '+++ b/m.txt',
    '@@ -1,3 +1,3 @@',
    ' a',
    '-b',
    '+B',
    ' c',
    '@@ -7,3 +7,3 @@',
    ' g',
    '-h',
    '+H',
    ' i',
    '',
  ].join('\n'))
})

test('delivery.udiff.insert_only', () => {
  const diff = createUnifiedDiff({ file: 'i.txt', before: 'a\nc\n', after: 'a\nb\nc\n', context: 1 })
  eq(diff, [
    '--- a/i.txt',
    '+++ b/i.txt',
    '@@ -1,2 +1,3 @@',
    ' a',
    '+b',
    ' c',
    '',
  ].join('\n'))
})

test('delivery.udiff.binary_rejected', () => {
  throws(() => createUnifiedDiff({ file: 'bin.dat', before: 'a\u0000b', after: 'x\n' }), /Binaer/i)
  throws(() => createUnifiedDiff({ file: 'bin.dat', before: 'x\n', after: 'a\u0000b' }), /Binaer/i)
})

test('delivery.udiff.path_traversal_rejected', () => {
  throws(() => createUnifiedDiff({ file: '../evil.txt', before: null, after: 'x\n' }), /Pfad/i)
  throws(() => createUnifiedDiff({ file: '/abs.txt', before: null, after: 'x\n' }), /Pfad/i)
  throws(() => createUnifiedDiff({ file: 'a/../b.txt', before: null, after: 'x\n' }), /Pfad/i)
  throws(() => createUnifiedDiff({ file: 'a b.txt', before: null, after: 'x\n' }), /Pfad/i)
})

test('delivery.udiff.patch_combines_and_rejects_duplicates', () => {
  const patch = createDeliveryPatch([
    { file: 'a.txt', before: null, after: 'eins\n' },
    { file: 'b.txt', before: null, after: 'zwei\n' },
  ])
  ok(patch.includes('+++ b/a.txt'))
  ok(patch.includes('+++ b/b.txt'))
  throws(() => createDeliveryPatch([
    { file: 'a.txt', before: null, after: 'eins\n' },
    { file: 'a.txt', before: null, after: 'zwei\n' },
  ]), /doppelt/i)
})

test('delivery.udiff.header_only_new_empty_file', () => {
  const diff = createUnifiedDiff({ file: 'leer.txt', before: null, after: '' })
  eq(diff, '--- /dev/null\n+++ b/leer.txt\n')
  const deleted = createUnifiedDiff({ file: 'leer.txt', before: '', after: null })
  eq(deleted, '--- a/leer.txt\n+++ /dev/null\n')
})

test('delivery.udiff.no_nonsense_changes', () => {
  throws(() => createUnifiedDiff({ file: 'a.txt', before: 5, after: 'x\n' }), /Inhalt|ungueltig/i)
  includes(createUnifiedDiff({ file: 'a.txt', before: 'a\n', after: 'a\nb\n' }), '+b')
})
