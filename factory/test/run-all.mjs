// E2E und Rotation laufen unabhaengig voneinander. Ein roter E2E-Lauf darf
// den naechsten Rotationsfall nicht verschlucken; der Exit-Code ist rot, wenn
// einer der beiden Teile rot ist.
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
// Die Ueberschreibungen sind nur fuer den run-all-Fehlerpfadtest da; der
// normale Pfad bleibt exakt e2e.mjs + rotation.mjs.
const parts = [
  { name: 'e2e', script: process.env.FACTORY_TEST_E2E_SCRIPT || path.join(here, 'e2e.mjs') },
  { name: 'rotation', script: process.env.FACTORY_TEST_ROTATION_SCRIPT || path.join(here, 'rotation.mjs') },
]
let failed = false
for (const part of parts) {
  const result = spawnSync(process.execPath, [part.script], {
    stdio: 'inherit',
    env: process.env,
    // Ein hängender Test darf npm test nicht endlos blockieren.
    timeout: 120000,
  })
  if (result.error) {
    console.error(`Testlauf ${part.name} konnte nicht starten: ${result.error.message}`)
    failed = true
  } else if (result.status !== 0) {
    failed = true
  }
}
process.exitCode = failed ? 1 : 0
