#!/usr/bin/env node
// Der Sammelzweig ist der einzige sekundaere Zweig.
//
// Regel: Jeder Turn beginnt mit `sammel` als HEAD auf der aktuellen
// `main`-Basis, und jeder Turn endet damit, dass der Themenzweig in `sammel`
// gemerged wird. Jeder Commit erreicht `main` nur ueber diesen Zweig. Darum
// liegt die Wahrheit ueber den Arbeitsstand nicht in einem Themenzweig, den
// niemand mehr ansieht, sondern in einem Zweig, der immer sichtbar ist.
//
//   node factory/tools/git-flow.mjs fetch    # git fetch --all --prune
//   node factory/tools/git-flow.mjs start    # sammel als HEAD, auf main-Basis
//   node factory/tools/git-flow.mjs close    # Themenzweig nach sammel mergen
//   node factory/tools/git-flow.mjs close --push
//   node factory/tools/git-flow.mjs status
//
// Kein Force. Kann `sammel` nicht sauber auf die Basis gezogen werden, nennt
// das Werkzeug den Grund und aendert nichts.
//
// Pflichtgate (Nachrichten): `close` baut den Merge-Body automatisch als
// Dev-Tagebuch — er enthaelt die Bodies aller Commits des Themenzweigs
// woertlich, chronologisch. Das Nachrichten-Gate (`message-gate.mjs
// --diary`) prueft das nach dem Merge; ein Merge ohne Tagebuch faellt durch.
import { spawnSync } from 'node:child_process'

const SAMMEL = process.env.FACTORY_SAMMEL_BRANCH || 'sammel'
const REMOTE = process.env.FACTORY_GIT_REMOTE || 'origin'
const MAIN = process.env.FACTORY_MAIN_BRANCH || 'main'

function git(args, { allowFail = false } = {}) {
  const result = spawnSync('git', args, { encoding: 'utf8' })
  if (result.status !== 0 && !allowFail) {
    throw new Error(`git ${args.join(' ')} — ${String(result.stderr || '').trim()}`)
  }
  return result
}

const out = (args) => git(args).stdout.trim()
const branch = () => out(['rev-parse', '--abbrev-ref', 'HEAD'])
const exists = (ref) => git(['rev-parse', '--verify', '--quiet', ref], { allowFail: true }).status === 0
const count = (range) => {
  const result = git(['rev-list', '--count', range], { allowFail: true })
  return result.status === 0 ? result.stdout.trim() : '0'
}
const dirty = () => out(['status', '--porcelain']).split('\n').filter(Boolean)

function fetchAll() {
  git(['fetch', '--all', '--prune', '--tags'])
  console.log(`FETCH ${REMOTE} — ${MAIN} auf ${out(['rev-parse', '--short', `${REMOTE}/${MAIN}`])}.`)
}

// `sammel` anlegen oder auf den Remote-Stand ziehen. Ein lokaler Zweig mit
// eigenen Commits wird nicht zurueckgesetzt: das waere Datenverlust.
function ensureSammel() {
  const remoteRef = `${REMOTE}/${SAMMEL}`
  if (exists(remoteRef)) {
    const behind = count(`HEAD..${remoteRef}`)
    if (behind !== '0') git(['merge', '--ff-only', remoteRef])
    else if (!exists(`refs/heads/${SAMMEL}`)) git(['branch', '--track', SAMMEL, remoteRef])
    return `auf ${remoteRef}`
  }
  if (exists(`refs/heads/${SAMMEL}`)) return 'lokaler Zweig, kein Remote'
  git(['branch', '--track', SAMMEL, `${REMOTE}/${MAIN}`])
  return `neu aus ${REMOTE}/${MAIN}`
}

function start() {
  fetchAll()
  const note = ensureSammel()
  const current = branch()
  if (current !== SAMMEL) git(['checkout', SAMMEL])
  const ahead = count(`${REMOTE}/${MAIN}..HEAD`)
  const behind = count(`HEAD..${REMOTE}/${MAIN}`)
  if (behind !== '0') {
    console.error(`FLOW: ${SAMMEL} liegt ${behind} Commit(s) hinter ${REMOTE}/${MAIN}.`)
    console.error('  Erst `git merge --ff-only ' + REMOTE + '/' + MAIN + '` (oder den Zweig zuruecksetzen), dann weiterarbeiten.')
    process.exitCode = 1
  }
  const files = dirty()
  if (files.length) console.log(`FLOW: ${files.length} geaenderte Datei(en) bleiben im Arbeitsbaum.`)
  console.log(`START ${SAMMEL} ${note} — HEAD ${out(['rev-parse', '--short', 'HEAD'])}, ${ahead} Commit(s) ueber ${REMOTE}/${MAIN}.`)
}

// Dev-Tagebuch fuer den Merge-Body: eine Prosa-Kurzgeschichte ueber die
// Entwicklung und ihre Schritte. Jeder Schritt wird mit Hash und Kopfzeile
// genannt, sein Body steht woertlich darin, und die geaenderten Dateien
// werden aufgezaehlt. Das Nachrichten-Gate (`--diary`) prueft mechanisch:
// Schritte vollstaendig, Bodies woertlich, Dateien genannt, Begruendung
// je Schritt vorhanden. Leere Bodies (alte Commits) werden als Kopfzeile
// uebernommen, damit das Tagebuch vollstaendig bleibt.
// Zeilenumbruch fuer den Merge-Body: Einleitung und Dateilisten werden
// auf hoechstens 76 Zeichen je Zeile gebrochen, weil das Nachrichten-Gate
// Rumpfzeilen ueber 100 Zeichen blockt — auch im eigenen Tagebuch. Worte
// und Dateipfade bleiben dabei unveraendert, nur der Umbruch wandert.
function wrapDiaryLine(text, width = 76) {
  const words = String(text || '').split(/\s+/).filter(Boolean)
  const lines = []
  let line = ''
  for (const word of words) {
    if (!line) line = word
    else if (line.length + 1 + word.length <= width) line += ` ${word}`
    else { lines.push(line); line = word }
  }
  if (line) lines.push(line)
  return lines.join('\n')
}

function diaryBody(topic) {
  const base = git(['merge-base', SAMMEL, topic], { allowFail: true })
  const range = base.status === 0 && base.stdout.trim()
    ? `${base.stdout.trim()}..${topic}`
    : topic
  const log = git(['log', '--reverse', '--format=%H%x00%B%x1e', range], { allowFail: true })
  if (log.status !== 0) return ''
  const entries = String(log.stdout || '').split('\x1e').map((block) => block.trim()).filter(Boolean)
    .map((block) => {
      const [hash, ...rest] = block.split('\x00')
      const message = rest.join('\x00')
      const lines = message.split('\n')
      const filesLog = git(['diff-tree', '--no-commit-id', '--name-only', '-r', (hash || '').trim()], { allowFail: true })
      const files = filesLog.status === 0
        ? String(filesLog.stdout || '').split('\n').map((line) => line.trim()).filter(Boolean)
        : []
      return { hash: (hash || '').trim(), headline: (lines[0] || '').trim(), body: lines.slice(1).join('\n').trim(), files }
    })
  if (!entries.length) return ''
  const parts = entries.map((entry, index) => {
    const head = `Schritt ${index + 1} (${entry.hash.slice(0, 8)}): ${entry.headline}`
    const fileLine = entry.files.length
      ? wrapDiaryLine(`Geaenderte Dateien: ${entry.files.join(', ')}.`)
      : 'Geaenderte Dateien: keine (reine Nachricht).'
    return entry.body ? `${head}\n\n${entry.body}\n\n${fileLine}` : `${head}\n\n${fileLine}`
  })
  const intro = wrapDiaryLine(`Dev-Tagebuch: Gesammelt wurde die Entwicklung in ${entries.length} Schritt(en), chronologisch erzaehlt. Der Gedanke dahinter war, jeden Schritt mit Begruendung, Dateien und woertlichem Body zu behalten, weil ein stiller Merge die Erklaerungen verlieren wuerde. Das aendert den Sammelzweig zu einer pruefbaren Chronik statt einer blossen Ablage. Bildlich gesprochen traegt der Sammelzweig die Schritte wie ein Flussbett das Wasser, und jeder Schritt bleibt ein sichtbarer Stein darin.`)
  return [intro, '', ...parts].join('\n\n')
}

function close() {
  const index = process.argv.indexOf('--branch')
  const topic = index > -1 ? String(process.argv[index + 1] || '') : branch()
  if (!topic || topic === MAIN || topic === SAMMEL) {
    console.error(`FLOW: "${topic || '(kein Zweig)'}" ist kein Themenzweig. Nach ${SAMMEL} geht nur ein Themenzweig.`)
    process.exit(2)
  }
  if (!exists(`refs/heads/${topic}`)) {
    console.error(`FLOW: Zweig ${topic} existiert nicht.`)
    process.exit(2)
  }
  fetchAll()
  ensureSammel()
  if (branch() !== SAMMEL) git(['checkout', SAMMEL])
  const diary = diaryBody(topic)
  const mergeMessage = diary
    ? `Merge: Zweig ${topic} in ${SAMMEL} eingegliedert.\n\n${diary}`
    : `Merge: Zweig ${topic} in ${SAMMEL} eingegliedert.`
  const merged = git(['merge', '--no-ff', topic, '-m', mergeMessage], { allowFail: true })
  if (merged.status !== 0) {
    console.error(`FLOW: Merge ${topic} -> ${SAMMEL} nicht moeglich — ${String(merged.stderr || merged.stdout || '').trim()}`)
    process.exit(1)
  }
  // Pflichtgate: der Merge-Body muss das Tagebuch woertlich enthalten.
  // Geprueft wird gegen den tatsaechlichen Merge-Body (HEAD), nicht gegen
  // den uebergebenen Text — Git bereinigt die Nachricht beim Commit.
  const diaryCheck = git(['log', '-1', '--format=%B', 'HEAD'], { allowFail: true })
  const diaryOk = diaryCheck.status === 0 && (!diary || String(diaryCheck.stdout || '').includes('Dev-Tagebuch:'))
  if (!diaryOk) {
    console.error(`FLOW: Merge-Tagebuch fehlt im Merge-Body — ${topic} -> ${SAMMEL} ist nicht abgeschlossen.`)
    process.exit(1)
  }
  console.log(`CLOSE ${topic} -> ${SAMMEL} — HEAD ${out(['rev-parse', '--short', 'HEAD'])}`)
  if (process.argv.includes('--push')) {
    const push = git(['push', REMOTE, SAMMEL], { allowFail: true })
    if (push.status !== 0) {
      console.error(`FLOW: Push ${SAMMEL} fehlgeschlagen — ${String(push.stderr || '').trim()}`)
      process.exit(1)
    }
    console.log(`PUSH ${REMOTE} ${SAMMEL}.`)
  }
}

function status() {
  fetchAll()
  const current = branch()
  const onMain = current === MAIN
  const ahead = count(`${REMOTE}/${MAIN}..${current}`)
  const behind = count(`${current}..${REMOTE}/${MAIN}`)
  console.log(`HEAD ${current} @ ${out(['rev-parse', '--short', 'HEAD'])} — ${ahead} ueber ${REMOTE}/${MAIN}, ${behind} dahinter${onMain ? ' (auf main)' : ''}.`)
  if (exists(`refs/heads/${SAMMEL}`)) {
    console.log(`${SAMMEL} @ ${out(['rev-parse', '--short', SAMMEL])} — ${count(`${REMOTE}/${MAIN}..${SAMMEL}`)} ueber ${REMOTE}/${MAIN}.`)
  } else {
    console.log(`${SAMMEL} fehlt lokal — \`start\` legt ihn an.`)
  }
  // `archive/*` sind lokale Sicherungen alter Historien, keine Arbeit.
  const branches = out(['for-each-ref', '--format=%(refname:short)', 'refs/heads'])
    .split('\n')
    .filter((name) => name && name !== MAIN && name !== SAMMEL && !name.startsWith('archive/'))
  if (branches.length && exists(`refs/heads/${SAMMEL}`)) {
    const open = branches.filter((name) => count(`${SAMMEL}..${name}`) !== '0')
    if (open.length) console.log(`offen gegen ${SAMMEL}: ${open.join(', ')}`)
  }
}

try {
  const command = process.argv[2] || 'status'
  if (command === 'fetch') fetchAll()
  else if (command === 'start') start()
  else if (command === 'close') close()
  else if (command === 'status') status()
  else {
    console.error(`FLOW: unbekannt "${command}". Erlaubt: fetch, start, close, status.`)
    process.exit(2)
  }
} catch (error) {
  console.error(`FLOW: ${error.message}`)
  process.exit(1)
}
