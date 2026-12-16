// Defekt ist keine Entwarnung. Das Key-Gedaechtnis las einen kaputten Zustand
// bisher als `fresh()`: ein per 401 gesperrter Schluessel war nach einem
// abgeschnittenen Eintrag wieder waehlbar. Ein Schloss, das bei Defekt aufgeht,
// ist kein Schloss.
//
// Das Gedaechtnis wird beim ersten Zugriff gebaut und liest die Zeile danach
// nicht neu. Deshalb laeuft jeder Fall in einem eigenen Prozess: erst Zeile
// schreiben, dann importieren. Ein Fall in einem gemeinsamen Prozess wuerde nur
// den Cache des Vorgaengers pruefen.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SELF = fileURLToPath(import.meta.url)

// `state` ist der gespeicherte Wert in `routing.state`. `garbage` schreibt
// stattdessen Muell in die Datenbankdatei selbst.
const CASES = [
  { name: 'keystore.truncated_state_blocks', state: '{"authRejected":', expect: 'rejected' },
  { name: 'keystore.null_state_blocks', state: 'null', expect: 'rejected' },
  { name: 'keystore.number_state_blocks', state: '42', expect: 'rejected' },
  { name: 'keystore.broken_rejection_blocks', state: '{"authRejected":{"at":"gestern","status":401}}', expect: 'rejected' },
  { name: 'keystore.legacy_row_stays_usable', state: '{"ok":3,"err":0,"rpm":[],"tokens":[]}', expect: 'usable' },
  { name: 'keystore.reload_releases', state: '{kaputt', expect: 'reload' },
  { name: 'keystore.broken_db_file_stops_start', garbage: 'das ist keine sqlite-datei\n', expect: 'stops' },
]

// Windows haelt die Datei nach `closeDb()` manchmal noch kurz; ein
// Aufraeumfehler ist kein Testergebnis.
const cleanup = (dir) => {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  } catch {
    // Aufraeumen ist kein Testergebnis; ein gesperrtes Temp-Verzeichnis bleibt liegen.
  }
}

const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
    process.exitCode = 1
  }
}

async function child(spec) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-keystore-'))
  process.env.FACTORY_DATA_DIR = dir
  process.env.FACTORY_DB = path.join(dir, 'factory.db')
  process.env.FACTORY_PROVIDER = 'agnes'
  process.env.AGNES_API_KEY = 'keystore-corrupt-fixture'
  // Eine Entwickler-.env darf keinen zweiten Key beisteuern: sonst prueft der
  // Fall einen Pool statt eines Schluessels.
  process.env.AGNES_API_KEY_2 = ''
  process.env.OPENROUTER_API_KEY = ''
  process.env.OPENROUTER_API_KEY_2 = ''
  process.env.AGENT_KEYS = ''
  process.env.AGENT_KEYS_FILE = ''

  if (spec.garbage) {
    fs.writeFileSync(process.env.FACTORY_DB, spec.garbage)
    try {
      await import('../lib/db.mjs')
      ok(spec.name, false, 'kaputte Datei wurde geoeffnet')
    } catch (error) {
      ok(spec.name, true, `Start bricht ab statt still zu oeffnen: ${String(error.message).slice(0, 60)}`)
    }
    cleanup(dir)
    return
  }

  const { run, closeDb } = await import('../lib/db.mjs')
  run(
    'INSERT INTO routing(key_id, state, updated_at) VALUES (?, ?, ?)',
    'agnes#key#0',
    spec.state,
    new Date().toISOString(),
  )
  const { pickKey, reloadKeys } = await import('../lib/router.mjs')

  const pick = async () => {
    try {
      return { index: await pickKey(100, 'agnes'), error: null }
    } catch (error) {
      return { index: null, error }
    }
  }

  const first = await pick()
  if (spec.expect === 'rejected') {
    ok(spec.name, first.index === null && first.error?.code === 'key_rejected', `${first.index ?? first.error?.code} · ${String(first.error?.message || '').slice(0, 60)}`)
  } else if (spec.expect === 'usable') {
    ok(spec.name, first.index === 0, `pick=${first.index ?? first.error?.code}`)
  } else if (spec.expect === 'reload') {
    const blocked = first.index === null && first.error?.code === 'key_rejected'
    reloadKeys('agnes')
    const after = await pick()
    ok(spec.name, blocked && after.index === 0, `vorher=${first.index ?? first.error?.code}, nachher=${after.index ?? after.error?.code}`)
  }
  closeDb()
  cleanup(dir)
}

const caseName = process.argv[2]
if (process.argv[2] === '--case') {
  const spec = CASES.find((entry) => entry.name === process.argv[3])
  if (!spec) {
    console.log(`FAIL  keystore.case_unknown — ${process.argv[3]}`)
    process.exitCode = 1
  } else {
    await child(spec)
  }
} else {
  let failed = 0
  for (const spec of CASES) {
    const result = spawnSync(process.execPath, [SELF, '--case', spec.name], { stdio: 'inherit' })
    if (result.status !== 0) failed += 1
  }
  if (failed) {
    console.log(`Keystore-Defekt rot: ${failed} von ${CASES.length} Faellen`)
    process.exit(1)
  }
  console.log('Keystore bleibt bei Defekt gesperrt, reloadKeys bleibt der Weg heraus')
}
