#!/usr/bin/env node
// Eine Nachricht ist ein Satz im Kopf und ein ruhiger Rumpf.
//
// Anlass: Commits trugen Trailer wie "Generated with ..." und
// "Co-Authored-By: ...". Sie sagen nichts ueber die Aenderung, stehen im
// Protokoll, und niemand verantwortet sie. Dazu war die Kopfzeile oft ein
// Stichwort ("fix", "update") statt eines Satzes, und im Rumpf fehlte die
// Leerzeile nach dem Kopf.
//
// Regel (Pflichtgate fuer jede Git-Operation):
//   Kopf   — genau eine Zeile, hoechstens 72 Zeichen, beginnt gross, endet mit
//            einem Satzzeichen, mindestens drei Woerter. Ein Merge beginnt mit
//            "Merge" und nennt Quelle und Ziel. Branch-Stichwoerter und
//            Conventional-Prefixe (feat/, fix:, merge/ ...) sind verboten:
//            Der Kopf ist ein Satz, kein Etikett.
//   Rumpf  — eine Leerzeile nach dem Kopf, hoechstens 100 Zeichen je Zeile
//            (Links ausgenommen), keine Trailer, und mindestens 100 Woerter:
//            er erklaert jede Aenderung des Commits (was, warum, Beleg).
//            Absaetze sind vollstaendige Saetze (Grossbuchstabe am Anfang,
//            Satzzeichen am Ende), und der Rumpf traegt Bildsprache —
//            mindestens einen bildhaften Vergleich, markiert mit
//            "bildlich", "wie ein ..." oder "als ob".
//   Merge  — ein Merge-Kopf verlangt im Rumpf die Erklaerung in drei Saetzen:
//            was gesammelt wurde, welcher Gedanke dahinterstand, und was
//            das aendert. "Sammlung und Merge" ohne diese Erklaerung ist
//            verboten, weil sie den Leser mit einem Etikett statt einer
//            Geschichte allein laesst.
//   PR     — Titel nach der Kopfregel; der Rumpf fasst alle Commits des PR
//            in einem Body zusammen (mindestens 100 Woerter), keine Trailer.
//   Merge  — der Body ist das Dev-Tagebuch: er enthaelt die PR- und
//            Commit-Bodies der eingegliederten Commits woertlich.
//
// Aufruf:
//   node factory/tools/message-gate.mjs --file .git/COMMIT_EDITMSG
//   node factory/tools/message-gate.mjs --message "Satz."
//   node factory/tools/message-gate.mjs --pr 12
//   node factory/tools/message-gate.mjs --range origin/main..HEAD
//   node factory/tools/message-gate.mjs --diary <merge-commit> <themenzweig>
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
  // Branch-Stichwort oder Conventional-Prefix statt Satz: verboten. Die
  // einzige Merge-Form mit Doppelpunkt, die durchgeht, ist die kanonische
  // Tagebuch-Zeile von flow:close — sie muss ihre Erklaerung im Rumpf
  // tragen (siehe sammlungProblem), statt sich hinter "Merge:" zu verstecken.
  const canonicalDiary = /^Merge:\s+Zweig\s+.+\s+in\s+sammel\s+eingegliedert\.?$/i.test(text)
  if (!canonicalDiary && /^(feat|fix|chore|refactor|docs?|test|ci|merge|release|hotfix|wip)(\/|:)/i.test(text)) {
    return `"${text}" ist ein Branch- oder Prefix-Stichwort, kein Satz: der Kopf muss die Aenderung in einem vollstaendigen Satz nennen.`
  }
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

// Pflichtgate: der Rumpf erklaert jede Aenderung des Commits. Mindestens
// 100 Woerter — was geaendert wurde, warum, und welcher Beleg es traegt.
// Gezaehlt werden Woerter (getrennt durch Leerzeichen), nicht Zeichen:
// Fuelltext aus einem Wort ist kein Tagebuch.
export const MIN_BODY_WORDS = 100

export function wordCount(text) {
  return String(text || '').split(/\s+/).filter(Boolean).length
}

export function bodyWordProblem(body) {
  const words = wordCount(body)
  if (words >= MIN_BODY_WORDS) return ''
  return `Der Rumpf hat ${words} Woerter (mindestens ${MIN_BODY_WORDS}): er muss jede Aenderung des Commits erklaeren — was, warum und welcher Beleg sie traegt.`
}

// Vollstaendige Saetze im Rumpf: Jeder Prosa-Absatz beginnt mit einem
// Grossbuchstaben und endet mit Satzzeichen. Listen, Code und die
// Tagebuch-Dateiliste sind vom Satz-Formzwang ausgenommen, weil sie
// keine Saetze sind — sie duerfen Fragmente sein, Prosa nicht.
export function satzProblem(body) {
  const problems = []
  for (const paragraph of String(body || '').split(/\n\s*\n/)) {
    const text = paragraph.trim()
    if (!text) continue
    if (/^(#|[-*+>]|`{3,})/.test(text)) continue
    if (/^Geaenderte Dateien:/.test(text)) continue
    if (/^Schritt\s+\d+\s*\(/.test(text)) continue
    if (!/^[A-ZÄÖÜ0-9"“«]/.test(text)) {
      problems.push(`Satzanfang ohne Grossbuchstaben: "${text.slice(0, 40)}..."`)
    }
    if (!/[.!?]$/.test(text)) {
      problems.push(`Absatz ohne Satzschluss (vollstaendiger Satz noetig): "...${text.slice(-40)}"`)
    }
  }
  return problems
}

// Bildsprache: Der Rumpf braucht mindestens einen bildhaften Vergleich.
// Geprueft wird auf die Markwoerter, die einen Vergleich im Satz sichtbar
// machen ("bildlich", "wie ein ...", "als ob", "gleichsam") — ein Tagebuch
// ohne ein einziges Bild ist eine Aufzaehlung, keine Geschichte.
export function bildspracheProblem(body) {
  const text = String(body || '')
  if (/\b(bildlich|gleichsam|als ob)\b/i.test(text)) return ''
  if (/\bwie\s+(ein|eine|einer|einem|einen|der|das|dieser|diese)\b/i.test(text)) return ''
  return 'Die Bildsprache fehlt: der Rumpf braucht mindestens einen bildhaften Vergleich (z. B. "Bildlich gesprochen ..." oder "wie ein ...").'
}

// Merge-Erklaerung: Ein Merge-Kopf verlangt im Rumpf drei Saetze — was
// gesammelt wurde, welcher Gedanke dahinterstand und was das aendert.
// Ohne sie ist "Sammlung und Merge" nur ein Etikett auf dem Stapel.
export function sammlungProblem(header, body) {
  if (!/^merge\b/i.test(String(header || '').trim())) return []
  const text = String(body || '')
  const problems = []
  if (!/gesammelt wurde/i.test(text)) problems.push('Die Merge-Erklaerung fehlt: was gesammelt wurde, muss im Rumpf stehen ("Gesammelt wurde ...").')
  if (!/gedanke/i.test(text)) problems.push('Die Merge-Erklaerung fehlt: welcher Gedanke dahinterstand, muss im Rumpf stehen ("Der Gedanke dahinter war ...").')
  if (!/aendert|ändert/i.test(text)) problems.push('Die Merge-Erklaerung fehlt: was das aendert, muss im Rumpf stehen ("Das aendert ...").')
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
  if (firstContent === -1) {
    problems.push(bodyWordProblem(''))
    return problems
  }
  if (firstContent === 0) {
    problems.push('Nach der Kopfzeile fehlt die Leerzeile.')
  } else if (rest.slice(0, firstContent).length > 1) {
    problems.push('Zwischen Kopf und Rumpf steht mehr als eine Leerzeile.')
  }
  const body = rest.slice(firstContent).join('\n')
  problems.push(...bodyProblem(body))
  const words = bodyWordProblem(body)
  if (words) problems.push(words)
  if (!words) {
    problems.push(...satzProblem(body))
    const bild = bildspracheProblem(body)
    if (bild) problems.push(bild)
    problems.push(...sammlungProblem(lines[0].trim(), body))
  }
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
  const view = spawnSync('gh', ['pr', 'view', String(number), '--json', 'title,body,commits'], { encoding: 'utf8' })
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
  if (!body) problems.push('Der PR-Rumpf ist leer: er fasst alle Commits des PR zusammen.')
  // Pflichtgate: der PR-Body fasst alle Commits in einem Body zusammen.
  // Jeder Commit des PR muss im Body mit seiner Kopfzeile genannt sein —
  // sonst erklaert der Body einen Teil der Aenderungen nicht.
  const commits = Array.isArray(data.commits) ? data.commits : []
  for (const commit of commits) {
    const headline = String(commit?.messageHeadline || commit?.headline || '').trim()
    if (headline && !body.includes(headline)) {
      problems.push(`Der PR-Body nennt den Commit "${headline}" nicht: er muss alle Commits zusammenfassen.`)
    }
  }
  if (problems.length) fail(problems, `PR #${number}`)
  console.log(`MESSAGE GATE pass — PR #${number} (${commits.length} Commit(s) zusammengefasst)`)
}

// Merge-Tagebuch: der Merge-Body ist eine Prosa-Kurzgeschichte ueber die
// Entwicklung und ihre Schritte. Er enthaelt die PR- und Commit-Bodies der
// eingegliederten Commits woertlich, nennt jeden Schritt mit Hash und
// Kopfzeile, jede geaenderte Datei und die Begruendung je Schritt.
// Geprueft wird gegen die Commits, die der Themenzweig vor dem Merge trug
// (`<merge>^1..<merge>^2` bzw. der uebergebene Zweig). Ein Merge ohne
// Tagebuch ist kein Merge, sondern ein stiller Verlust der Erklaerungen.
export function diaryProblem(mergeMessage, sourceBodies) {
  const problems = []
  const text = String(mergeMessage || '')
  if (!/Dev-Tagebuch:/.test(text)) {
    problems.push('Das Merge-Tagebuch fehlt: der Body muss als Dev-Tagebuch beginnen.')
  }
  // Merge als Sammlung: Auch das Tagebuch muss sagen, was gesammelt
  // wurde, welcher Gedanke dahinterstand und was das aendert — der
  // Builder schreibt diese Saetze in seine Einleitung (git-flow.mjs).
  problems.push(...sammlungProblem(String(text.split('\n')[0] || ''), text))
  for (const entry of sourceBodies || []) {
    const label = entry?.hash ? `${String(entry.hash).slice(0, 8)}` : 'Commit'
    const headline = String(entry?.headline || '').trim()
    if (headline && !text.includes(headline)) {
      problems.push(`Das Merge-Tagebuch nennt den Schritt "${headline}" (${label}) nicht.`)
    }
    const body = String(entry?.body || '').trim()
    if (!body) continue
    if (!text.includes(body)) {
      problems.push(`Das Merge-Tagebuch enthaelt den Body von ${label} nicht woertlich.`)
    }
    // Begruendung je Schritt: der Body muss ein Warum tragen (weil/denn/
    // damit/darum/deshalb), sonst ist er eine Aufzaehlung ohne Grund.
    if (!/\b(weil|denn|damit|darum|deshalb|sonst|ohne|um zu)\b/i.test(body)) {
      problems.push(`Der Body von ${label} nennt keine Begruendung (weil/denn/damit/darum/deshalb).`)
    }
    // Bildsprache je Schritt: Ein Tagebuch-Schritt ohne Bild ist eine
    // Aufzaehlung; die Pflicht gilt je Body, nicht nur im Ganzen.
    const bild = bildspracheProblem(body)
    if (bild) problems.push(`Der Body von ${label}: ${bild}`)
    // Dateien je Schritt: jede geaenderte Datei muss im Tagebuch stehen.
    for (const file of entry?.files || []) {
      if (!text.includes(file)) {
        problems.push(`Das Merge-Tagebuch nennt die Datei "${file}" aus ${label} nicht.`)
      }
    }
  }
  return problems
}

function gitLogBodies(range) {
  const log = spawnSync('git', ['log', '--format=%H%x00%B%x1e', range], { encoding: 'utf8' })
  if (log.status !== 0) return []
  return String(log.stdout || '').split('\x1e').map((block) => block.trim()).filter(Boolean)
    .map((block) => {
      const [hash, ...rest] = block.split('\x00')
      const message = rest.join('\x00')
      const lines = message.split('\n')
      const filesLog = spawnSync('git', ['diff-tree', '--no-commit-id', '--name-only', '-r', hash], { encoding: 'utf8' })
      const files = filesLog.status === 0
        ? String(filesLog.stdout || '').split('\n').map((line) => line.trim()).filter(Boolean)
        : []
      return { hash, headline: (lines[0] || '').trim(), body: lines.slice(1).join('\n').trim(), files }
    })
}

function checkDiary(mergeRef, topicRef) {
  if (!mergeRef) {
    console.error('Aufruf: node factory/tools/message-gate.mjs --diary <merge-commit> <themenzweig>')
    process.exit(2)
  }
  const mergeLog = spawnSync('git', ['log', '-1', '--format=%B', mergeRef], { encoding: 'utf8' })
  if (mergeLog.status !== 0) {
    console.error(`MESSAGE GATE: ${mergeRef} nicht lesbar — ${String(mergeLog.stderr || '').trim()}`)
    process.exit(2)
  }
  const mergeMessage = String(mergeLog.stdout || '')
  const problems = messageProblem(mergeMessage)
  // Die eingegliederten Commits sind die, die nur ueber den zweiten Eltern-
  // teil erreichbar sind: `<merge>^1..<merge>^2`. Ein uebergebener Zweig
  // wird gegen dieselbe Basis gerechnet (merge-base), nicht als ganzer Baum.
  let range = `${mergeRef}^1..${mergeRef}^2`
  if (topicRef) {
    const base = spawnSync('git', ['merge-base', `${mergeRef}^1`, topicRef], { encoding: 'utf8' })
    if (base.status === 0 && String(base.stdout || '').trim()) {
      range = `${String(base.stdout).trim()}..${topicRef}`
    }
  }
  const sources = gitLogBodies(range)
  problems.push(...diaryProblem(mergeMessage, sources))
  if (problems.length) fail(problems, `Merge ${mergeRef}`)
  console.log(`MESSAGE GATE pass — Merge ${mergeRef} (Tagebuch: ${sources.length} Body(s) woertlich enthalten)`)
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

// CLI nur, wenn direkt ausgefuehrt — ein Import (Test) darf den Prozess
// nicht beenden. Der Hook ruft die Datei immer direkt auf.
const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href
if (isMain) {
  const file = option('--file') || option('--message-file')
  if (file) checkFile(file)
  else if (option('--message')) checkText(option('--message'), 'Kommandozeile')
  else if (process.argv.includes('--stdin')) {
    const text = fs.readFileSync(0, 'utf8')
    checkText(text, 'stdin')
  } else if (option('--pr')) checkPr(option('--pr'))
  else if (option('--range')) checkRange(option('--range'))
  else if (process.argv.includes('--diary')) {
    const at = process.argv.indexOf('--diary')
    checkDiary(String(process.argv[at + 1] || ''), String(process.argv[at + 2] || ''))
  } else {
    console.error('Aufruf: node factory/tools/message-gate.mjs --file <datei> | --message <text> | --stdin | --pr <nummer> | --range <base..head> | --diary <merge> <zweig>')
    process.exit(2)
  }
}
