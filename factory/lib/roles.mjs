// Laedt Rollen und injiziert die Skills, die die Rolle in Zeile 1 nennt.
// Ersetzt die alte Runtime-Injektion, ohne AGENTS.md oder Git zu brauchen.
import path from 'node:path'
import { readFile, readdir } from 'node:fs/promises'
import { ROOT, WAREHOUSE } from './store.mjs'

const ROLE_DIR = path.join(WAREHOUSE, 'roles')
const SKILL_DIR = path.join(ROOT, 'skill')

// CRLF und einzelne CR gehoeren nicht in einen Prompt. Eine Funktion, damit
// Rollendatei und Skilltext dieselbe Regel benutzen. Zeichen als Codes statt
// als Regex: ein Escape ueberlebt den Weg durch zwei Werkzeuge nicht sicher.
export function normalizeEol(text) {
  return String(text).split(String.fromCharCode(13)).join('')
}

export const MODE_SUFFIX = {
  strict:
    'VERSCHAERFT: Halte exakt das vorgegebene Ausgabeformat ein. Keine Prosa ausserhalb des Reports, keine Wiederholung des Auftrags, keine Ausschmueckung. Schliesse mit genau einem CONTRACT-Block ab.',
  loose:
    'LOCKER: Antworte knapp und direkt. Keine Zusammenfassung der Aufgabe, keine Floskeln, keine Wiederholungen.',
  normal: '',
}

export async function listRoles(extra = {}) {
  let fromDisk = []
  try {
    const files = await readdir(ROLE_DIR)
    fromDisk = files.filter((f) => f.endsWith('.txt')).map((f) => f.replace(/\.txt$/, ''))
  // Bestand: fehlt das Rollenverzeichnis, zaehlen die eingebauten Rollen; der Betrieb startet weiter.
  } catch {}
  return [...new Set([...fromDisk, ...Object.keys(extra)])].sort()
}

export function roleTemplate(role, prompt) {
  return [
    `Du bist die Rolle "${role}" in der Factory.`,
    prompt || 'Bearbeite den Auftrag knapp, belege jeden Befund mit Pfad:Zeile und erfinde nichts.',
    '',
    'Antworte auf Deutsch, ohne Floskeln. Fehlt dir Information, sage das, statt zu raten.',
  ].join('\n')
}

// Rollen nennen Skills relativ zum Projekt oder als Dateinamen. Kanonisch
// liegen sie unter skill/<datei>; alte .agents_factory-Pfade werden nicht
// mehr aufgeloest.
async function skillFile(ref) {
  const rel = ref.replace(/^\.\//, '')
  const base = path.basename(rel)
  const candidates = [
    path.join(SKILL_DIR, base),
    path.resolve(ROOT, rel),
  ]
  for (const full of candidates) {
    if (!full.startsWith(ROOT)) continue
    try {
      // Zeilenenden sind kein Prompt-Inhalt. `skill/*.md` liegt im
      // Arbeitsbaum eines Windows-Checkouts (core.autocrlf=true) als CRLF, und
      // jedes CRLF kostet ein Byte im Systemprompt: dieselbe Rolle war 92 bis
      // 163 Byte laenger als der Sollwert mit LF, das Gate damit rot, obwohl
      // sich kein Wort geaendert hatte. Die Rollendatei war nicht betroffen,
      // ihre Zerlegung prueft schon auf CRLF; der Skilltext war es.
      return { rel, text: normalizeEol((await readFile(full, 'utf8')).trim()) }
    // Bestand: eine unlesbare Rollendatei wird uebersprungen; die naechste Datei zaehlt.
    } catch {}
  }
  return null
}

async function skillBlock(refs) {
  const parts = []
  for (const ref of refs) {
    const found = await skillFile(ref)
    parts.push(found ? `<!-- ${found.rel} -->\n${found.text}` : `<!-- Skill fehlt: ${ref} -->`)
  }
  return parts.join('\n\n---\n\n')
}

export async function loadRole(role, mode = 'normal', extra = {}) {
  const file = path.join(ROLE_DIR, `${role}.txt`)
  let raw
  if (Object.prototype.hasOwnProperty.call(extra, role)) {
    raw = extra[role]
  } else {
    try {
      raw = await readFile(file, 'utf8')
    } catch {
      throw Object.assign(new Error(`Rolle unbekannt: ${role}`), { code: 'unknown_role' })
    }
  }

  const lines = raw.split(/\r?\n/)
  let skills = []
  if (lines[0]?.startsWith('SKILLS:')) {
    skills = lines[0]
      .slice('SKILLS:'.length)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    lines.shift()
  }

  const body = lines.join('\n')
  const injected = await skillBlock(skills)
  const suffix = MODE_SUFFIX[mode] || ''
  const finish = (value) => {
    const trimmed = value.trim()
    return suffix ? `${trimmed}\n\n${suffix}` : trimmed
  }
  // Zwei Wege zum selben Text: mit und ohne Skillblock. Der Weg ohne Skills
  // existiert nur fuer das Prompt-Budget (Tier P2); ohne Budget ist er
  // unerreichbar und das Ergebnis Zeichen fuer Zeichen das alte.
  const build = (withSkills) => {
    if (body.includes('{{"Skillinhalt"}}')) {
      const filled = withSkills
        ? body.replaceAll('{{"Skillinhalt"}}', injected)
        : body.replaceAll('{{"Skillinhalt"}}', '').replace(/\n{3,}/g, '\n\n')
      return finish(filled)
    }
    if (withSkills && injected) return finish(`${injected}\n\n${body}`)
    return finish(body)
  }

  return {
    role,
    skills,
    text: build(true),
    skillText: injected,
    // Platzhalter-Ersetzung und Skill-Selektion an einer Stelle: der
    // Orchestrator ruft render(), statt denselben Ersetzungsblock zu pflegen.
    render: ({ taskText = '', workspaceRoot = '.', workspace = '', includeSkills = true } = {}) => build(includeSkills)
      .replaceAll('{{frage}}', taskText)
      .replaceAll('{{auftrag}}', taskText)
      .replaceAll('{{aufgabe}}', taskText)
      .replaceAll('{{befehl}}', taskText)
      .replaceAll('{{muster}}', taskText)
      .replaceAll('{{gate}}', taskText)
      .replaceAll('{{verzeichnis}}', workspaceRoot)
      .replaceAll('{{hinweis}}', workspace ? `Workspace ${workspace} ist read-only; Pfade relativ zu ${workspaceRoot}.` : ''),
  }
}

export function contractReminder(role) {
  const scope = ['thinker', 'atomizer', 'orchestrator', 'department-manager', 'team-lead'].includes(role)
    ? ' Fuer diese Rolle sind zusaetzlich `scope` und `acceptance` Pflicht.'
    : ''
  return [
    '',
    `Pflicht am Ende: eine Zeile \`CONTRACT:\` und darunter genau ein JSON-Block mit`,
    `role="${role}", status (complete|complete_with_warnings|partial|blocked|invalid_input|invalid_output),`,
    'summary, evidence (Array), board: {state (working|idle|blocked|done), summary,',
    'openTasks (Array), knownIssues (Array), checked (Array von Rollen), handoff (String)}.',
    'partial nur mit missing_input {kind (secret|permission|decision|artifact), id, check (env:NAME|file:PATH|permission:ID|decision:ID)};',
    'Erkundung und editor: complete nur mit Schreibaufruf (Diff) oder measurement {value, unit, source "datei:zeile"}.',
    'Bei crosscheck und red-team zusaetzlich verdict und findings.',
    `${scope}`,
  ].join('\n')
}
