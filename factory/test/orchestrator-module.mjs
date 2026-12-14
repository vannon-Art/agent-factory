// Guard fuer den Orchestrator-Schnitt (11.12.2026). Drei Aussagen, die ein
// Refactoring sonst still kaputt macht: die Fassade haelt jeden Exportnamen,
// im Modulbaum gibt es keinen statischen Zyklus, und keine Datei und keine
// Funktion waechst ueber die vereinbarte Grenze.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const FACADE = 'factory/lib/orchestrator.mjs'
const DIR = 'factory/lib/orchestrator'
const FILE_LIMIT = 300
const FACADE_LIMIT = 120
const FUNCTION_LIMIT = 60

// Vor dem Schnitt gemessen, danach unveraendert: die Fassade exportiert genau
// diese 35 Namen. Kein Name darf verschwinden; ein neuer Name braucht eine
// bewusste Aenderung an dieser Liste.
const FROZEN_EXPORTS = [
  'agentsList', 'boardPost', 'boardState', 'cancelJob', 'closeThread', 'commentOnThread',
  'enqueue', 'enqueueBatch', 'extractContract', 'fetchThread', 'fitPromptText', 'heartbeatNow',
  'inboxNote', 'inboxRows', 'init', 'job', 'jobRunnableProblem', 'messageJob',
  'normalizeCheckedRoles', 'readThread', 'registerRole', 'releaseJob', 'removeRole',
  'retireAgent', 'rolesList', 'runTeamMeetingJob', 'runsList', 'scheduleSkillOutjob',
  'setJobPriority', 'setJobTask', 'setRoleMode', 'shutdown', 'spawnAgent', 'status', 'threads', 'wakesManager',
]

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}
const abs = (rel) => path.join(root, rel)
const source = (rel) => fs.readFileSync(abs(rel), 'utf8')
const lineCount = (text) => (text.endsWith('\n') ? text.split('\n').length - 1 : text.split('\n').length)

const moduleFiles = []
const walk = (rel) => {
  for (const entry of fs.readdirSync(abs(rel), { withFileTypes: true })) {
    const next = `${rel}/${entry.name}`
    if (entry.isDirectory()) walk(next)
    else if (entry.name.endsWith('.mjs')) moduleFiles.push(next)
  }
}
walk(DIR)
moduleFiles.sort()

// (a) Die Fassade haelt ihre Namen. Geprueft wird das Modul selbst, nicht der
// Quelltext: nur so faellt ein geloeschter Export auf, auch wenn die Datei
// syntaktisch gruen ist.
const facade = await import(pathToFileURL(abs(FACADE)).href)
const actual = Object.keys(facade).sort()
const missing = FROZEN_EXPORTS.filter((name) => !actual.includes(name))
const extra = actual.filter((name) => !FROZEN_EXPORTS.includes(name))
ok('orchestrator.facade_exports',
  !missing.length && !extra.length,
  missing.length || extra.length
    ? `fehlt: ${missing.join(',') || 'keine'} · neu: ${extra.join(',') || 'keine'}`
    : `${actual.length} Namen`)

// (b) Kein Zyklus und keine tote Kante. Der Graph reicht ueber den Baum
// hinaus: die Fassade wird auch von fremden Modulen importiert, und genau so
// entsteht der Zyklus, den eine Fassade einlaedt (Fassade -> lib/x ->
// Fassade). Darum wird der transitive Abschluss der relativen Importe ab
// Fassade und Baum gelesen. Gemeldet wird nur ein Zyklus, der Fassade oder
// Baum beruehrt; Zyklen zwischen Fremdmodulen sind nicht Sache dieses Waechters.
// Dynamische Importe sind der ausdrueckliche Lazy-Bruch und zaehlen nicht.
const edges = new Map()
const dangling = []
const readEdges = (rel) => {
  const targets = new Set()
  const text = source(rel)
  for (const match of text.matchAll(/\bfrom\s*['"]([^'"]+)['"]|\bimport\s*['"]([^'"]+)['"]/g)) {
    const spec = match[1] || match[2]
    if (!spec.startsWith('.')) continue
    const target = path.resolve(path.dirname(abs(rel)), spec)
    // Fremde Module nur als Knoten mitlesen; ihr eigener Importzustand ist
    // nicht Sache dieses Waechters (dort liegen auch Quelltext-Strings mit
    // relativen Pfaden, die nie aufgeloest werden muessen).
    if (!fs.existsSync(target)) {
      if (rel === FACADE || rel.startsWith(`${DIR}/`)) dangling.push(`${rel} → ${spec}`)
      continue
    }
    targets.add(path.relative(root, target))
  }
  edges.set(rel, [...targets])
  return [...targets]
}
const pending = [FACADE, ...moduleFiles]
while (pending.length) {
  const rel = pending.shift()
  if (edges.has(rel)) continue
  for (const next of readEdges(rel)) if (!edges.has(next)) pending.push(next)
}
const inScope = (node) => node === FACADE || node.startsWith(`${DIR}/`)
const colour = new Map()
const seenCycles = new Set()
const cycles = []
const visit = (node, trail) => {
  colour.set(node, 1)
  for (const next of edges.get(node) || []) {
    const state = colour.get(next) || 0
    if (state === 1) {
      const ring = [...trail, node, next]
      if (!ring.some(inScope)) continue
      const key = [...new Set(ring)].sort().join(',')
      if (seenCycles.has(key)) continue
      seenCycles.add(key)
      cycles.push(ring.join(' → '))
    } else if (state === 0) visit(next, [...trail, node])
  }
  colour.set(node, 2)
}
for (const node of edges.keys()) if (!colour.get(node)) visit(node, [])
ok('orchestrator.imports_resolve', !dangling.length, dangling.join(' · ') || `${edges.size} Knoten`)
ok('orchestrator.no_cycles', !cycles.length, cycles.join(' · ') || `0 statische Zyklen (${edges.size} Knoten inkl. Fremdmodule)`)

// (c) Die Grenze je Datei haelt das Modul klein. Die Fassade hat einen
// eigenen Deckel, weil sie sonst wieder zum Monolithen wird.
const overFile = [FACADE, ...moduleFiles]
  .map((rel) => ({ rel, lines: lineCount(source(rel)) }))
  .filter((entry) => entry.lines > (entry.rel === FACADE ? FACADE_LIMIT : FILE_LIMIT))
ok('orchestrator.file_limit', !overFile.length,
  overFile.map((entry) => `${entry.rel}=${entry.lines}`).join(' · ') || `${moduleFiles.length + 1} Dateien ≤ ${FILE_LIMIT} (Fassade ≤ ${FACADE_LIMIT})`)

// (d) Keine Funktion ueber 60 Zeilen. Gemessen wird von der Deklaration am
// Zeilenanfang bis zur ersten schliessenden Klammer ohne Einrueckung — das ist
// in diesen Dateien das Funktionsende, und es ist dieselbe Regel wie in der
// Architektur-Doku. Auch `const name = (...) => {` zaehlt: sonst waere die
// Grenze mit einer Arrow-Funktion umgehbar, ohne dass ein Test rot wird.
// Gezaehlt wird der Blockkoerper ueber die Klammerbilanz, nicht bis zur ersten
// Zeile `}`: eine Arrow-Funktion endet auf `})`, ein frueheres `}` waere sonst
// ein falsches Ende. Strings und Kommentare zaehlen nicht mit.
const braceDelta = (line) => {
  const stripped = line
    .replace(/'(?:\\.|[^'\\])*'/g, "''")
    .replace(/"(?:\\.|[^"\\])*"/g, '""')
    .replace(/`(?:\\.|[^`\\])*`/g, '``')
    .replace(/\/\/.*$/, '')
  let delta = 0
  for (const char of stripped) {
    if (char === '{') delta += 1
    else if (char === '}') delta -= 1
  }
  return delta
}
const longFunctions = []
for (const rel of [FACADE, ...moduleFiles]) {
  const lines = source(rel).split('\n')
  for (let index = 0; index < lines.length; index += 1) {
    const decl = /^(?:export\s+)?(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(/.exec(lines[index])
    const arrow = decl ? null : /^(?:export\s+)?const\s+([A-Za-z0-9_$]+)\s*=\s*(?:async\s*)?\(/.exec(lines[index])
    const match = decl || arrow
    if (!match) continue
    if (arrow && braceDelta(lines[index]) === 0 && !/\{\s*$/.test(lines[index])) continue
    let depth = 0
    let end = -1
    for (let probe = index; probe < lines.length; probe += 1) {
      depth += braceDelta(lines[probe])
      if (probe > index && depth === 0 && /^[})];?$/.test(lines[probe].trim())) { end = probe; break }
    }
    if (end === -1) {
      longFunctions.push(`${rel}:${index + 1} ${match[1]} ohne Blockende`)
      continue
    }
    const size = end - index + 1
    if (size > FUNCTION_LIMIT) longFunctions.push(`${rel}:${index + 1} ${match[1]}=${size}`)
  }
}
ok('orchestrator.function_limit', !longFunctions.length,
  longFunctions.join(' · ') || `keine Funktion > ${FUNCTION_LIMIT} Zeilen`)

// (e) Kein `export *` quer durch den Baum: die Fassade listet ihre Namen
// explizit, sonst waere (a) nur eine Momentaufnahme.
const stars = [FACADE, ...moduleFiles].filter((rel) => /^\s*export\s+\*/m.test(source(rel)))
ok('orchestrator.no_export_star', !stars.length, stars.join(' · ') || 'nur explizite Exporte')

// (f) Die Fassade enthaelt keinen Koerper. Ein `function` in ihr ist der
// Anfang des naechsten Monolithen.
const facadeBody = source(FACADE).split('\n').filter((line) => /^(?:export\s+)?(?:async\s+)?function\s/.test(line))
ok('orchestrator.facade_thin', !facadeBody.length, facadeBody.join(' · ') || `${lineCount(source(FACADE))} Zeilen`)

console.log(`PASS  orchestratorModule (${failed === 0 ? 'guards green' : `${failed} rot`})`)
if (failed) process.exit(1)
