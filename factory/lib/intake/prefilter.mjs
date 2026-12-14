// Werkzeug-Vorfilter der Eingangsleiter.
//
// Der Nutzer spricht in seiner Sprache. Er muss kein Kommando und keinen
// Job-Namen kennen: die Runtime erkennt Tool-Syntax, uebersetzt sie in einen
// Auftrag und waehlt Lane und Rolle. Kein rohes Kommando geht ungefiltert an
// ein Chat-Modell; der Chat hat keine Werkzeuge und wuerde raten.
//
// Reine Funktion: kein DOM, kein Netz, kein Zustand. Jede Kante hat einen Test
// in `factory/test/intake.mjs`.
import { isGitConditionalVerb, isGitReadVerb } from './git-verbs.mjs'

// Ein Kommando steht am Anfang, hoechstens nach einer Hoeflichkeitsfloskel.
// "Erklaere mir git pull" und "Wie funktioniert git status?" sind Fragen, kein
// Auftrag an die Werkzeuge. Deshalb ist der Anker Pflicht, nicht Dekoration.
const LEAD = String.raw`^\s*(?:(?:bitte|fuehre|führe|mach|starte|run|execute)\s+)?`
const GIT_PATTERN = new RegExp(LEAD + String.raw`git\s+([a-z][a-z-]*)(?:\s+([^\n;|&]+))?`, 'i')
const NPM_PATTERN = new RegExp(LEAD + String.raw`(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?([\w:.-]+)(?:\s+([^\n;|&]+))?`, 'i')
const NODE_PATTERN = new RegExp(LEAD + String.raw`node\s+([^\s;|&]+)`, 'i')

// "pull main", "push", "commit & push": der Nutzer tippt das Verb ohne
// "git". Das ist derselbe Eingriff, kein Chat. "pull request" bleibt aussen
// vor, weil das ein Review ist und kein Git-Pull.
const BARE_GIT_PATTERN = /^(pull|push|fetch|commit|checkout|switch|merge|rebase|reset)\b\s*(.*)$/i

// Lesende Kommandos nur mit Kommando-Form: Flag, Pfad oder Dateiendung.
// "Cat ist ein Tier." und "More details bitte." sind Prosa, kein `cat`/`more`.
const READ_PATTERN = /^(ls|dir|find|grep|rg|cat|sed|head|tail|less|more)\b\s*((?:-{1,2}[\w-]+|["'./~][^\s]*|[^\s/]+\/[\w./-]+|\S+\.(?:mjs|js|json|md|ts|tsx|css|html|yml|yaml|sh|txt|log|db))[^\n]*)?$/i
const FETCH_PATTERN = new RegExp(LEAD + String.raw`(?:curl|wget)\s+(\S+)`, 'i')

function clean(value) {
  return String(value || '').replace(/\s+/g, ' ').trim()
}

function result(input, text, intent, command, lane, role, reason) {
  return { input, text: clean(text), intent, command, lane, role, reason }
}

// Ein fuehrendes Prompt-Zeichen oder ein Code-Fence ist Tippgewohnheit, kein
// Auftrag. Beides wird entfernt, bevor die Leiter den Text liest.
function stripDecoration(raw) {
  return String(raw || '')
    .replace(/^\s*[$>]\s*/, '')
    .replace(/^```[\w-]*\s*\n?/, '')
    .replace(/\n?```\s*$/, '')
    .trim()
}

// Ein nacktes Verb ist nur dann Git, wenn ein git-foermiges Ziel folgt:
// origin, main, ein Branch mit Slash, ein Flag oder nichts. "push the button"
// und "switch to dark mode" sind Prosa.
function hasGitTarget(rest) {
  return clean(rest).split(/\s+/).filter(Boolean).some((token) => !token.startsWith('-'))
}

function gitTargetOk(rest) {
  const target = clean(rest)
  if (!target) return true
  if (/^request\b/i.test(target)) return false
  if (/^(?:&|and)\b/i.test(target)) return true
  return /^(?:-{1,2}[\w-]+|origin(?:\/\S+)?|upstream|HEAD|main|master|develop|[\w.-]+\/[\w./-]+|[\w.-]+\.\w+)(?:\s|$)/i.test(target)
    || /^[\w.-]+$/.test(target)
}

function gitResult(raw, sub, rest, text) {
  const command = clean(`git ${sub}${rest ? ' ' + rest : ''}`)
  return result(raw, text || `Fuehre ${command} aus, pruefe das Ergebnis und melde Nebenwirkungen.`, 'git', command, text ? 'quick' : 'mission', text ? 'code-searcher' : 'orchestrator', `Git-${text ? 'Lesen' : 'Eingriff'} (${sub})`)
}

export function prefilter(task) {
  const raw = String(task || '').trim()
  const text = stripDecoration(raw)
  if (!text) return result(raw, '', null, null, '', '', '')

  const git = text.match(GIT_PATTERN)
  if (git) {
    const sub = git[1].toLowerCase()
    const rest = clean(git[2] || '')
    if (isGitReadVerb(sub)) {
      return gitResult(raw, sub, rest, `Lies den Git-Zustand: ${clean(`git ${sub}${rest ? ' ' + rest : ''}`)}. Berichte Stand, Differenzen und Risiken; aendere nichts.`)
    }
    // `branch`, `tag`, `remote` sind nur ohne Ziel lesend. `branch -D main`
    // und `remote add evil` sind Eingriffe und gehen als Mission raus.
    if (isGitConditionalVerb(sub) && !hasGitTarget(rest)) {
      return gitResult(raw, sub, rest, `Lies den Git-Zustand: ${clean(`git ${sub}${rest ? ' ' + rest : ''}`)}. Berichte Stand, Differenzen und Risiken; aendere nichts.`)
    }
    return gitResult(raw, sub, rest)
  }

  const bareGit = text.match(BARE_GIT_PATTERN)
  if (bareGit && gitTargetOk(bareGit[2])) {
    return gitResult(raw, bareGit[1].toLowerCase(), clean(bareGit[2] || ''))
  }

  const npm = text.match(NPM_PATTERN)
  if (npm) {
    const script = npm[1].toLowerCase()
    const command = clean(`npm ${script === 'test' ? 'test' : 'run ' + script}`)
    if (script.includes('test') || script.includes('check') || script.includes('verify')) {
      return result(raw, `Fuehre ${command} aus und berichte Exit-Code, Fehler und Abweichungen.`, 'test', command, 'quick', 'test-agent', `Testbefehl (${script})`)
    }
    if (script.includes('build') || script.includes('lint') || script.includes('compile')) {
      return result(raw, `Fuehre ${command} aus und pruefe den Build auf Fehler.`, 'build', command, 'quick', 'test-agent', `Buildbefehl (${script})`)
    }
    return result(raw, `Fuehre ${command} aus und pruefe das Ergebnis.`, 'run', command, 'mission', 'orchestrator', `Befehl (${script})`)
  }

  const node = text.match(NODE_PATTERN)
  if (node) {
    const command = `node ${node[1]}`
    return result(raw, `Starte ${command} und pruefe Ausgabe, Exit-Code und Nebenwirkungen.`, 'run', command, 'mission', 'orchestrator', 'Node-Befehl')
  }

  const read = text.match(READ_PATTERN)
  if (read) {
    const target = clean(read[2] || '').replace(/^["']|["']$/g, '')
    const command = clean(text.split('\n')[0])
    return result(raw, `Lies mit \`${command}\` und berichte den Inhalt. Aendere nichts.`, 'read', command, 'quick', 'code-searcher', 'Lesebefehl')
  }

  const fetch = text.match(FETCH_PATTERN)
  if (fetch) {
    const command = clean(text.split('\n')[0])
    return result(raw, `Rufe ${fetch[1]} ab und berichte Antwort, Status und Auffaelligkeiten.`, 'fetch', command, 'quick', 'code-searcher', 'Abruf')
  }

  return result(raw, text, null, null, '', '', '')
}
