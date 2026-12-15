// Abnahme: keine Datei waechst ueber 400 physische Zeilen — ausser der Bestand
// steht in `loc-baseline.json` und bleibt dort auf dem gemessenen Stand.
//
// Warum mechanisch: "bitte klein halten" ist kein Gate. Eine Grenze, die nur in
// einer Doku-Zeile steht, wird beim naechsten Feature gebrochen, und niemand
// merkt es, weil niemand 200 Dateien zaehlt. Dieser Lauf zaehlt.
//
// Regeln (genau vier, absichtlich nicht mehr):
//   1. Jede Datei im Scan ueber `LIMIT` Zeilen, die NICHT in der Baseline
//      steht, ist rot. Neue Monster sind damit verboten.
//   2. Eine gelistete Datei darf nicht ueber ihre Zahl wachsen.
//   3. Eine gelistete Datei darf auch nicht unter ihre Zahl fallen. Die
//      Baseline ist ein Ratchet: sie zieht nach. Eine Datei, die kleiner wird,
//      ist rot, bis der Eintrag nachgezogen (oder entfernt) ist — sonst darf
//      dieselbe Datei spaeter wieder auf die alte Groesse wachsen, und niemand
//      sieht es. Vorher war das gruen, und genau darum standen elf Eintraege
//      ueber dem echten Wert.
//   4. Jeder Baseline-Pfad muss im Scan liegen.
//
// Die Zahl der Eintraege schrumpft nur. `--write` verweigert einen Zuwachs.
//
// Nicht gescannt: `factory/ui-dist/**` (Vite-Build-Ausgabe) und
// `factory/test/**` (Tests duerfen lang sein — sie sind die Belege) und
// `node_modules`.
//
// Baseline nachziehen: `node factory/test/loc-limit.mjs --write`. Das Werkzeug
// misst, es schaetzt nicht. Es traegt nur ein, was heute ueber `LIMIT` liegt;
// eine Datei unter der Grenze verliert ihren Eintrag.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..', '..')
const BASELINE = path.join(HERE, 'loc-baseline.json')
const LIMIT = 400

// Drei Gruppen, drei Endungen: Runtime, UI-Module, React-Panels. Wer eine vierte
// Quelle baut, traegt sie hier ein — nicht in einem zweiten Werkzeug.
const GROUPS = [
  { dir: 'factory/lib', ext: ['.mjs'] },
  { dir: 'factory/ui', ext: ['.js'] },
  { dir: 'factory/web', ext: ['.jsx'] },
]
const SKIP_DIRS = new Set(['node_modules', '.git', 'ui-dist', '.cache'])

const write = process.argv.includes('--write')

// Zeilen wie im Editor gezaehlt: ein abschliessender Zeilenumbruch macht keine
// zusaetzliche Zeile. Fuer alle Dateien im Baum ist das dieselbe Zahl wie `wc -l`.
const lineCount = (abs) => {
  const text = fs.readFileSync(abs, 'utf8')
  const parts = text.split('\n').length
  return text.endsWith('\n') ? parts - 1 : parts
}

// Die Regeln als reine Funktion: Messung rein, Verstoesse raus. Der Selbsttest
// unten faehrt dieselbe Funktion mit erfundenen Zahlen — eine Regel, die nie
// rot werden kann, ist keine Regel.
const judge = (measuredMap, baselineMap) => {
  const unlisted = [...measuredMap.entries()]
    .filter(([rel, lines]) => lines > LIMIT && !(rel in baselineMap))
    .map(([rel, lines]) => `${rel}: ${lines} Zeilen, nicht in der Baseline`)
  const grown = [...measuredMap.entries()]
    .filter(([rel, lines]) => rel in baselineMap && lines > Number(baselineMap[rel]))
    .map(([rel, lines]) => `${rel}: Baseline ${baselineMap[rel]}, jetzt ${lines}`)
  const stale = [...measuredMap.entries()]
    .filter(([rel, lines]) => rel in baselineMap && lines < Number(baselineMap[rel]))
    .map(([rel, lines]) => `${rel}: Baseline ${baselineMap[rel]}, jetzt ${lines} — kleiner als die Baseline; \`node factory/test/loc-limit.mjs --write\` zieht nach`)
  return { unlisted, grown, stale }
}

const files = []
const walk = (rel) => {
  const abs = path.join(ROOT, rel)
  if (!fs.existsSync(abs)) return
  for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
    const child = `${rel}/${entry.name}`
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) walk(child)
      continue
    }
    const group = GROUPS.find((g) => rel === g.dir || rel.startsWith(`${g.dir}/`))
    if (group && group.ext.some((ext) => entry.name.endsWith(ext))) files.push(child)
  }
}
for (const group of GROUPS) walk(group.dir)

const measured = new Map(files.sort().map((rel) => [rel, lineCount(path.join(ROOT, rel))]))

if (write) {
  const listed = [...measured.entries()]
    .filter(([, lines]) => lines > LIMIT)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  // Die Liste ist ein Ratchet, keine Sammelstelle: sie schrumpft. Ein neuer
  // Eintrag wuerde einen gewachsenen Monolithen nachtragen, statt ihn zu teilen.
  let previous = null
  let previousSizes = {}
  try {
    const old = JSON.parse(fs.readFileSync(BASELINE, 'utf8'))
    previous = old.files && typeof old.files === 'object' ? Object.keys(old.files).length : null
    previousSizes = old.files && typeof old.files === 'object' ? old.files : {}
  } catch {
    previous = null
  }
  if (previous !== null && listed.length > previous) {
    console.error(`WRITE verweigert — ${listed.length} Eintraege waeren mehr als die ${previous} im Bestand. Die Liste schrumpft nur: eine Datei ueber ${LIMIT} ohne Eintrag ist rot und wird geteilt, nicht eingetragen.`)
    process.exit(1)
  }
  const grown = listed.filter(([rel, lines]) => previousSizes[rel] != null && lines > Number(previousSizes[rel]))
  if (grown.length) {
    console.error(`WRITE verweigert — Wachstum: ${grown.map(([rel, lines]) => `${rel} ${previousSizes[rel]}→${lines}`).join(', ')}. Die Baseline ist ein Ratchet: reduzieren oder teilen, nicht eintragen.`)
    process.exit(1)
  }
  const payload = {
    limit: LIMIT,
    note: 'Bestand bei Einfuehrung des Gates. Der Stand ist ein Ratchet: jede gelistete Datei muss auf ihrer Zahl stehen, Wachstum und Rueckgang sind beide rot; wer sie unter die Grenze teilt, loescht den Eintrag. Die Zahl der Eintraege schrumpft nur.',
    files: Object.fromEntries(listed),
  }
  fs.writeFileSync(BASELINE, `${JSON.stringify(payload, null, 2)}\n`)
  console.log(`WRITE factory/test/loc-baseline.json — ${listed.length} Dateien ueber ${LIMIT} Zeilen von ${measured.size} gemessenen${previous === null ? '' : ` (vorher ${previous})`}`)
  process.exit(0)
}

let failed = 0
const ok = (name, faults, detail) => {
  if (!faults.length) {
    console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
    return
  }
  failed += 1
  console.log(`FAIL  ${name} — ${faults.length} Verletzung(en)`)
  for (const fault of faults.slice(0, 20)) console.log(`        · ${fault}`)
  if (faults.length > 20) console.log(`        · … +${faults.length - 20} weitere`)
}

let baseline = {}
let baselineFaults = []
try {
  const parsed = JSON.parse(fs.readFileSync(BASELINE, 'utf8'))
  if (Number(parsed.limit) !== LIMIT) baselineFaults.push(`Baseline nennt Grenze ${parsed.limit}, Werkzeug ${LIMIT}`)
  baseline = parsed.files && typeof parsed.files === 'object' ? parsed.files : {}
  if (!Object.keys(baseline).length) baselineFaults.push('Baseline ist leer — dann ist jede Datei ueber der Grenze rot')
} catch (error) {
  baselineFaults.push(`Baseline nicht lesbar: ${error.message}`)
}

// Eine Sonde, die nichts findet, ist nicht gruen. Gemessen sind heute 304
// Dateien; 200 ist die Untergrenze, ab der ein kaputter Scan auffaellt.
ok('loc.scan', measured.size < 200 ? [`nur ${measured.size} Dateien gemessen`] : [], `${measured.size} Dateien, Grenze ${LIMIT}`)

const { unlisted, grown, stale } = judge(measured, baseline)

ok('loc.unlisted', unlisted, unlisted.length
  ? `${unlisted.length} Datei(en) ueber ${LIMIT} ohne Baseline-Eintrag`
  : `keine unbekannte Datei ueber ${LIMIT}`)

// Wachstum zaehlt gegen die Zahl in der Baseline, nicht gegen die Grenze: eine
// Datei mit 900 Zeilen darf nicht wachsen, nur weil sie schon ueber 400 liegt.
ok('loc.no_growth', grown, grown.length
  ? `${grown.length} gelistete Datei(en) gewachsen`
  : `${Object.keys(baseline).length} gelistete Datei(en) nicht gewachsen`)

// Rueckgang ist genauso ein Befund: die Baseline behauptet eine Groesse, die
// nicht mehr stimmt. Bleibt sie stehen, ist der Puffer fuer die naechste
// Aenderung geschenkt und der Waechter still.
ok('loc.baseline_ratchet', stale, stale.length
  ? `${stale.length} gelistete Datei(en) unter ihrer Baseline — Eintrag nachziehen`
  : `${Object.keys(baseline).length} gelistete Datei(en) auf dem gemessenen Stand`)

const missing = Object.keys(baseline)
  .filter((rel) => !measured.has(rel))
  .map((rel) => `${rel}: in der Baseline, aber nicht im Scan (umbenannt oder geloescht?)`)

// Der konkrete Defekt, der das Gate still machte: ein Eintrag fuer eine Datei,
// die gar nicht ueber der Grenze liegt. Dann behauptet die Baseline eine
// Ausnahme fuer eine Datei, die keine braucht — und der naechste Zuwachs laeuft
// gegen die falsche Zahl. Der Fall wird ausgeloest, sobald ein Eintrag unter
// `LIMIT` steht; das ist rot, nicht "stale".
const underLimit = Object.entries(baseline)
  .filter(([rel, lines]) => measured.has(rel) && Number(lines) <= LIMIT)
  .map(([rel, lines]) => `${rel}: Baseline ${lines} <= ${LIMIT} — Eintrag entfernen`)

ok('loc.baseline_paths', [...baselineFaults, ...missing], baselineFaults.length || missing.length
  ? `${baselineFaults.length + missing.length} Baseline-Eintrag(e) unbrauchbar`
  : `alle ${Object.keys(baseline).length} Baseline-Pfade existieren`)

// Eine Ausnahme ohne Not ist eine falsche Zahl. Ausgeloest, sobald ein Eintrag
// unter der Grenze steht.
ok('loc.baseline_needed', underLimit, underLimit.length
  ? `${underLimit.length} Eintrag(e) unter der Grenze — die Datei braucht keine Ausnahme`
  : `kein Eintrag unter ${LIMIT}`)

// Der Waechter prueft sich selbst. Erfundene Messung, echter Bestand: gleiche
// Zahl ist gruen, ein Eintrag um eins zu hoch (die Datei ist geschrumpft) und
// ein Eintrag um eins zu niedrig (die Datei ist gewachsen) sind beide rot, und
// eine Datei ueber der Grenze ohne Eintrag ebenso. Faellt eine dieser
// Richtungen aus, war der Ratchet nur Prosa.
const PROBE = 'factory/lib/probe.mjs'
const probeFaults = []
const clean = judge(new Map([[PROBE, 500]]), { [PROBE]: 500 })
if (clean.unlisted.length || clean.grown.length || clean.stale.length) probeFaults.push('gleiche Zahl im Bestand ist rot')
const raised = judge(new Map([[PROBE, 500]]), { [PROBE]: 501 })
if (!raised.stale.length) probeFaults.push('Baseline um 1 zu hoch bleibt gruen — der Rueckgang faellt nicht auf')
const lowered = judge(new Map([[PROBE, 500]]), { [PROBE]: 499 })
if (!lowered.grown.length) probeFaults.push('Baseline um 1 zu niedrig bleibt gruen — das Wachstum faellt nicht auf')
const caught = judge(new Map([[PROBE, 500]]), {})
if (!caught.unlisted.length) probeFaults.push(`Datei ueber ${LIMIT} ohne Eintrag bleibt gruen`)
ok('loc.ratchet_selftest', probeFaults, 'vier Faelle im Speicher: gleich, +1, -1, ohne Eintrag')

console.log(`loc-limit: 6 Pruefungen, ${failed} Fehler, ${measured.size} Dateien, Grenze ${LIMIT}, ${Object.keys(baseline).length} in der Baseline`)
process.exitCode = failed ? 1 : 0
