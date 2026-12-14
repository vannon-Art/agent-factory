#!/usr/bin/env node
// INVENTAR.csv aus Git erzeugen — nicht aus der Arbeitskopie.
//
// Warum: Bytes und Zeilen aus dem Worktree kodieren fremde, noch nicht
// committete Aenderungen. Dann stimmt die CSV im eigenen Lauf, aber ein
// sauberer Checkout faellt durch Gate 0. Die Quelle ist deshalb der Index
// (was der naechste Commit enthaelt) oder HEAD.
//
// Aufruf:
//   node factory/tools/inventory.mjs          # Index
//   node factory/tools/inventory.mjs --head   # letzter Commit
//
// Bestehende Bereich/Typ/Zweck-Angaben bleiben erhalten. Neue Dateien
// bekommen sie abgeleitet. Ausgabe ist CRLF wie die Datei.
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const CSV = 'INVENTAR.csv'
const fromHead = process.argv.includes('--head')

const listing = fromHead
  ? execFileSync('git', ['ls-tree', '-r', '-z', 'HEAD'], { maxBuffer: 64 * 1024 * 1024 }).toString('utf8')
  : execFileSync('git', ['ls-files', '-s', '-z'], { maxBuffer: 64 * 1024 * 1024 }).toString('utf8')

const entries = []
for (const record of listing.split('\0')) {
  if (!record) continue
  const tab = record.indexOf('\t')
  if (tab < 0) continue
  const meta = record.slice(0, tab).split(' ')
  const file = record.slice(tab + 1)
  if (file === CSV) continue
  const blob = fromHead ? meta[2] : meta[1]
  if (!blob) continue
  entries.push({ blob, path: file })
}

// Ein `cat-file --batch` statt 741 Prozesse. Grosse Puffer, ein Lauf.
const blobs = [...new Set(entries.map((entry) => entry.blob))]
const out = execFileSync('git', ['cat-file', '--batch'], {
  input: `${blobs.join('\n')}\n`,
  maxBuffer: 512 * 1024 * 1024,
})

const sizeOf = new Map()
const linesOf = new Map()
const purposeOf = new Map()
let at = 0
while (at < out.length) {
  const nl = out.indexOf(10, at)
  if (nl < 0) break
  const header = out.slice(at, nl).toString('utf8')
  const [sha, type, sizeText] = header.split(' ')
  const size = Number(sizeText)
  const start = nl + 1
  const body = out.slice(start, start + size)
  const binary = body.includes(0)
  // Gemessen wird die **Blob-Form** (LF), nicht die Arbeitskopie. Ein
  // Windows-Checkout schreibt CRLF, ein Linux-Runner LF; die CSV darf nicht
  // davon abhaengen. CRLF im Blob wird ebenfalls auf LF gebracht, damit
  // `baseline-gate` auf beiden Plattformen dieselbe Zahl sieht.
  const text = binary ? body : Buffer.from(body.toString('utf8').replace(/\r\n/g, '\n'), 'utf8')
  sizeOf.set(sha, text.length)
  linesOf.set(sha, binary ? 0 : text.toString('utf8').split('\n').length - (text.length && text[text.length - 1] === 10 ? 1 : 0))
  if (!purposeOf.has(sha) && !binary) {
    for (const line of text.toString('utf8').split(/\r?\n/).slice(0, 12)) {
      const trimmed = line.trim()
      const match = /^(\/\/|#)\s?(.+)$/.exec(trimmed)
      if (match) { purposeOf.set(sha, match[2].slice(0, 120)); break }
    }
  }
  at = start + size + 1
}

const old = new Map()
if (fs.existsSync(CSV)) {
  for (const line of fs.readFileSync(CSV, 'utf8').split(/\r?\n/)) {
    const match = /^"([^"]*)","([^"]*)","(\d+)","(\d+)","([^"]*)","(.*)"$/.exec(line)
    if (match) old.set(match[1], { bereich: match[2], typ: match[5], zweck: match[6] })
  }
}

const areaOf = (rel) => {
  const parts = rel.split('/')
  if (parts.length === 1) return 'root'
  if (parts[0] === 'factory') return parts.length === 2 ? 'factory (Dateien)' : `factory/${parts[1]}`
  return parts[0]
}
const typeOf = (rel) => {
  const base = rel.split('/').pop()
  const dot = base.lastIndexOf('.')
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : 'ohne'
}

let totalLines = 0
let totalBytes = 0
const rows = entries.map((entry) => {
  const bytes = sizeOf.get(entry.blob) || 0
  const lines = linesOf.get(entry.blob) || 0
  totalLines += lines
  totalBytes += bytes
  const prior = old.get(entry.path)
  return {
    path: entry.path,
    bereich: prior?.bereich || areaOf(entry.path),
    bytes,
    lines,
    typ: prior?.typ || typeOf(entry.path),
    zweck: prior?.zweck || purposeOf.get(entry.blob) || '—',
  }
}).sort((a, b) => a.path.localeCompare(b.path, 'en'))

const csv = ['"pfad","bereich","bytes","zeilen","typ","zweck"']
  .concat(rows.map((row) => `"${row.path}","${row.bereich}","${row.bytes}","${row.lines}","${row.typ}","${row.zweck}"`))
  .join('\r\n')
fs.writeFileSync(CSV, `${csv}\r\n`, 'utf8')
console.log(`INVENTAR.csv: ${rows.length} Zeilen, ${totalLines} Zeilen Text, ${totalBytes} Bytes (${fromHead ? 'HEAD' : 'Index'})`)
