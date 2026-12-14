#!/usr/bin/env node
// Das Pruefmanifest schreiben: welche benannten Faelle eine Suite hat.
//
// Quelle ist ein echter Lauf (`verify.mjs`), nicht eine Handliste. Je Suite
// werden die `PASS  <name>`-Zeilen gelesen und als Pflichtnamen abgelegt.
//
// Regeln:
//   - Ein neuer Name kommt dazu (sichtbar im Diff). Er ist erlaubt, muss aber
//     bewusst aufgenommen werden; sonst warnt der naechste Lauf.
//   - Ein Name verschwindet nur mit `--prune`. Ohne das Flag ist der Lauf rot,
//     weil ein Pflichtfall fehlt — genau die Regel, die eine Zahl nicht kann.
//   - Eine Suite ohne Treffer im Log bleibt unangetastet und wird genannt.
//
// Aufruf: node factory/tools/checks-record.mjs --log <datei> [--prune]
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..', '..')
const abs = (rel) => path.join(ROOT, rel)
const TARGET = 'factory/test/checks.mjs'

const argv = process.argv.slice(2)
const at = argv.indexOf('--log')
const logPath = at !== -1 ? argv[at + 1] : null
const prune = argv.includes('--prune')
if (!logPath || !fs.existsSync(logPath)) {
  console.error('Aufruf: node factory/tools/checks-record.mjs --log <verify-log> [--prune]')
  process.exit(1)
}

const log = fs.readFileSync(logPath, 'utf8')
const blocks = log.split(/^### /m).slice(1)
const seen = new Map()
for (const block of blocks) {
  const head = block.split('\n', 1)[0].trim()
  const match = /^(.+?) (\d+)ms (?:exit=(\d+)|tool_fault|skip)/.exec(head)
  if (!match) continue
  const label = match[1].trim()
  const exit = match[3] ?? 'skip'
  const names = [...block.matchAll(/^PASS  (\S+)/gm)].map((entry) => entry[1])
  if (!names.length) continue
  // Nur ein sauberer Block ist eine Quelle. Ein roter Lauf wuerde sonst seine
  // halbe Namensliste als Pflichtstand schreiben.
  if (exit !== '0' || /^FAIL  /m.test(block)) {
    console.error(`uebersprungen: ${label} (exit=${exit}, FAIL vorhanden)`)
    continue
  }
  // Rotation laeuft als Fall je Prozess; der Label traegt den Fall.
  const rotation = /^rotation (.+)$/.exec(label)
  const key = rotation ? `rotation.${rotation[1]}` : label
  seen.set(key, [...new Set(names)].sort())
}

const current = (await import(new URL(`../test/checks.mjs`, import.meta.url).href)).REQUIRED
const next = { ...current }
const added = []
const removed = []
for (const [key, names] of [...seen].sort(([a], [b]) => a.localeCompare(b, 'en'))) {
  const before = current[key] || []
  const fresh = names.filter((name) => !before.includes(name))
  const gone = before.filter((name) => !names.includes(name))
  if (gone.length && !prune) {
    for (const name of gone) removed.push(`${key}: ${name}`)
  }
  const merged = prune ? names : [...new Set([...before, ...names])].sort()
  next[key] = merged
  for (const name of fresh) added.push(`${key}: ${name}`)
}
for (const key of Object.keys(current)) {
  if (!seen.has(key)) console.error(`nicht im Log: ${key} — Eintrag bleibt stehen`)
}

const keys = Object.keys(next).sort((a, b) => a.localeCompare(b, 'en'))
const lines = keys.map((key) => `  ${JSON.stringify(key)}: [\n${next[key].map((name) => `    ${JSON.stringify(name)},`).join('\n')}\n  ],`)
const text = `// Pflichtfaelle je Suite. Geschrieben von \`npm run checks:record\` aus einem
// echten Lauf; gelesen von \`verify.mjs\`. Ein fehlender Name ist rot, ein neuer
// Name ist gelb. Keine Summe, kein Sollwert: die Menge der Namen ist die
// Aussage. Wer einen Fall entfernt, nimmt ihn mit \`--prune\` und einem Grund im
// Commit bewusst heraus.
export const REQUIRED = {
${lines.join('\n')}
}
`
fs.writeFileSync(abs(TARGET), text)
console.log(`WRITE ${TARGET} — ${keys.length} Suiten, ${added.length} neue Namen${removed.length ? `, ${removed.length} fehlend` : ''}`)
for (const line of added) console.log(`  + ${line}`)
for (const line of removed) console.error(`  - ${line} (fehlt im Lauf; \`--prune\` nimmt ihn heraus)`)
if (removed.length && !prune) process.exitCode = 1
