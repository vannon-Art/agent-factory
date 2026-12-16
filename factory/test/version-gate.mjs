#!/usr/bin/env node
// Die Versionsregel gegen echte Laeufe: Temp-Repo, echte Commits, echte CLI.
//
// Der alte Check verlangte von jedem Merge einen Bump gegen HEAD~1. Zwei Merges
// mit derselben Zahl machten main rot. Hier steht, was jetzt gilt:
//   - Merge ohne Bump auf main: gruen,
//   - zwei Merges mit derselben Version: kein Dauerrot,
//   - Version kleiner als vorher: rot,
//   - Release (Zweig/Tag) ohne steigenden Stand oder ohne CHANGELOG: rot.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TOOL = path.join(ROOT, 'factory', 'tools', 'version-check.mjs')
let pass = 0
let fail = 0
const check = (name, ok, detail = '') => {
  if (ok) { pass += 1; console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`) }
  else { fail += 1; console.error(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

const repo = mkdtempSync(path.join(os.tmpdir(), 'version-gate-'))
const git = (...args) => spawnSync('git', [
  '-c', 'user.name=version-gate', '-c', 'user.email=gate@example.invalid', '-c', 'commit.gpgsign=false',
  ...args,
], { cwd: repo, encoding: 'utf8' })
const write = (file, text) => writeFileSync(path.join(repo, file), text)
const commit = (message) => {
  git('add', '-A')
  const result = git('commit', '-q', '--allow-empty', '-m', message)
  if (result.status !== 0) throw new Error(`commit fehlgeschlagen: ${result.stderr}`)
}
// `files` erlaubt absichtliche Widersprueche, `changelog` den Eintrag.
const setVersion = (version, { files = {}, changelog = false } = {}) => {
  write('package.json', `${JSON.stringify({ name: 'version-gate-fixture', version, private: true }, null, 2)}\n`)
  write('package-lock.json', `${JSON.stringify({
    name: 'version-gate-fixture',
    version: files.lock || version,
    lockfileVersion: 3,
    requires: true,
    packages: { '': { name: 'version-gate-fixture', version: files.lock || version } },
  }, null, 2)}\n`)
  write('CITATION.cff', `cff-version: 1.2.0\nversion: "${files.citation || version}"\n`)
  write('CHANGELOG.md', `${changelog ? `## ${version} — Teststand\n\n- Eintrag.\n\n` : ''}# Changelog\n\nAltbestand.\n`)
}
const at = (version, options = {}, message = `Stand ${version}`) => {
  setVersion(version, options)
  commit(message)
}
const run = ({ mode = '', base = 'HEAD~1', env = {} } = {}) => {
  const args = [TOOL, '--root', repo, '--base', base]
  if (mode) args.push('--mode', mode)
  const clean = { ...process.env }
  for (const key of ['CI_COMMIT_TAG', 'CI_COMMIT_BRANCH', 'CI_MERGE_REQUEST_SOURCE_BRANCH_NAME', 'CI_DEFAULT_BRANCH']) delete clean[key]
  return spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', timeout: 30000, env: { ...clean, ...env } })
}
const output = (result) => `${result.stdout || ''}${result.stderr || ''}`.trim()

try {
  git('init', '-q', '-b', 'main')
  at('0.0.10', { changelog: true }, 'Basis 0.0.10')

  // 1. Merge ohne Bump: main bleibt gruen.
  at('0.0.10', {}, 'Merge ohne Bump')
  const noBump = run({ mode: 'main' })
  check('version.merge_ohne_bump_gruen_auf_main', noBump.status === 0 && /bleibt/.test(output(noBump)), `Exit ${noBump.status}: ${output(noBump)}`)

  // 2. Zwei Merges mit derselben Version: kein Dauerrot.
  at('0.0.10', {}, 'Zweiter Merge ohne Bump')
  const twice = run({ mode: 'main' })
  check('version.zwei_merges_gleich_kein_dauerrot', twice.status === 0 && /bleibt/.test(output(twice)), `Exit ${twice.status}: ${output(twice)}`)

  // 3. Version kleiner als der vorherige Stand: rot.
  at('0.0.9', {}, 'Version gesenkt')
  const lower = run({ mode: 'main' })
  check('version.kleiner_rot', lower.status === 1 && /kleiner als 0\.0\.10/.test(output(lower)), `Exit ${lower.status}: ${output(lower)}`)

  // 4. Release ohne neuen Stand: rot (Basis ist der eigene Commit).
  at('0.0.10', { changelog: true }, 'Stand 0.0.10 vor dem Release')
  const releaseEqual = run({ mode: 'release', base: 'HEAD' })
  check('version.release_ohne_bump_rot', releaseEqual.status === 1 && /nicht groesser/.test(output(releaseEqual)), `Exit ${releaseEqual.status}: ${output(releaseEqual)}`)

  // 5. Release mit steigendem Stand, aber ohne CHANGELOG-Abschnitt: rot.
  at('0.0.11', {}, 'Stand 0.0.11 ohne CHANGELOG')
  const noEntry = run({ mode: 'release', base: 'HEAD~1' })
  check('version.release_ohne_changelog_rot', noEntry.status === 1 && /CHANGELOG/.test(output(noEntry)), `Exit ${noEntry.status}: ${output(noEntry)}`)

  // 6. Derselbe Stand, CHANGELOG-Eintrag ergaenzt (noch nicht committet): gruen.
  setVersion('0.0.11', { changelog: true })
  const releaseOk = run({ mode: 'release', base: 'HEAD~1' })
  check('version.release_mit_bump_und_eintrag_gruen', releaseOk.status === 0 && /0\.0\.10 -> 0\.0\.11/.test(output(releaseOk)), `Exit ${releaseOk.status}: ${output(releaseOk)}`)

  // 7. Widerspruch zwischen den drei Dateien: in jedem Kontext rot.
  setVersion('0.0.11', { files: { lock: '0.0.10', citation: '0.0.10' }, changelog: true })
  const mismatch = run({ mode: 'main' })
  check('version.dateien_widerspruch_rot', mismatch.status === 1 && /package-lock\.json=0\.0\.10/.test(output(mismatch)), `Exit ${mismatch.status}: ${output(mismatch)}`)

  // 8. Kontext aus der Umgebung: release/* und rc-* erkennen, Bump verlangen.
  setVersion('0.0.11', { changelog: true })
  const releaseByBranch = run({ base: 'HEAD', env: { CI_MERGE_REQUEST_SOURCE_BRANCH_NAME: 'release/0.0.12' } })
  check('version.release_zweig_erkannt', releaseByBranch.status === 1 && /Release-Zweig release\/0\.0\.12/.test(output(releaseByBranch)), `Exit ${releaseByBranch.status}: ${output(releaseByBranch)}`)

  const releaseByTag = run({ base: 'HEAD', env: { CI_COMMIT_TAG: 'rc-0.0.12' } })
  check('version.release_tag_erkannt', releaseByTag.status === 1 && /Tag rc-0\.0\.12/.test(output(releaseByTag)), `Exit ${releaseByTag.status}: ${output(releaseByTag)}`)

  // 9. Normaler Zweig ohne Release-Bezug: kein Bump verlangt.
  const plain = run({ base: 'HEAD' })
  check('version.normaler_zweig_ohne_bump_gruen', plain.status === 0 && /kein Bump verlangt/.test(output(plain)), `Exit ${plain.status}: ${output(plain)}`)

  // 10. Release-Zustand: eingefroren heisst stehen bleiben, aufgetaut heisst
  // ueber dem Release laufen. Die Datei kommt aus `factory/release.json`.
  const setRelease = (state) => {
    mkdirSync(path.join(repo, 'factory'), { recursive: true })
    writeFileSync(path.join(repo, 'factory', 'release.json'), `${JSON.stringify(state, null, 2)}\n`)
  }
  at('0.0.11', { changelog: true }, 'Stand 0.0.11 eingefroren')
  setRelease({ released: '0.0.11', thawed: false })
  const frozen = run({ mode: 'main' })
  check('version.eingefroren_gleich_gruen', frozen.status === 0 && /eingefroren/.test(output(frozen)), `Exit ${frozen.status}: ${output(frozen)}`)

  at('0.0.12', {}, 'Stand ohne Release gehoben')
  const drift = run({ mode: 'main' })
  check('version.eingefroren_abweichung_rot', drift.status === 1 && /eingefroren/.test(output(drift)), `Exit ${drift.status}: ${output(drift)}`)

  setRelease({ released: '0.0.11', thawed: true, internal: '0.0.12' })
  const thawed = run({ mode: 'main' })
  check('version.aufgetaut_ueber_release_gruen', thawed.status === 0 && /aufgetaut/.test(output(thawed)), `Exit ${thawed.status}: ${output(thawed)}`)

  at('0.0.11', {}, 'Stand auf das Release zurueck')
  const thawedBehind = run({ mode: 'main', base: 'HEAD' })
  check('version.aufgetaut_bei_release_rot', thawedBehind.status === 1 && /aufgetaut/.test(output(thawedBehind)), `Exit ${thawedBehind.status}: ${output(thawedBehind)}`)
} finally {
  rmSync(repo, { recursive: true, force: true })
}

console.log(`\nVersionsregel: ${pass} PASS, ${fail} FAIL`)
process.exit(fail === 0 ? 0 : 1)
