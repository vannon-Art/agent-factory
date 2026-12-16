#!/usr/bin/env node
// Lokales Gate vor dem Commit: keine Geheimnisse im Git-Index.
//
// Die Keys-Dateien (.env, keys.env) und factory/secrets/ sind Laufzeitstand
// und duerfen nie in einen Commit wandern. Das Gate prueft die gestagten
// Dateinamen (nicht Inhalte, damit keine Werte in Logs landen) und blockiert
// den Commit mit Exit 1, sobald ein Treffer dabei ist. Vorlagen wie
// .env.example bleiben erlaubt. --normalize wird aus Hook-Kompatibilitaet
// akzeptiert; die Pruefung ist read-only.
//
//   node devtools/gates/commit-gate.mjs              # pruefen
//   node devtools/gates/commit-gate.mjs --normalize  # Hook-Aufruf, gleiche Pruefung
//   node devtools/gates/commit-gate.mjs --self-test
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export function secretHits(files = []) {
  const hits = []
  for (const raw of files) {
    const file = String(raw ?? '').trim().replace(/\\/g, '/').replace(/^\.\//, '')
    if (!file) continue
    const base = file.split('/').pop()
    const isEnvExample = base === '.env.example'
    const isEnv = (base === '.env' || base.startsWith('.env.')) && !isEnvExample
    const isKeys = base === 'keys.env'
    const isSecrets = file === 'factory/secrets' || file.startsWith('factory/secrets/')
    if (isEnv || isKeys || isSecrets) hits.push(file)
  }
  return hits
}

export function secretStaged(files = []) {
  return secretHits(files).length > 0
}

export function selfTest() {
  const cases = []
  const check = (name, actual, expected) => cases.push({ name, ok: actual === expected })
  check('env_blocked', secretStaged(['.env']), true)
  check('env_local_blocked', secretStaged(['factory/.env.local']), true)
  check('keys_blocked', secretStaged(['factory/keys.env']), true)
  check('secrets_dir_blocked', secretStaged(['factory/secrets/token.txt']), true)
  check('env_example_allowed', secretStaged(['.env.example']), false)
  check('keys_example_allowed', secretStaged(['factory/keys.example']), false)
  check('normal_allowed', secretStaged(['factory/core/keys.mjs', 'tests/core/keys.test.mjs']), false)
  const hits = secretHits(['.env', 'factory/core/config.mjs', 'factory/secrets/a.txt'])
  check('hits_listed', JSON.stringify(hits), JSON.stringify(['.env', 'factory/secrets/a.txt']))
  return cases
}

function stagedFiles() {
  const result = spawnSync('git', ['diff', '--cached', '--name-only', '--diff-filter=ACMR'], { encoding: 'utf8' })
  if (result.status !== 0) {
    throw new Error(`git diff nicht moeglich: ${String(result.stderr || '').trim() || 'unbekannter Fehler'}`)
  }
  return String(result.stdout || '').split('\n').map((line) => line.trim()).filter(Boolean)
}

function main(args = process.argv.slice(2)) {
  if (args.includes('--self-test')) {
    const cases = selfTest()
    for (const entry of cases) console.log(`${entry.ok ? 'PASS' : 'FAIL'}  commitgate.selftest.${entry.name}`)
    const failed = cases.filter((entry) => !entry.ok)
    if (failed.length) {
      console.error(`COMMIT GATE fail — Selbsttest ${failed.length} rot.`)
      return 1
    }
    console.log(`COMMIT GATE pass — Selbsttest ${cases.length} Faelle.`)
    return 0
  }
  let files
  try {
    files = stagedFiles()
  } catch (error) {
    console.error(`COMMIT GATE Fehler: ${error.message}`)
    return 2
  }
  const hits = secretHits(files)
  if (hits.length > 0) {
    console.error(`COMMIT GATE BLOCK — ${hits.length} Geheimnis-Datei(en) im Index:`)
    for (const file of hits) console.error(`  ${file}`)
    console.error('Diese Dateien gehoeren nicht in den Index (git restore --staged <datei>).')
    return 1
  }
  console.log('COMMIT GATE pass — keine Geheimnisse im Index.')
  return 0
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${path.resolve(process.argv[1])}`).href
if (isMain) {
  const code = main()
  if (code !== 0) process.exit(code)
}
