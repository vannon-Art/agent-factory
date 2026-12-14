// Vertrag der atomaren Patch-Schnittstelle. Kein Netz, kein Provider, kein
// Nur Dateien in temporaeren Roots. Die drei echten Bundles werden
// ausschliesslich strukturell geladen — ihr Anwendungsstand ist nicht Teil
// dieses Vertrags.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { removeTree } from './lib/tmp-cleanup.mjs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  applyBundle, listJournals, loadBundles, planBundle, planSeries, rollbackJournal,
  safeRelativePath, sha256, validateBundle, verifyBundle,
} from '../lib/patcher.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const roots = []
let failed = 0

const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

const tempRoot = () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'factory-patch-'))
  roots.push(dir)
  return dir
}

const writeText = (root, rel, text) => {
  const abs = path.join(root, ...rel.split('/'))
  mkdirSync(path.dirname(abs), { recursive: true })
  writeFileSync(abs, text)
  return abs
}

const readText = (root, rel) => readFileSync(path.join(root, ...rel.split('/')), 'utf8')
const hashFile = (root, rel) => sha256(readFileSync(path.join(root, ...rel.split('/'))))
const hasJournalDir = (root) => existsSync(path.join(root, '.factory-patch'))

const codeOf = (fn) => {
  try {
    fn()
    return 'no_throw'
  } catch (error) {
    return error.code || 'no_code'
  }
}

const bundleOf = (id, files) => ({ id, title: id, files })

const editOf = (rel, find, replace, extra = {}) => ({
  path: rel,
  edits: [{ find, replace }],
  ...extra,
})

try {
  // 1-3: Plan ist eine Leseprobe. Er darf nichts anfassen und muss stabil sein.
  {
    const root = tempRoot()
    writeText(root, 'a.txt', 'alpha\nbeta\n')
    const bundle = bundleOf('test-plan', [editOf('a.txt', 'beta', 'BETA')])
    const before = hashFile(root, 'a.txt')
    const first = planBundle(root, bundle)
    const second = planBundle(root, bundle)
    ok('plan.status_clean', first.status === 'clean', first.status)
    ok('plan.does_not_write', hashFile(root, 'a.txt') === before && !hasJournalDir(root))
    ok('plan.fingerprint_stable', first.fingerprint === second.fingerprint && /^[0-9a-f]{64}$/.test(first.fingerprint))
  }

  // 4-8: Anwenden, verifizieren, zweiter Lauf ist ein No-op — auch bei einer
  // Einfuegung, deren Anker nach dem Schreiben stehen bleibt.
  {
    const root = tempRoot()
    writeText(root, 'x.txt', 'start\n')
    const bundle = bundleOf('test-insert', [editOf('x.txt', 'start\n', 'inserted\nstart\n')])
    const plan = planBundle(root, bundle)
    const applied = applyBundle(root, bundle, { expectFingerprint: plan.fingerprint })
    const verify = verifyBundle(root, bundle)
    const again = applyBundle(root, bundle)
    const count = readText(root, 'x.txt').split('inserted').length - 1
    ok('fingerprint.accepted', applied.status === 'applied', applied.status)
    ok('apply.status_applied', applied.written.length === 1 && Boolean(applied.journal))
    ok('apply.verify_ok', verify.ok === true, JSON.stringify(verify.files))
    ok('apply.second_is_already', again.status === 'already', again.status)
    ok('apply.second_writes_nothing', again.written.length === 0 && again.journal === null)
    ok('insert.idempotent_single', count === 1, `inserted=${count}`)
  }

  // 9-10: Vor-Hash ist eine Precondition, kein Kommentar.
  {
    const root = tempRoot()
    writeText(root, 'f.txt', 'hello\n')
    const bundle = bundleOf('test-hash', [{
      path: 'f.txt',
      sha256: sha256('ein anderer Stand'),
      edits: [{ find: 'hello', replace: 'HI' }],
    }])
    const before = hashFile(root, 'f.txt')
    const plan = planBundle(root, bundle)
    ok('hash.wrong_sha_conflict', plan.status === 'conflict' && plan.blocked[0].reason === 'stand_abweichend', plan.blocked[0]?.reason)
    ok('hash.apply_blocked_no_write',
      codeOf(() => applyBundle(root, bundle)) === 'patch_conflict' &&
      hashFile(root, 'f.txt') === before && !hasJournalDir(root))
  }

  // 11-13: Fehlender, mehrdeutiger und halb angewendeter Anker sind Konflikte.
  {
    const root = tempRoot()
    writeText(root, 'm.txt', 'X\nX\n')
    const missing = bundleOf('test-missing', [editOf('m.txt', 'gibt es nicht', 'egal')])
    const ambiguous = bundleOf('test-ambiguous', [editOf('m.txt', 'X', 'Y')])
    ok('anchor.missing', planBundle(root, missing).blocked[0].reason === 'anker_fehlt')
    ok('anchor.ambiguous', planBundle(root, ambiguous).blocked[0].reason === 'anker_2x_statt_1x',
      planBundle(root, ambiguous).blocked[0].reason)

    writeText(root, 'p.txt', 'ONE\ntwo\n')
    const partial = bundleOf('test-partial', [{
      path: 'p.txt',
      edits: [
        { find: 'one', replace: 'ONE' },
        { find: 'two', replace: 'TWO' },
      ],
    }])
    ok('partial.detected', planBundle(root, partial).blocked[0].reason === 'teilweise_angewendet',
      planBundle(root, partial).blocked[0].reason)
  }

  // 14-21: Pfadgrenzen. Lesen und Schreiben enden vor dem Dateisystem.
  {
    const root = tempRoot()
    writeText(root, 'keep.txt', 'keep\n')
    const cases = [
      ['../outside.txt', 'path_blocked', 'path.traversal'],
      ['/etc/passwd', 'path_blocked', 'path.absolute'],
      ['C:/Windows/system.ini', 'path_blocked', 'path.windows_absolute'],
      ['.git/config', 'path_blocked', 'path.git'],
      ['.env', 'path_blocked', 'path.env'],
      ['node_modules/pkg/index.js', 'path_blocked', 'path.node_modules'],
      ['factory/secrets/key', 'path_blocked', 'path.secrets'],
    ]
    for (const [rel, expected, name] of cases) {
      const direct = codeOf(() => safeRelativePath(rel))
      const viaBundle = codeOf(() => validateBundle(bundleOf('test-path', [editOf(rel, 'a', 'b')])))
      ok(name, direct === expected && viaBundle === expected, `${direct}/${viaBundle}`)
    }
    ok('path.no_write', !hasJournalDir(root) && readdirSync(root).join(',') === 'keep.txt')
  }

  // 21a-21i: Windows-Schreibweisen duerfen die Sperrliste nicht umgehen.
  {
    const root = tempRoot()
    const cases = [
      ['Factory/Data/state.db', 'path.case_data'],
      ['FACTORY/SECRETS/key', 'path.case_secrets'],
      ['FACTORY/STATE/x', 'path.case_state'],
      ['.ENV', 'path.case_env'],
      ['factory/ui/x.js:ads', 'path.ads'],
      ['CON', 'path.device_con'],
      ['a/NUL.txt', 'path.device_nul'],
      ['trail./x', 'path.trailing_dot'],
    ]
    for (const [rel, name] of cases) {
      ok(name, codeOf(() => safeRelativePath(rel)) === 'path_blocked', rel)
    }
    ok('path.case_no_write', readdirSync(root).length === 0)
  }

  // 21j-21l: Ein Symlink im Root ist keine Grenze nach draussen.
  {
    const root = tempRoot()
    const outside = tempRoot()
    writeText(outside, 'secret.txt', 'ORIGINAL\n')
    const link = path.join(root, 'inner')
    let linked = true
    try {
      symlinkSync(outside, link, process.platform === 'win32' ? 'junction' : 'dir')
    } catch {
      linked = false
    }
    if (linked) {
      const bundle = bundleOf('test-symlink', [editOf('inner/secret.txt', 'ORIGINAL', 'PWNED')])
      ok('path.symlink_escape_plan', codeOf(() => planBundle(root, bundle)) === 'path_blocked')
      ok('path.symlink_escape_apply', codeOf(() => applyBundle(root, bundle)) === 'path_blocked')
      ok('path.symlink_outside_untouched', readText(outside, 'secret.txt') === 'ORIGINAL\n')
    } else {
      // Kein stiller PASS: ohne Symlink-Recht ist der Fall nicht geprueft.
      console.log('SKIP  path.symlink_escape — Symlink/Junction nicht erzeugbar')
    }
  }

  // 21m-21o: Fremdaenderung zwischen Staging und Rename wird nicht verschluckt.
  {
    const root = tempRoot()
    writeText(root, 'one.txt', 'EINS\n')
    writeText(root, 'two.txt', 'ZWEI\n')
    const bundle = bundleOf('test-toctou', [
      editOf('one.txt', 'EINS', 'ONE'),
      editOf('two.txt', 'ZWEI', 'TWO'),
    ])
    const code = codeOf(() => applyBundle(root, bundle, {
      afterWrite: ({ index }) => {
        if (index === 0) writeText(root, 'two.txt', 'FREMD\n')
      },
    }))
    ok('toctou.refused', code === 'patch_conflict', code)
    ok('toctou.file1_rolled_back', readText(root, 'one.txt') === 'EINS\n', JSON.stringify(readText(root, 'one.txt')))
    ok('toctou.foreign_change_kept', readText(root, 'two.txt') === 'FREMD\n', JSON.stringify(readText(root, 'two.txt')))
  }

  // 21p-21q: Fehlermeldungen tragen keinen absoluten Host-Pfad in die API.
  {
    const missing = path.join(tempRoot(), 'gibt-es-nicht')
    let loadMessage = ''
    try { loadBundles(missing) } catch (error) { loadMessage = error.message }
    ok('errors.no_host_path_load', loadMessage === 'Patch-Verzeichnis fehlt', loadMessage)
    let planMessage = ''
    try { planBundle(missing, bundleOf('test-missing-root', [editOf('a', 'b', 'c')])) } catch (error) { planMessage = error.message }
    ok('errors.no_host_path_plan', planMessage === 'Patch-Root nicht erreichbar', planMessage)
  }

  // 22-26: Ein Fehler nach dem ersten Schreibvorgang rollt alles zurueck.
  {
    const root = tempRoot()
    writeText(root, 'a.txt', 'A0\n')
    writeText(root, 'b.txt', 'B0\n')
    const bundle = bundleOf('test-rollback', [
      editOf('a.txt', 'A0', 'A1'),
      editOf('b.txt', 'B0', 'B1'),
    ])
    const code = codeOf(() => applyBundle(root, bundle, {
      afterWrite: ({ index }) => {
        if (index === 1) throw new Error('absichtlicher Abbruch nach Datei 2')
      },
    }))
    const journals = listJournals(root)
    const leftovers = readdirSync(root).filter((name) => name.startsWith('.factory-patch-tmp-'))
    ok('rollback.failed_code', code === 'patch_failed', code)
    ok('rollback.file1_restored', readText(root, 'a.txt') === 'A0\n')
    ok('rollback.file2_restored', readText(root, 'b.txt') === 'B0\n')
    ok('rollback.journal_state', journals[0]?.state === 'rolled_back', journals[0]?.state)
    ok('rollback.no_temp_left', leftovers.length === 0, leftovers.join(','))
  }

  // 27-30: Ein Lock ist ein Lock. Ein frisches mit lebender PID blockt, ein
  // veraltetes wird uebernommen und danach wieder freigegeben.
  {
    const root = tempRoot()
    writeText(root, 'l.txt', 'L0\n')
    const bundle = bundleOf('test-lock', [editOf('l.txt', 'L0', 'L1')])
    mkdirSync(path.join(root, '.factory-patch'), { recursive: true })
    const lockFile = path.join(root, '.factory-patch', 'lock')
    writeFileSync(lockFile, JSON.stringify({ pid: process.pid, bundle: 'test-lock', at: new Date().toISOString() }))
    const blocked = codeOf(() => applyBundle(root, bundle))
    ok('lock.fresh_blocked', blocked === 'patch_locked', blocked)
    ok('lock.fresh_no_write', readText(root, 'l.txt') === 'L0\n')

    writeFileSync(lockFile, JSON.stringify({ pid: 99999999, bundle: 'test-lock', at: new Date(0).toISOString() }))
    const taken = applyBundle(root, bundle)
    ok('lock.stale_taken', taken.status === 'applied' && readText(root, 'l.txt') === 'L1\n', taken.status)
    ok('lock.released', !existsSync(lockFile))
  }

  // 31: Ein erfolgreicher Lauf laesst sich aus dem Journal zuruecknehmen.
  {
    const root = tempRoot()
    writeText(root, 'z.txt', 'Z0\n')
    const bundle = bundleOf('test-journal', [editOf('z.txt', 'Z0', 'Z1')])
    const applied = applyBundle(root, bundle)
    const beforeRollback = readText(root, 'z.txt')
    const rolled = rollbackJournal(root, applied.journal)
    const journal = JSON.parse(readFileSync(applied.journal, 'utf8'))
    ok('journal.rollback_restores',
      beforeRollback === 'Z1\n' && readText(root, 'z.txt') === 'Z0\n' &&
      rolled.restored.includes('z.txt') && journal.state === 'rolled_back',
      `${beforeRollback.trim()}->${readText(root, 'z.txt').trim()}/${journal.state}`)
  }

  // 32-34: Neue Dateien sind erlaubt, aber nur wenn sie wirklich neu sind.
  {
    const root = tempRoot()
    const create = bundleOf('test-create', [{ path: 'neu.txt', create: 'neu\n' }])
    const first = applyBundle(root, create)
    const second = planBundle(root, create)
    const third = applyBundle(root, create)
    ok('create.applied', first.status === 'applied' && readText(root, 'neu.txt') === 'neu\n')
    ok('create.second_already', second.status === 'applied' && third.status === 'already')

    writeText(root, 'belegt.txt', 'anders\n')
    const conflict = bundleOf('test-create-conflict', [{ path: 'belegt.txt', create: 'neu\n' }])
    ok('create.conflict_existing', planBundle(root, conflict).blocked[0].reason === 'datei_existiert_abweichend',
      planBundle(root, conflict).blocked[0].reason)
  }

  // 35-38: CRLF bleibt CRLF; gemischte Zeilenenden werden verweigert.
  {
    const root = tempRoot()
    writeText(root, 'crlf.txt', 'a\r\nb\r\n')
    const bundle = bundleOf('test-crlf', [editOf('crlf.txt', 'b\n', 'B\n')])
    const applied = applyBundle(root, bundle)
    const text = readText(root, 'crlf.txt')
    ok('crlf.hit', applied.status === 'applied' && text.includes('B'))
    ok('crlf.preserved', text.includes('\r\n') && !/(^|[^\r])\n/.test(text), JSON.stringify(text))

    const mixedRoot = tempRoot()
    writeText(mixedRoot, 'mixed.txt', 'a\r\nb\nc\r\n')
    const mixed = bundleOf('test-mixed', [editOf('mixed.txt', 'b', 'B')])
    const beforeMixed = readFileSync(path.join(mixedRoot, 'mixed.txt'))
    ok('eol.mixed_refused', codeOf(() => planBundle(mixedRoot, mixed)) === 'patch_conflict')
    ok('eol.mixed_no_write',
      Buffer.compare(beforeMixed, readFileSync(path.join(mixedRoot, 'mixed.txt'))) === 0 && !hasJournalDir(mixedRoot))
  }

  // EOL-neutraler Vor-Hash: derselbe Bundle-Hash passt auf LF und CRLF.
  {
    const canonical = sha256(Buffer.from('a\nb\n', 'utf8'))
    for (const [name, text] of [['lf', 'a\nb\n'], ['crlf', 'a\r\nb\r\n']]) {
      const root = tempRoot()
      writeText(root, 'eol.txt', text)
      const bundle = bundleOf(`test-sha-${name}`, [editOf('eol.txt', 'b\n', 'B\n', { sha256: canonical })])
      const plan = planBundle(root, bundle)
      const applied = plan.status === 'clean' ? applyBundle(root, bundle) : null
      const result = readText(root, 'eol.txt')
      ok(`sha.eol_${name}`,
        plan.status === 'clean' && applied?.status === 'applied' && result.includes('B') &&
          (name !== 'crlf' || result.includes('\r\n')),
        `${plan.status}/${plan.files[0]?.reason || applied?.status || ''}`)
    }
  }

  // Sequenz-Planung: B baut auf dem Stand nach A auf. Gegen die Platte allein
  // ist das ein Konflikt; in der Reihe ist es der naechste Schritt.
  {
    const root = tempRoot()
    writeText(root, 's.txt', 'S0\n')
    const a = bundleOf('series-a', [editOf('s.txt', 'S0', 'S1')])
    const b = bundleOf('series-b', [editOf('s.txt', 'S1', 'S2', { sha256: sha256(Buffer.from('S1\n', 'utf8')) })])
    ok('series.plan_naive_conflict', planBundle(root, b).status === 'conflict')
    const series = planSeries(root, [a, b])
    ok('series.plan_sequential',
      series.plans.every((plan) => plan.status === 'clean'),
      series.plans.map((plan) => plan.status).join(','))
  }

  // 39-41: Verify erkennt einen Rueckbau, ein veralteter Fingerabdruck blockt.
  {
    const root = tempRoot()
    writeText(root, 'q.txt', 'Q0\n')
    const bundle = bundleOf('test-verify', [editOf('q.txt', 'Q0', 'Q1')])
    const plan = planBundle(root, bundle)
    applyBundle(root, bundle)
    writeText(root, 'q.txt', 'Q0\n')
    const verify = verifyBundle(root, bundle)
    ok('verify.after_manual_false', verify.ok === false && verify.files[0].reason === 'nicht_angewendet', verify.files[0].reason)

    writeText(root, 'q.txt', 'Q0\n')
    // Ein Journal aus dem erfolgreichen Lauf liegt bereits hier; entscheidend
    // ist, dass der abgelehnte Lauf kein zweites anlegt und nichts schreibt.
    const journalsBefore = listJournals(root).length
    const stale = codeOf(() => applyBundle(root, bundle, { expectFingerprint: '0'.repeat(64) }))
    ok('fingerprint.stale_refused', stale === 'stale_plan', stale)
    ok('fingerprint.stale_no_write',
      readText(root, 'q.txt') === 'Q0\n' && listJournals(root).length === journalsBefore && !existsSync(path.join(root, '.factory-patch', 'lock')))
    void plan
  }

  // 42-45: Registry: kaputte Daten fallen auf, die echten Bundles bleiben
  // strukturell gueltig. Ihr Anwendungsstand wird hier nicht behauptet.
  {
    const badJson = tempRoot()
    writeFileSync(path.join(badJson, 'bad.json'), '{kaputt')
    ok('load.broken_json', codeOf(() => loadBundles(badJson)) === 'patch_invalid')

    const badId = tempRoot()
    writeFileSync(path.join(badId, 'bad-id.json'), JSON.stringify({ id: 'kein gueltiger name', files: [{ path: 'a.txt', edits: [{ find: 'a', replace: 'b' }] }] }))
    ok('load.invalid_id', codeOf(() => loadBundles(badId)) === 'patch_invalid')

    const real = loadBundles(path.join(ROOT, 'factory', 'patches'))
    ok('bundles.real_three',
      real.length === 3 && real.every((bundle, index) => bundle.id.startsWith(['001', '002', '003'][index])),
      real.map((bundle) => bundle.id).join(','))
    ok('bundles.real_shape',
      real.every((bundle) => bundle.files.length > 0 &&
        bundle.files.every((file) => typeof file.path === 'string' && (file.edits?.length || file.create !== undefined))))
  }
} finally {
  for (const root of roots) await removeTree(root)
}

if (failed) {
  console.error(`Patch-Prüfungen: ${failed} FAIL`)
  process.exitCode = 1
} else {
  console.log('Patch-Prüfungen grün')
}
