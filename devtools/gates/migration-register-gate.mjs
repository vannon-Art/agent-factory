#!/usr/bin/env node
// Gate fuer das Migrationsregister: 100-%-Abdeckung, keine stillen
// Streichungen. Ein Eintrag mit Status dropped braucht Owner und Grund;
// ported/merged-into brauchen ein existierendes Ziel im Baum. Fehler nennen
// Datei, Zeile und Code aus dem Register; der Index fuehrt sie automatisch.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadRegister, validateRegister, DEFAULT_REGISTER_FILE } from '../migration/register.mjs'
import { formatFailure, sourceFailure } from './failure-format.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const SELF = 'devtools/gates/migration-register-gate.mjs'

function argValue(argv, name) {
  const index = argv.indexOf(name)
  if (index === -1) return ''
  const value = argv[index + 1]
  return typeof value === 'string' && value.trim() && !value.startsWith('--') ? value.trim() : ''
}

export function runGate({ file = DEFAULT_REGISTER_FILE, repoRoot = ROOT } = {}) {
  let register
  try {
    register = loadRegister(file)
  } catch (error) {
    return { ok: false, errors: [error?.message || 'Register nicht lesbar'] }
  }
  const result = validateRegister(register, { repoRoot })
  const entries = Array.isArray(register.entries) ? register.entries : []
  const count = (status) => entries.filter((entry) => entry?.status === status).length
  const stats = {
    total: entries.length,
    open: count('open'),
    ported: count('ported'),
    mergedInto: count('merged-into'),
    dropped: count('dropped'),
  }
  return { ...result, stats }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  const argv = process.argv.slice(2)
  const fileValue = argValue(argv, '--file')
  if (argv.includes('--file') && !fileValue) {
    console.error(`FAIL  ${formatFailure(sourceFailure('E_MIGRATION_USAGE', SELF, 'function argValue', '--file braucht einen Dateipfad.'))}`)
    console.error('GATE fail — Argumentfehler im Migrations-Gate.')
    process.exit(2)
  }
  const file = fileValue || DEFAULT_REGISTER_FILE
  const result = runGate({ file, repoRoot: ROOT })
  if (result.ok) {
    const stats = result.stats
    console.log(`GATE gruen — Migrationsregister vollstaendig klassifiziert (${stats.total} Pfade: ${stats.ported} ported, ${stats.mergedInto} merged-into, ${stats.dropped} dropped, ${stats.open} open).`)
    process.exit(0)
  }
  for (const error of result.errors) {
    console.error(`FAIL  ${formatFailure(sourceFailure('E_MIGRATION_ERROR', SELF, 'function runGate', error))}`)
  }
  console.error(`GATE fail — ${result.errors.length} Verletzung(en) im Migrationsregister.`)
  process.exit(1)
}
