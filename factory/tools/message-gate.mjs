#!/usr/bin/env node
// Eine Nachricht ist ein Satz im Kopf und ein ruhiger Rumpf.
//
// Anlass: Commits trugen Trailer wie "Generated with ..." und
// "Co-Authored-By: ...". Sie sagen nichts ueber die Aenderung, stehen im
// Protokoll, und niemand verantwortet sie. Dazu war die Kopfzeile oft ein
// Stichwort ("fix", "update") statt eines Satzes, und im Rumpf fehlte die
// Leerzeile nach dem Kopf.
//
// Regel:
//   Kopf   — genau eine Zeile, hoechstens 72 Zeichen, beginnt gross, endet mit
//            einem Satzzeichen, mindestens drei Woerter. Ein Merge beginnt mit
//            "Merge" und nennt Quelle und Ziel.
//   Rumpf  — eine Leerzeile nach dem Kopf, hoechstens 100 Zeichen je Zeile
//            (Links ausgenommen), keine Trailer.
//   PR     — Titel nach der Kopfregel, Rumpf nicht leer, keine Trailer.
//
// Aufruf:
//   node factory/tools/message-gate.mjs --file .git/COMMIT_EDITMSG
//   node factory/tools/message-gate.mjs --message "Satz."
//   node factory/tools/message-gate.mjs --pr 12
//   node factory/tools/message-gate.mjs --range origin/main..HEAD
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'

// Trailer, die nie in einer Nachricht stehen. Sie nennen ein Werkzeug, nicht
// die Aenderung, und widersprechen der Regel, dass der Autor die Arbeit traegt.
const TRAILER = /(?:🤖\s*)?(?:generated[\s-]*(?:with|by)|co-authored(?:[\s-]*by)?|codebuff|noreply@codebuff)/i

export function trailerProblem(line) {
  const match = String(line || '').match(TRAILER)
  if (!match) return ''
  return `Verbotener Trailer "${match[0].trim()}": "generated with/by" und "co-authored by" gehoeren nie in eine Nachricht.`
}

// Der Kopf ist ein vollstaendiger Satz. Ein Merge ist die Ausnahme: Git und
// GitHub schreiben ihn selbst, er nennt Quelle und Ziel.
export function headerProblem(header) {
  const text = String(header || '').trim()
  if (!text) return 'Die Kopfzeile fehlt.'
  const trailer = trailerProblem(text)
  if (trailer) return trailer
  if (/^Merge\b/.test(text)) {
    const words = text.split(/\s+/).filter(Boolean)
    if (words.length < 4) return 'Die Merge-Kopfzeile nennt Quelle und Ziel nicht.'
    return ''
  }
  if (text.length > 72) return `Die Kopfzeile hat ${text.length} Zeichen (max. 72).`
  if (!/^[A-ZÄÖÜ0-9]/.test(text)) return 'Die Kopfzeile beginnt nicht mit einem Grossbuchstaben.'
  if (!/[.!?]$/.test(text)) return 'Die Kopfzeile ist kein vollstaendiger Satz: das Satzzeichen am Ende fehlt.'
  if (text.split(/\s+/).filter(Boolean).length < 3) return 'Die Kopfzeile ist zu kurz fuer einen Satz.'
  if (/^(wip|fix|update|changes|test|tmp|diverses|stuff|kleinigkeiten)\.?[!]?$/i.test(text)) {
    return `"${text}" ist ein Stichwort, kein Satz.`
  }
  return ''
}

// Der Rumpf erklaert das Warum. Er darf lang sein, aber nicht unlesbar breit,
// und er traegt dieselben Verbote wie der Kopf.
export function bodyProblem(body) {
  const problems = []
  for (const raw of String(body || '').split(/\r?\n/)) {
    const line = raw.replace(/\s+$/, '')
    if (!line.trim()) continue
    const trailer = trailerProblem(line)
    if (trailer) { problems.push(trailer); continue }
    if (line.length > 100 && !/https?:\/\//.test(line)) {
      problems.push(`Zeile mit ${line.length} Zeichen (max. 100): "${line.slice(0, 40)}..."`)
    }
  }
  return problems
}

// Ganze Commit- oder PR-Nachricht: Kopf, Leerzeile, Rumpf.
export function messageProblem(message) {
  const rawLines = String(message || '').replace(/\r\n/g, '\n').split('\n')
  // Kommentarzeilen der Vorlage (`.git/COMMIT_EDITMSG`) sind keine Nachricht —
  // aber ein verbotener Trailer bleibt verboten, auch als Kommentarzeile:
  // mit `commit.cleanup=whitespace/verbatim` landet er sonst im Commit.
  const problems = []
  for (const line of rawLines) {
    if (!/^\s*#/.test(line)) continue
    const trailer = trailerProblem(line)
    if (trailer) problems.push(trailer)
  }
  const lines = rawLines.filter((line) => !/^\s*#/.test(line))
  while (lines.length && !lines[0].trim()) lines.shift()
  if (!lines.length) return problems.length ? problems : ['Die Nachricht ist leer.']
  const head = headerProblem(lines[0].trim())
  if (head) problems.push(head)
  const rest = lines.slice(1)
  const firstContent = rest.findIndex((line) => line.trim())
  if (firstContent === -1) return problems
  if (firstContent === 0) {
    problems.push('Nach der Kopfzeile fehlt die Leerzeile.')
  } else if (rest.slice(0, firstContent).length > 1) {
    problems.push('Zwischen Kopf und Rumpf steht mehr als eine Leerzeile.')
  }
  problems.push(...bodyProblem(rest.slice(firstContent).join('\n')))
  return problems
}

function option(name) {
  const index = process.argv.indexOf(name)
  return index > -1 ? String(process.argv[index + 1] || '') : ''
}

function fail(problems, label) {
  console.error(`MESSAGE GATE BLOCK — ${label}`)
  for (const problem of problems) console.error(`  ${problem}`)
  process.exit(1)
}

function checkText(text, label) {
  const problems = messageProblem(text)
  if (problems.length) fail(problems, label)
  console.log(`MESSAGE GATE pass — ${label}`)
}

function checkFile(file) {
  if (!file) {
    console.error('Aufruf: node factory/tools/message-gate.mjs --file <nachricht>')
    process.exit(2)
  }
  let text = ''
  try {
    text = fs.readFileSync(file, 'utf8')
  } catch (error) {
    console.error(`MESSAGE GATE: ${file} nicht lesbar — ${error.message}`)
    process.exit(2)
  }
  checkText(text, file)
}

function checkPr(number) {
  if (!number) {
    console.error('Aufruf: node factory/tools/message-gate.mjs --pr <nummer>')
    process.exit(2)
  }
  const view = spawnSync('gh', ['pr', 'view', String(number), '--json', 'title,body'], { encoding: 'utf8' })
  if (view.status !== 0) {
    console.error(`MESSAGE GATE: gh pr view ${number} fehlgeschlagen — ${String(view.stderr || '').trim()}`)
    process.exit(2)
  }
  let data
  try {
    data = JSON.parse(view.stdout)
  } catch (error) {
    console.error(`MESSAGE GATE: Antwort von gh ist kein JSON — ${error.message}`)
    process.exit(2)
  }
  const body = String(data.body || '').trim()
  const problems = messageProblem(`${data.title || ''}\n\n${body}`)
  if (!body) problems.push('Der PR-Rumpf ist leer: er nennt Aenderung, Grund und Beleg.')
  if (body && messageProblem(`${data.title || ''}\n\n${body}`).length === 0) {
    // Rumpf ohne Kopfproblem und ohne Trailer: der Satz nach dem Titel ist
    // Pflicht, weil ein PR mehr erklaeren muss als sein Titel.
    if (body.split(/\s+/).filter(Boolean).length < 3) problems.push('Der PR-Rumpf ist zu kurz fuer eine Erklaerung.')
  }
  if (problems.length) fail(problems, `PR #${number}`)
  console.log(`MESSAGE GATE pass — PR #${number}`)
}

function checkRange(range) {
  const log = spawnSync('git', ['log', '--format=%H%x00%B%x1e', range], { encoding: 'utf8' })
  if (log.status !== 0) {
    console.error(`MESSAGE GATE: git log ${range} fehlgeschlagen — ${String(log.stderr || '').trim()}`)
    process.exit(2)
  }
  const commits = String(log.stdout || '').split('\x1e').map((block) => block.trim()).filter(Boolean)
  if (!commits.length) {
    console.log(`MESSAGE GATE pass — keine Commits in ${range}.`)
    return
  }
  let bad = 0
  for (const block of commits) {
    const [hash, ...rest] = block.split('\x00')
    const problems = messageProblem(rest.join('\x00'))
    if (!problems.length) continue
    bad += 1
    console.error(`MESSAGE GATE BLOCK — ${hash.slice(0, 8)}`)
    for (const problem of problems) console.error(`  ${problem}`)
  }
  if (bad) process.exit(1)
  console.log(`MESSAGE GATE pass — ${commits.length} Commit(s) in ${range}.`)
}

const file = option('--file') || option('--message-file')
if (file) checkFile(file)
else if (option('--message')) checkText(option('--message'), 'Kommandozeile')
else if (process.argv.includes('--stdin')) {
  const text = fs.readFileSync(0, 'utf8')
  checkText(text, 'stdin')
} else if (option('--pr')) checkPr(option('--pr'))
else if (option('--range')) checkRange(option('--range'))
else {
  console.error('Aufruf: node factory/tools/message-gate.mjs --file <datei> | --message <text> | --stdin | --pr <nummer> | --range <base..head>')
  process.exit(2)
}
