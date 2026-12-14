// Fehlerpfad des Gesamtlaeufers: E2E absichtlich rot, Rotation muss trotzdem
// starten, und der kombinierte Exit darf nicht null sein. Die Skripte liegen
// in einem frischen Temp-Verzeichnis; die echten Tests werden nicht verändert.
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, existsSync, rmSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const dir = mkdtempSync(path.join(os.tmpdir(), 'factory-run-all-self-'))
const e2eMarker = path.join(dir, 'e2e.started')
const rotationMarker = path.join(dir, 'rotation.started')
const e2e = path.join(dir, 'fake-e2e.mjs')
const rotation = path.join(dir, 'fake-rotation.mjs')
writeFileSync(e2e, `import { writeFileSync } from 'node:fs'\nwriteFileSync(${JSON.stringify(e2eMarker)}, 'yes')\nconsole.log('fake-e2e: absichtlich rot')\nprocess.exitCode = 1\n`)
writeFileSync(rotation, `import { writeFileSync } from 'node:fs'\nwriteFileSync(${JSON.stringify(rotationMarker)}, 'yes')\nconsole.log('fake-rotation: gestartet')\n`)

let failed = false
try {
  const result = spawnSync(process.execPath, [path.join(here, 'run-all.mjs')], {
    env: {
      ...process.env,
      FACTORY_TEST_E2E_SCRIPT: e2e,
      FACTORY_TEST_ROTATION_SCRIPT: rotation,
    },
    encoding: 'utf8',
    timeout: 30000,
  })
  const output = `${result.stdout || ''}${result.stderr || ''}`
  assert.equal(result.status, 1, `Gesamt-Exit muss 1 sein, war ${result.status}: ${output.slice(0, 500)}`)
  assert.ok(existsSync(e2eMarker), 'E2E wurde nicht gestartet')
  assert.ok(existsSync(rotationMarker), 'Rotation wurde bei rotem E2E nicht gestartet')
  console.log('PASS  run_all.e2e_red_rotation_runs — Exit 1, beide Marker vorhanden')
  console.log('PASS  run_all.failure_exit — Gesamt-Exit ist nicht null')
  console.log('      Schichten: Kindprozesse + Abbruchsemantik + Standard-Runner')
} catch (error) {
  failed = true
  console.log(`FAIL  run_all.failure_path — ${error.message}`)
} finally {
  // Nur das frisch erzeugte Temp-Verzeichnis, kein Glob auf Projektpfade.
  try { rmSync(dir, { recursive: true, force: true }) } catch {}
}
process.exitCode = failed ? 1 : 0
