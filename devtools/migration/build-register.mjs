#!/usr/bin/env node
// Erzeuger fuer das Migrationsregister: liest die Pfadliste am gepinnten
// Vergleichsstand neu aus Git und schreibt deterministisch. Zweimal bauen
// liefert bytegleiche Datei; --check vergleicht ohne zu schreiben.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  SOURCE_COMMIT,
  DEFAULT_REGISTER_FILE,
  EXPECTED_PATH_COUNT,
  EXPECTED_PATHS_HASH,
  STATUSES,
  originalPathsFromGit,
  buildRegister,
} from './register.mjs'

function classificationsOf(existing) {
  const map = new Map()
  if (!existing || typeof existing !== 'object' || !Array.isArray(existing.entries)) return map
  for (const entry of existing.entries) {
    if (!entry || typeof entry.path !== 'string' || !STATUSES.includes(entry.status)) continue
    map.set(entry.path, entry)
  }
  return map
}

export function renderRegister({ repoDir, commit = SOURCE_COMMIT, existing = null } = {}) {
  const paths = originalPathsFromGit({ repoDir, commit })
  const built = buildRegister(paths, { commit })
  const keep = classificationsOf(existing)
  if (keep.size > 0) {
    built.entries = built.entries.map((entry) => {
      const old = keep.get(entry.path)
      if (!old) return entry
      return {
        ...entry,
        status: old.status,
        owner: typeof old.owner === 'string' ? old.owner : '',
        reason: typeof old.reason === 'string' ? old.reason : '',
        target: typeof old.target === 'string' ? old.target : '',
        wave: old.wave ?? null,
      }
    })
  }
  if (commit === SOURCE_COMMIT && (built.sourcePathCount !== EXPECTED_PATH_COUNT || built.sourcePathsHash !== EXPECTED_PATHS_HASH)) {
    throw new Error(`Quellmenge weicht vom gepinnten Anker ab: ${built.sourcePathCount} / ${built.sourcePathsHash}`)
  }
  return { text: `${JSON.stringify(built, null, 2)}\n`, built }
}

function readExisting(file) {
  try {
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null
  } catch {
    return null
  }
}

export function writeRegister({ repoDir, commit = SOURCE_COMMIT, out = DEFAULT_REGISTER_FILE } = {}) {
  const { text, built } = renderRegister({ repoDir, commit, existing: readExisting(out) })
  fs.writeFileSync(out, text)
  return { file: out, count: built.sourcePathCount, hash: built.sourcePathsHash }
}

function argValue(argv, name) {
  const index = argv.indexOf(name)
  if (index === -1) return undefined
  const value = argv[index + 1]
  return typeof value === 'string' && value.trim() && !value.startsWith('--') ? value.trim() : ''
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  const argv = process.argv.slice(2)
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log('Aufruf: node devtools/migration/build-register.mjs --repo <git-klon> [--commit <sha>] [--out <datei>] [--check]')
    process.exit(0)
  }
  const repoDir = argValue(argv, '--repo')
  const commit = argValue(argv, '--commit') ?? SOURCE_COMMIT
  const out = argValue(argv, '--out') ?? DEFAULT_REGISTER_FILE
  if (!repoDir || !commit || !out) {
    console.error('FAIL  build-register — --repo braucht einen Wert; --commit/--out duerfen nicht leer sein.')
    process.exit(2)
  }
  try {
    const { text, built } = renderRegister({ repoDir, commit, existing: readExisting(out) })
    if (argv.includes('--check')) {
      const current = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : ''
      if (current !== text) {
        console.error(`FAIL  build-register — ${out} weicht vom frisch erzeugten Register ab.`)
        process.exit(1)
      }
      console.log(`OK    Register aktuell: ${built.sourcePathCount} Pfade, Hash ${built.sourcePathsHash.slice(0, 12)}…`)
      process.exit(0)
    }
    fs.writeFileSync(out, text)
    console.log(`OK    Register geschrieben: ${out} (${built.sourcePathCount} Pfade, Hash ${built.sourcePathsHash.slice(0, 12)}…)`)
    process.exit(0)
  } catch (error) {
    console.error(`FAIL  build-register — ${error?.message || 'Fehler'}`)
    process.exit(1)
  }
}
