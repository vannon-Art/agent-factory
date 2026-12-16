// Rechte-Preflight: bevor ein Lauf in die erste Stufe geht, steht fest, welche
// Werkzeuge in welchen Pfaden er benutzen darf. Deterministisch, ohne Modell.
//
// Der Fehler, den diese Datei beendet: der Agent erbt eine Rolle mit
// Werkzeugen, aber niemand sagt ihm, was davon fuer diesen Auftrag gilt. In
// Stufe 2 diskutiert er dann seine Rechte, statt zu arbeiten. Hier wird die
// Frage vor dem Lauf beantwortet und als Fakt in den Auftrag geschrieben.
//
// Was nicht in `allowed` steht, ist im Lauf nicht verfuegbar. Fehlende Rechte
// sind `pending` mit genau einer Frage — nicht eine offene Verhandlung.
import { scoreRights } from './preflight-rules.mjs'

export const PREFLIGHT_VERSION = 1

// Die Werkzeugklassen tragen die Namen, die im Prompt stehen muessen. Eine
// Klasse ohne konkrete Werkzeuge waere Prosa.
export const RIGHT_TOOL_NAMES = Object.freeze({
  read: ['read_file', 'list_dir', 'search_code', 'github_issues', 'github_issue', 'read_job_result', 'read_session_note'],
  write: ['write_file', 'replace_in_file', 'shell'],
  test: ['run_test'],
  delegate: ['dispatch_job', 'dispatch_jobs', 'release_job', 'repair_job', 'report_progress'],
  artifact: ['write_comparison_artifact'],
})

const MAX_PATHS = 8

function cleanPath(value) {
  const raw = String(value || '').trim().replace(/\\/g, '/')
  if (!raw) return ''
  if (/^[a-z]:\//i.test(raw) || raw.startsWith('/') || raw.startsWith('..') || raw.includes('../')) return ''
  return raw.replace(/\/+$/, '')
}

function unique(values, limit = MAX_PATHS) {
  return [...new Set(values.map(cleanPath).filter(Boolean))].slice(0, limit)
}

/**
 * Rechnet den Preflight fuer einen Auftrag. Reine Funktion.
 *
 * @param {{
 *   goal?: string, scope?: string, role?: string,
 *   approvals?: string[], catalog?: object|null,
 *   prior?: Array<{tool: string, paths?: string[]|string, status: string}>,
 *   now?: string,
 * }} input
 */
export function buildPreflight({
  goal = '', scope = '', role = 'orchestrator', approvals = [], catalog = null, prior = [], now = null,
  workspaceWritable = false,
} = {}) {
  const scored = scoreRights({ goal, scope, approvals, catalog, workspaceWritable })
  const priorRows = Array.isArray(prior) ? prior : []
  const priorGranted = priorRows.filter((row) => row?.status === 'granted' || row?.status === 'pending')
  const priorPaths = (tool) => {
    const hit = priorGranted.find((row) => row?.tool === tool)
    if (!hit) return []
    if (Array.isArray(hit.paths)) return hit.paths
    try {
      const parsed = JSON.parse(String(hit.paths || '[]'))
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  }

  const allowed = []
  const denied = []
  const pending = []
  const questions = []

  const readPaths = scored.areas.length ? scored.areas : ['**']
  allowed.push({ tool: 'read', tools: [...RIGHT_TOOL_NAMES.read], paths: readPaths, source: 'runtime' })
  if (role === 'orchestrator' || scored.delegate) {
    allowed.push({ tool: 'delegate', tools: [...RIGHT_TOOL_NAMES.delegate], paths: [], source: 'runtime' })
  }

  if (scored.write) {
    const paths = unique([...scored.writeAreas, ...priorPaths('write')])
    if (paths.length) {
      allowed.push({ tool: 'write', tools: [...RIGHT_TOOL_NAMES.write], paths, source: scored.writeSource })
    } else {
      pending.push({ tool: 'write', tools: [...RIGHT_TOOL_NAMES.write], paths: [], reason: 'Schreibziel unklar' })
      denied.push({ tool: 'write', tools: [...RIGHT_TOOL_NAMES.write], paths: [], reason: 'kein Pfadbereich beschlossen' })
      questions.push('Darf ich schreiben? Nenne einen Pfadbereich, zum Beispiel `factory/lib/**`.')
    }
  } else {
    denied.push({
      tool: 'write',
      tools: [...RIGHT_TOOL_NAMES.write],
      paths: [],
      reason: 'Auftrag ist lesend; keine Schreibabsicht erkannt',
    })
  }

  if (scored.test) {
    const paths = unique([...scored.testAreas])
    if (scored.testGranted) {
      allowed.push({ tool: 'test', tools: [...RIGHT_TOOL_NAMES.test], paths: paths.length ? paths : ['factory/test/**'], source: scored.testSource })
    } else {
      pending.push({ tool: 'test', tools: [...RIGHT_TOOL_NAMES.test], paths: paths.length ? paths : ['factory/test/**'], reason: 'Testfreigabe fehlt' })
      denied.push({ tool: 'test', tools: [...RIGHT_TOOL_NAMES.test], paths: [], reason: 'Testfreigabe (test-exec) fehlt' })
      questions.push('Darf ich Tests ausfuehren (`run_test`) und in welchem Bereich? Ohne Freigabe pruefe ich nur durch Lesen.')
    }
  } else {
    denied.push({ tool: 'test', tools: [...RIGHT_TOOL_NAMES.test], paths: [], reason: 'keine Testabsicht erkannt' })
  }

  if (scored.artifact) {
    allowed.push({ tool: 'artifact', tools: [...RIGHT_TOOL_NAMES.artifact], paths: ['factory/state/artifacts'], source: 'runtime' })
  }

  // Veroeffentlichen ist keine Werkzeugfrage, sondern ein eigener Weg. Sie
  // steht immer als gesperrt im Auftrag, damit sie im Lauf nicht verhandelt wird.
  denied.push({
    tool: 'factory_tool',
    tools: ['factory_tool'],
    paths: [],
    reason: 'Terminal nur je Befehl mit Freigabe; git push/gh pr ausschliesslich ueber den Release-Service',
  })

  return {
    version: PREFLIGHT_VERSION,
    decided: true,
    source: 'runtime',
    role: String(role || 'orchestrator'),
    at: now || new Date().toISOString(),
    allowed,
    denied,
    pending,
    questions: [...new Set(questions)],
    summary: {
      granted: allowed.map((entry) => entry.tool),
      pending: pending.map((entry) => entry.tool),
      denied: denied.map((entry) => entry.tool),
    },
  }
}

/** Toleranter Leser: DB-Spalte, JSON-String oder Objekt. */
export function parsePreflight(value) {
  if (!value) return null
  if (typeof value === 'object') return value
  try {
    const parsed = JSON.parse(String(value))
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

function toolLabel(entry) {
  return `${entry.tools.join(', ')}${entry.paths.length ? ` in ${entry.paths.join(', ')}` : ''}`
}

/**
 * Der Prompt-Block. Rechte als Zustand, nicht als Verhandlung — mit einer
 * ausdruecklichen Regel gegen Selbstdiskussion.
 */
export function preflightBlock(value) {
  const preflight = parsePreflight(value)
  if (!preflight || !Array.isArray(preflight.allowed)) return ''
  const lines = ['RECHTE FUER DIESEN LAUF (entschieden, keine Verhandlung):']
  for (const entry of preflight.allowed) {
    lines.push(`- erlaubt: ${toolLabel(entry)}${entry.source ? ` (Quelle: ${entry.source})` : ''}`)
  }
  for (const entry of preflight.denied) {
    if (preflight.allowed.some((allowed) => allowed.tool === entry.tool && allowed.paths.length)) continue
    lines.push(`- NICHT erlaubt: ${entry.tools.join(', ')}${entry.reason ? ` — ${entry.reason}` : ''}`)
  }
  for (const entry of preflight.pending) {
    lines.push(`- offen (gilt im Lauf als NICHT erlaubt): ${toolLabel(entry)}${entry.reason ? ` — ${entry.reason}` : ''}`)
  }
  lines.push(
    'REGEL ZU RECHTEN: Diese Liste ist ein Fakt des Auftrags. Diskutiere deine Rechte nicht,',
    'erzaehle nicht, was du taetest, wenn du duerftest, und wiederhole keine Rechtefrage.',
    'Fehlt dir wirklich etwas fuer den Auftrag: EINE Rueckfrage mit Werkzeug und Pfad, dann arbeite',
    'mit dem Erlaubten weiter oder brich mit einem Satz ab. Keine Absaetze ueber deine Lage.',
  )
  return lines.join('\n')
}
