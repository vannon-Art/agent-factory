// Regeln des Preflights: reine Heuristik auf Auftrag, Scope, Fragenkatalog und
// vorhandenen Freigaben. Kein Modell, keine DB, kein Zustand.
//
// Die Regeln sind absichtlich eng: eine falsche Freigabe ist teurer als eine
// Rueckfrage. Was hier nicht erkannt wird, bleibt im Lauf gesperrt.
import { normalizeIntentText } from '../chat/intent.mjs'

const WRITE_INTENT = /\b(fix\w*|reparier\w*|aender\w*|ander\w*|change|rename|update|anpass\w*|bearbeit\w*|optimier\w*|verbesser\w*|erweiter\w*|aktualisier\w*|setz\w*|ergaenz\w*|hinzufueg\w*|entfern\w*|loesch\w*|schreib\w*|bau\w*|baue|implementier\w*|installier\w*|umbenenn\w*|benenn\w*|verschieb\w*|korrigier\w*|beheb\w*|erstell\w*|editier\w*|refactor\w*|migrier\w*)\b/
const TEST_INTENT = /\b(test\w*|pruef\w*|verifizier\w*|abnahme|review|audit|lint|build)\b/
const RELEASE_INTENT = /\b(push|deploy|release|veroeffentlich\w*|merge)\b/
const ARTIFACT_INTENT = /\b(falsifizier\w*|widerleg\w*|gegenbeleg\w*|review)\b/

const FILE_HINT = /(?:[\w.-]+\/)+[\w.-]+\.[a-z0-9]{1,8}\b/g
const AREA_HINT = /\b((?:factory|docs|ui|test|tools|server|lib|web|src|scripts)\/[\w./-]*[\w])\b/g
// Eine Datei ohne Verzeichnis ist ein Schreibziel wie jede andere. `FILE_HINT`
// verlangt mindestens einen Schraegstrich, `dirOf` verwirft den letzten Teil —
// damit hatte "Schreibe eine Notiz in notiz.md" keine Schreibflaeche und der
// Lauf war lesend, obwohl der Auftrag schreibt. Die Endung entscheidet: eine
// Versionsnummer (3.5) und ein Satzende (z.B.) sind keine Datei.
const FILE_PLAIN = /\b[A-Za-z0-9][\w-]*\.(?:md|mjs|cjs|js|jsx|ts|tsx|json|jsonc|csv|txt|yml|yaml|toml|ini|conf|html|css|scss|py|sh|ps1|bat|sql|svg|png|log)\b/g
// Das Schreibziel steht hinter dem Verb, in derselben Klausel. Die Klausel
// endet am Komma, am Semikolon oder am Satzende: was danach kommt, beschreibt
// den Auftrag oft nur ("... die den Zweck von hallo.mjs beschreibt"). Ein
// Satzende ist ". " — ein Punkt ohne Leerzeichen gehoert zur Datei (notiz.md).
const WRITE_CLAUSE = /\b(?:schreib\w*|schreibe|erstelle\w*|erstell\w*|erzeug\w*|anlegen?|lege|create|write|add|touch)\b([^;\n]*)/gi

/** Dateien, die hinter einem Schreibverb in derselben Klausel stehen. */
export function inferWriteTargets(text) {
  const raw = String(text || '')
  const targets = []
  for (const match of raw.matchAll(WRITE_CLAUSE)) {
    const clause = String(match[1] || '').split(/[;\n]/)[0].split(/\.\s/)[0].split(',')[0]
    for (const file of clause.match(FILE_PLAIN) || []) targets.push(file)
    // Auch ein Pfad mit Verzeichnis ist ein Ziel; `inferAreas` nimmt davon nur
    // das Verzeichnis, hier zaehlt die Datei selbst.
    for (const file of clause.match(FILE_HINT) || []) targets.push(file.replace(/[.,;:]+$/, ''))
  }
  return unique(targets)
}

function dirOf(entry) {
  const text = String(entry || '').trim().replace(/\\/g, '/')
  if (!text || text.startsWith('/') || /^[a-z]:\//i.test(text) || text.includes('..')) return ''
  const parts = text.split('/').filter(Boolean)
  if (parts.length <= 1) return ''
  return parts.slice(0, -1).join('/')
}

function unique(values, limit = 8) {
  return [...new Set(values.map((value) => String(value || '').trim()).filter(Boolean))].slice(0, limit)
}

/** Pfadbereiche aus Dateinennungen und Bereichsnamen. */
export function inferAreas(text) {
  const raw = String(text || '')
  const files = raw.match(FILE_HINT) || []
  const dirs = files.map(dirOf).filter(Boolean)
  const areas = (raw.match(AREA_HINT) || []).map((entry) => entry.replace(/[.,;:]+$/, ''))
  return unique([...dirs, ...areas])
}

/** Antworten des Fragenkatalogs als Text, ohne Schema-Kenntnis. */
export function catalogAnswerText(catalog, key) {
  const question = (catalog?.questions || []).find((entry) => entry?.key === key)
  if (!question) return ''
  const ids = Array.isArray(question.answer) ? question.answer : []
  return ids
    .map((id) => question.options?.find((option) => option.id === id)?.label || '')
    .filter(Boolean)
    .join('; ')
}

/** Die erste Option, wenn der Nutzer nichts gewaehlt hat: kein stilles Ja. */
export function catalogPermission(catalog) {
  const text = catalogAnswerText(catalog, 'permission').toLowerCase()
  if (!text) return { write: false, release: false, read: true, explicit: false }
  return {
    read: /lesen|analys/.test(text) || /schreiben|release/.test(text),
    write: /schreiben/.test(text),
    release: /release|push/.test(text),
    explicit: true,
  }
}

/**
 * Bewertet den Auftrag. Ergebnis sind Absichten, keine Freigaben.
 *
 * @param {{goal?: string, scope?: string, approvals?: string[], catalog?: object|null, workspaceWritable?: boolean}} input
 */
export function scoreRights({
  goal = '', scope = '', approvals = [], catalog = null, workspaceWritable = false,
} = {}) {
  const text = normalizeIntentText(`${goal}\n${scope}`)
  const raw = `${goal}\n${scope}`
  const permission = catalogPermission(catalog)
  const approvalList = (Array.isArray(approvals) ? approvals : []).map((entry) => String(entry).trim().toLowerCase())
  const testApprovals = approvalList.filter((entry) => entry === 'test' || entry === 'test-exec')

  const writeIntent = WRITE_INTENT.test(text) && !/\b(nur|erst)\b.{0,24}\b(lesen|analys|pruef)/.test(text)
  const writeAnswer = permission.write
  const write = writeIntent && (writeAnswer || !permission.explicit)
  const areas = inferAreas(raw)
  // Ein Greenfield-Auftrag nennt keine Datei, weil es sie noch nicht gibt:
  // "baue ein Spiel" hat kein Ziel hinter einem Schreibverb. Vorher blieb
  // genau das "Schreibziel unklar" und damit gesperrt — die Fabrik konnte
  // bestehende Dateien aendern, aber kein neues Projekt anlegen. Die Grenze
  // ist der Workspace: hat der Eigentuemer ihn ausdruecklich beschreibbar
  // registriert, ist sein Wurzelbereich die Schreibflaeche des Laufs. Ein
  // read-only-Workspace bleibt gesperrt, und ohne Workspace bleibt es bei der
  // Rueckfrage. Der Zusatz ist eine Flaeche, keine Freigabe am Host.
  const workspaceArea = write && workspaceWritable && !inferWriteTargets(raw).length && !areas.length
    ? ['**']
    : []
  // Schreiberechte bekommen auch die konkret genannte Datei, nicht nur ihr
  // Verzeichnis. Eine Datei im Wurzelverzeichnis hat kein Verzeichnis; ohne
  // diesen Zusatz blieb sie "Schreibziel unklar" und damit gesperrt.
  const writeAreas = write ? unique([...inferWriteTargets(raw), ...areas, ...workspaceArea]) : []
  const writeSource = writeAnswer
    ? 'fragenkatalog'
    : workspaceArea.length ? 'workspace' : 'runtime'

  const test = TEST_INTENT.test(text)
  const acceptance = catalogAnswerText(catalog, 'acceptance').toLowerCase()
  const testGranted = testApprovals.length > 0 || /tests und build/.test(acceptance)
  const testSource = testApprovals.length ? 'freigabe' : /tests und build/.test(acceptance) ? 'fragenkatalog' : ''
  const testAreas = areas.filter((area) => /test|spec|suite/.test(area))

  return {
    write,
    writeAreas,
    writeSource,
    test,
    testGranted,
    testSource,
    testAreas,
    delegate: true,
    artifact: ARTIFACT_INTENT.test(text),
    releaseIntent: RELEASE_INTENT.test(text),
    releaseAllowed: permission.release,
    readonlyOrder: /lesen|analys/.test(catalogAnswerText(catalog, 'permission').toLowerCase()),
    areas,
  }
}
