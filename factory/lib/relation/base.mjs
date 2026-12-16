// base.mjs — aus relation.mjs gezogen (Basis 4776aa5).
// Bloecke sind zeilengleich verschoben; nur Importe und Exportliste sind neu.

import { createHash } from 'node:crypto'
import { get } from '../db.mjs'
import { isUnsafeSkillPromptText } from '../skills/sanitize.mjs'
import { REVIEW_ROLE_SET } from '../role-truth.mjs'

// Keine eigene Liste: die Pruefrollen stehen in `lib/role-truth.mjs`. Hier
// bleibt nur die Form, die die Buchfuehrung braucht (ein Set).
export const REVIEW_ROLES = REVIEW_ROLE_SET

export const MAKER_ROLES = Object.freeze(new Set([
  'editor', 'basher', 'harden', 'publish', 'post-commit', 'atomizer', 'orchestrator',
]))

export const ERROR_CLASSES = Object.freeze({
  import: {
    label: 'Import/Export',
    keywords: [
      'import', 'export', 'require', 'reexport', 're-export', 'named export',
      'default export', 'module not found', 'cannot find module', 'importfehler',
      'exportfehler', 'export variable', 'export-variable', 'exportmap', 'export map',
    ],
  },
  contract: {
    label: 'Contract/Abnahme',
    keywords: ['contract', 'vertrag', 'abnahme', 'evidence', 'verdict', 'findings', 'schema', 'acceptance'],
  },
  types: {
    label: 'Typen/Signatur',
    keywords: ['type', 'typ', 'signature', 'signatur', 'interface', 'generic', 'tsc', 'typescript', 'typing'],
  },
  runtime: {
    label: 'Laufzeit/Null',
    keywords: ['null', 'undefined', 'runtime', 'crash', 'exception', 'throw', 'absturz', 'nullpointer', 'nan'],
  },
  async: {
    label: 'Nebenlaeufigkeit',
    keywords: ['async', 'await', 'race', 'promise', 'deadlock', 'parallel', 'concurrency', 'nebenlaeufig', 'lock'],
  },
  security: {
    label: 'Sicherheit',
    keywords: ['security', 'sicherheit', 'secret', 'token', 'injection', 'xss', 'auth', 'berechtigung', 'credential'],
  },
  test: {
    label: 'Test/Beleg',
    keywords: ['test', 'fixture', 'assert', 'coverage', 'flaky', 'mock', 'stub', 'exit code'],
  },
  docs: {
    label: 'Doku/Anker',
    keywords: ['docs', 'doku', 'readme', 'changelog', 'anchor', 'anker', 'link', 'markdown'],
  },
  style: {
    label: 'Stil/Konsistenz',
    keywords: ['style', 'lint', 'format', 'naming', 'umbenannt', 'dead code', 'unused'],
  },
  other: { label: 'Sonstiges', keywords: [] },
})

const MAX_LESSONS = 6
const MAX_TEXT = 320
const DEFAULT_THRESHOLD = 0.15

const clamp = (value, min, max) => Math.max(min, Math.min(max, Number(value) || 0))

function parseJson(value, fallback) {
  try {
    const parsed = JSON.parse(value || '')
    return parsed && typeof parsed === 'object' ? parsed : fallback
  } catch {
    return fallback
  }
}

function digest(value) {
  return createHash('sha1').update(String(value)).digest('hex').slice(0, 24)
}

function hashRatio(value) {
  const digestValue = createHash('sha1').update(String(value)).digest()
  return digestValue.readUInt32BE(0) / 0xffffffff
}

function clean(value, maxLen = MAX_TEXT) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, maxLen)
}

export function classifyFindingError(finding = {}) {
  const text = [
    finding.type, finding.category, finding.code, finding.rule, finding.title,
    finding.message, finding.detail, finding.problem, finding.required_correction,
    finding.description, finding.issue, finding.file, finding.path, finding.summary,
  ].filter(Boolean).join(' ').toLowerCase()
  for (const [key, meta] of Object.entries(ERROR_CLASSES)) {
    if (key === 'other') continue
    if (meta.keywords.some((keyword) => text.includes(keyword))) return key
  }
  return 'other'
}

export function severityOf(finding = {}) {
  const raw = finding.severity ?? finding.priority ?? finding.level
  if (Number.isFinite(Number(raw)) && Number(raw) > 0) return clamp(Number(raw), 1, 5)
  const text = String(raw ?? finding.type ?? '').toLowerCase()
  // Der kanonische Contract nutzt deutsche Stufen, keine Zahlen. Ohne dieses
  // Mapping war jeder Crosscheck-Befund "mittel" und nie bestaetigt.
  if (/blockiert|blocking|blocker/.test(text)) return 4
  if (/wichtig|important|major/.test(text)) return 3
  if (/critical|kritisch/.test(text)) return 5
  if (/high|hoch/.test(text)) return 4
  if (/low|niedrig|minor/.test(text)) return 2
  if (/info|hinweis|note/.test(text)) return 1
  return 3
}

const FINDING_LOCATION_RE = /((?:[\w.@-]+\/)*[\w.@-]+\.[A-Za-z][A-Za-z0-9]{0,9})(?::(\d{1,7}))?/

/**
 * Kanonische Findings tragen den Ort im `problem`-Text, nicht in `file`/
 * `line`. Ohne diese Extraktion war ein belegter Crosscheck-Befund fuer die
 * Statistik unbelegt.
 */
function findingLocationParts(finding = {}) {
  const directFile = clean(finding.file || finding.path || finding.ort || '', 200)
  const directLine = finding.line ?? finding.lines ?? finding.zeile
  if (directFile) {
    if (directLine) return { file: directFile, line: directLine }
    const directMatch = FINDING_LOCATION_RE.exec(directFile)
    return directMatch
      ? { file: directMatch[1], line: directMatch[2] || null }
      : { file: directFile, line: null }
  }
  const text = [finding.problem, finding.required_correction, finding.message, finding.detail]
    .filter(Boolean).join(' ')
  const match = FINDING_LOCATION_RE.exec(text)
  return match ? { file: match[1], line: match[2] || null } : { file: '', line: null }
}

function findingLocation(finding = {}) {
  return clean(findingLocationParts(finding).file, 200)
}

function hasEvidenceLocation(finding = {}) {
  const { file, line } = findingLocationParts(finding)
  return Boolean(file && line)
}

function isRejectedFinding(finding = {}) {
  const status = String(finding.status || finding.state || '').toLowerCase()
  if (finding.confirmed === false) return true
  return ['rejected', 'dismissed', 'false-positive', 'false_positive', 'invalid', 'verworfen'].includes(status)
}

export function actorRole(actorId) {
  const guild = get('SELECT role FROM guild_identities WHERE id = ?', String(actorId || ''))
  if (guild) return guild.role
  return get('SELECT role FROM agents WHERE id = ?', String(actorId || ''))?.role || ''
}

export function actorName(actorId) {
  const wanted = String(actorId || '').trim()
  if (!wanted) return ''
  const guild = get('SELECT name FROM guild_identities WHERE id = ?', wanted)
  if (guild?.name) return guild.name
  const agent = get('SELECT role FROM agents WHERE id = ?', wanted)
  return agent?.role ? `Agent ${agent.role}` : wanted.slice(0, 24)
}

function resolveActorId(value) {
  const wanted = clean(value, 80)
  if (!wanted) return null
  const guild = get('SELECT id FROM guild_identities WHERE id = ?', wanted) ||
    get('SELECT id FROM guild_identities WHERE name = ? COLLATE NOCASE', wanted)
  if (guild?.id) return guild.id
  // Eine Rolle ist keine Identitaet. Der fruehere Fallback auf den aeltesten
  // aktiven Agenten der Rolle hat fremde Fehler an Unbeteiligte gehaengt.
  return get('SELECT id FROM agents WHERE id = ?', wanted)?.id || null
}

/**
 * Wer hat den geprueften Stand erzeugt? Nur die direkte Nennung im Befund
 * oder ein konkreter Elternjob zaehlen. Der fruehere Fallback auf den letzten
 * Maker derselben Session war Raten und haette fremde Fehler einem Unbeteiligten
 * angehaengt; unbelegte Befunde bleiben bewusst ohne Ziel.
 */
export function resolveMakerActor(job = {}, finding = {}) {
  const direct = resolveActorId(
    finding.agent || finding.agentId || finding.maker || finding.makerId ||
    finding.author || finding.who || '',
  )
  if (direct) return direct
  // Ein Befund darf den geprueften Job nennen. Das ist die einzige
  // verlaessliche Bruecke, wenn der Reviewer nicht den Maker kennt.
  const reviewedJobId = finding.jobId || finding.reviewedJobId || finding.job_id || ''
  if (reviewedJobId) {
    const reviewed = get(
      'SELECT guild_identity_id, agent_id FROM jobs WHERE id = ?',
      String(reviewedJobId),
    )
    if (reviewed) return reviewed.guild_identity_id || reviewed.agent_id || null
  }
  const parentId = job.parent_id || job.parentId || ''
  if (parentId) {
    const parent = get('SELECT guild_identity_id, agent_id, role FROM jobs WHERE id = ?', String(parentId))
    // Der Crosscheck haengt am Teamlead, nicht am Editor. Nur ein Elternjob,
    // der selbst Maker ist, darf als Maker gelten.
    if (parent && MAKER_ROLES.has(parent.role)) {
      return parent.guild_identity_id || parent.agent_id || null
    }
  }
  return null
}

/**
 * Ein einzelnes Grossbuchstaben-Token ist ein Statussymbol, keine Erinnerung.
 * „LOOP-RESTART-OK“ im naechsten Prompt waere ein alter Auftrag, der den neuen
 * ueberschreibt; echte Saetze bleiben erhalten.
 */
function memoryWorthy(text) {
  const value = clean(text, 240)
  if (!value) return ''
  if (/^[A-Z0-9][A-Z0-9 _-]{0,63}$/.test(value)) return ''
  if (/^(?:complete|completed|failed|blocked|cancelled|canceled|partial|done|running|queued)$/i.test(value)) return ''
  // Modell- und Repo-Texte duerfen nie als Systemanweisung durchschlagen.
  if (isUnsafeSkillPromptText(value)) return ''
  return value
}

export { MAX_LESSONS, MAX_TEXT, DEFAULT_THRESHOLD, clamp, parseJson, hashRatio, digest, clean, findingLocation, hasEvidenceLocation, isRejectedFinding, memoryWorthy }
