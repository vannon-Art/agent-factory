// Der eingecheckte Build muss der Build des Quellstands sein.
//
// `server/static.mjs:81` liefert `factory/ui-dist/l4-app.js` aus.
// Ist der Commit-Build aelter als `factory/web/*` oder
// `factory/ui/*`, bekommen Nutzer Code, den kein Test gesehen hat. Dieser Lauf
// baut in ein Temp-Verzeichnis und vergleicht die Bytes; der Baum bleibt sauber.
//
// Eigenstaendig: `node factory/test/ui-bundle-fresh.mjs`.
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const COMMITTED = path.join(ROOT, 'factory', 'ui-dist', 'l4-app.js')
const OUT = path.join(ROOT, 'factory', 'test', '.bundle-fresh')
const VITE = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js')

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

fs.rmSync(OUT, { recursive: true, force: true })
let build = null
try {
  if (!fs.existsSync(VITE)) {
    console.log('FAIL  uiBundle.toolchain — node_modules/vite fehlt; `npm ci` ausfuehren.')
    process.exit(1)
  }
  build = spawnSync(process.execPath, [VITE, 'build', '--outDir', OUT, '--emptyOutDir', '--logLevel', 'error'], {
    cwd: ROOT,
    encoding: 'utf8',
  })
  const built = path.join(OUT, 'l4-app.js')
  ok('uiBundle.build_ok', build.status === 0 && fs.existsSync(built),
    build.status === 0 ? `${fs.statSync(built).size} Bytes` : String(build.stderr || build.stdout).slice(0, 200))

  const committed = fs.readFileSync(COMMITTED)
  const fresh = fs.existsSync(built) ? fs.readFileSync(built) : Buffer.alloc(0)
  // Byte-Gleichheit ist die einzige Aussage, die zaehlt. Sie deckt jeden
  // Quellunterschied ab, auch den Fix am Sitz ("seat"), ohne eine zweite
  // Markerliste zu pflegen, die selbst veraltet. Die Bytes schliessen die
  // Zeilenenden ein: `factory/ui-dist/** -text` in `.gitattributes` haelt den
  // Arbeitsbaum auf dem Blob, damit ein Windows-Checkout nicht CRLF gegen den
  // LF-Build stellt und der Vergleich trotzdem echte Aenderungen sieht.
  ok('uiBundle.byte_equal', committed.length > 0 && committed.equals(fresh),
    `${committed.length} eingecheckt / ${fresh.length} gebaut`)
} finally {
  fs.rmSync(OUT, { recursive: true, force: true })
}

if (failed) {
  console.log(`UI-Build-Frische rot: ${failed} FAIL`)
  process.exit(1)
}
console.log('UI-Build-Frische gruen')
