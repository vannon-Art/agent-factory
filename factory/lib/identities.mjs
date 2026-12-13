// Agenten-Identitaeten, Ton und Buehnen-Texte.
//
// Die Identitaet ist keine Prompt-Deko: Name, Ton und Idle-Satz liegen in
// SQLite, damit Job-Abschluss, UI und Outjob dieselbe Quelle lesen. Die
// Cast-Felder (Name, Ton, Akzent, Portraet, Perspektive) kommen aus
// `factory/ui/cast.js`; diese Datei haelt nur die Prosa und die Persistenz.
// Daneben steht ein CSV-Export (Seed: `factory/identities.csv`, erzeugt aus
// derselben Quelle; Laufzeit: `factory/data/agent-identities.csv`).
//
// Der Pool ist gedeckelt (POOL_CAP). Die Kompression entdoppelt zuerst
// deterministisch; der eine Outjob darf danach formulieren. Ein Outjob ohne
// Deckel waere nur ein teurer Weg, denselben Satz fuenfzigmal zu kaufen.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { all, get, run, tx, withGlobal } from './db.mjs'
import { FACTORY_DIR, config, newId, nowIso } from './store.mjs'
import { resolveDataPaths } from '../shared/runtime-mode.mjs'
import { hasTextDebris, spokenClause, spokenSentence } from '../shared/ereignis-sprache.mjs'
import { emitEvent } from './events/emit.mjs'
import { CAST_ROLES, ROLE_CAST, SUPERSEDED_NAMES, canonicalRole, roleIdentity } from '../ui/cast.js'

export const POOL_CAP = 100
export const IDENTITY_KINDS = Object.freeze(['status', 'idle', 'stage'])

// P9: Die Cast-Persona. Genau eine Figur in dieser Runde; die Liste ist die
// Code-Wahrheit und wird beim Identitaets-Seed idempotent in `personas`
// gespiegelt. Hier wird keine Arbeitserlaubnis vergeben: die Persona existiert
// durch den Cast, arbeiten darf sie erst mit einer Zeile in
// persona_work_permits und einer Agentenbindung.
export const CAST_PERSONAS = Object.freeze([
  Object.freeze({
    id: 'shinon',
    role: 'orchestrator',
    name: 'Shinon',
    assetId: 'shinon',
    accent: '#6ef7c8',
    perspective: 'Die Orchestratorin',
  }),
])

const SEED_CSV = path.join(FACTORY_DIR, 'identities.csv')
// Der Export gehoert neben die Datenbank, nicht in den Quellbaum: Tests mit
// eigenem FACTORY_DATA_DIR schreiben damit nicht in die echte Datenablage.
// Dieselbe Regel wie die Datenbank: gegen ROOT aufgeloest, nicht gegen das
// Arbeitsverzeichnis. Sonst schriebe derselbe Start den CSV-Export woanders hin
// als die DB, sobald der Prozess aus einem anderen Ordner startet.
const DATA_DIR = resolveDataPaths(process.env).dataDir
const RUNTIME_CSV = path.join(DATA_DIR, 'agent-identities.csv')
const MAX_LINE = 500

// Prosa je Rolle. Name und Ton stehen hier absichtlich NICHT: sie kommen aus
// `roleIdentity()`. Diese Tabelle traegt nur, was die Figur in Ruhe und auf der
// Buehne sagt. Alias-Zeilen behalten ihre eigene Laufzeithistorie.
const IDENTITY_LINES = Object.freeze({
  orchestrator: {
    idleLine: 'Die Buehne ist still. Ein guter Moment, um den naechsten Zug zu waehlen.',
    stageText: 'Shinon tritt an die Kante der Buehne und mustert das Netz.',
  },
  main: {
    idleLine: 'System ruht. Fehler und Vertraege halte ich im Blick.',
    stageText: 'Vannon prueft den Vertrag und wartet auf den naechsten kritischen Zug.',
  },
  editor: {
    idleLine: 'Die Werkbank ist aufgeraeumt. Der naechste Schnitt kann kommen.',
    stageText: 'Lhytaria setzt den letzten Schnitt und wischt die Spaehne von der Bank.',
  },
  'evil-twin': {
    idleLine: 'Ich pruefe gegen. Ton und Metrik sind meine Waffe.',
    stageText: 'Lillith liest den Beleg und dreht den Ton gegen die Metrik.',
  },
  crosscheck: {
    idleLine: 'Zwei Aussagen sind noch kein Beweis. Zeig mir den Lauf.',
    stageText: 'Jenova liest zwei Spuren gegeneinander und sucht den Bruch.',
  },
  'department-manager': {
    idleLine: 'Alles im Takt. Wenn du magst, plane ich den naechsten Schnitt.',
    stageText: 'Aoi ordnet die Reihen, bevor der naechste Zug beginnt.',
  },
  'team-lead': {
    idleLine: 'Keine offenen Auftraege. Ich halte die Linie.',
    stageText: 'Ren steht am Rand der Buehne und haelt die Linie.',
  },
  thinker: {
    idleLine: 'Ich sortiere noch einen Gedanken. Sag Bescheid, wenn du ihn brauchst.',
    stageText: 'Sora zieht einen Faden durch das Netz und laesst ihn leuchten.',
  },
  atomizer: {
    idleLine: 'Werkstuecke warten. Ich sortiere, bis du wieder da bist.',
    stageText: 'Mio teilt ein Paket in handliche Stuecke und legt sie bereit.',
  },
  'static-analyst': {
    idleLine: 'Die Messwerte sind ruhig. Ich behalte sie im Blick.',
    stageText: 'Hana legt das Lineal an und misst, was alle anderen uebersehen.',
  },
  'test-agent': {
    idleLine: 'Kein Test laeuft gerade. Ich bin bereit fuer den naechsten.',
    stageText: 'Rin klopft an den Pruefstand und wartet auf den ersten Lauf.',
  },
  'art-director': {
    idleLine: 'Ich lese das Bild, nicht den Auftrag daneben. Zeig mir den Screenshot.',
    stageText: 'Mira legt das Bild auf die Buehne und sucht den ersten Bruch.',
  },
  'legacy-shinon': {
    idleLine: 'Ranglisten sind keine Meinungen. Zeig mir die Messwerte.',
    stageText: 'Shinon legt die Rangliste auf den Tisch und markiert die erste Luege.',
  },
  'legacy-vannon': {
    idleLine: 'Ein Vertrag ist erst fertig, wenn er ohne Ausrede gilt.',
    stageText: 'Vannon zieht die Contract-Kante nach und prueft jede Ausnahme.',
  },
  'legacy-lhytaria': {
    idleLine: 'Offjobs warten nicht. Sie bekommen ein Budget und einen Besitzer.',
    stageText: 'Lhytaria teilt die Hintergrundarbeit auf und schliesst die offene Schleife.',
  },
  'legacy-lillith': {
    idleLine: 'Sag den Satz. Ich drehe ihn gegen seine eigene Metrik.',
    stageText: 'Lillith spiegelt die Behauptung und misst, was uebrig bleibt.',
  },
  'legacy-jenova': {
    idleLine: 'Zwei Aussagen sind noch kein Beweis. Zeig mir den Lauf.',
    stageText: 'Jenova liest zwei Spuren gegeneinander und sucht den Bruch.',
  },
})

// Die Besetzung. Name und Ton sind abgeleitet, nicht abgeschrieben: wer den
// Cast aendert, aendert eine Zeile in `factory/ui/cast.js`.
export const DEFAULT_IDENTITIES = Object.freeze(CAST_ROLES.map((role) => {
  const identity = roleIdentity(role)
  const lines = IDENTITY_LINES[role] || {}
  return {
    role,
    name: identity.name,
    tone: identity.tone,
    idleLine: lines.idleLine || '',
    stageText: lines.stageText || '',
  }
}))

// Ton -> Status-Dialog. Der Satz traegt Name, Ergebnis und Folgetask; die
// Formulierung ist die Stimme, nicht die Daten. Ohne Folgetask endet der Satz
// trotzdem mit einem naechsten Schritt, sonst waere der Dialog eine Sackgasse.
const STATUS_TEMPLATES = Object.freeze({
  trocken: ({ name, result, followUp }) => followUp
    ? `Hey, ich bin ${name}. Ich habe ${result}. Kannst du ${followUp}?`
    : `Hey, ich bin ${name}. Ich habe ${result}. Der nächste Schritt liegt bei dir.`,
  bestimmt: ({ name, result, followUp }) => followUp
    ? `${name} hier. ${result}. Du uebernimmst ${followUp}.`
    : `${name} hier. ${result}. Ich warte auf deine Freigabe.`,
  knapp: ({ name, result, followUp }) => followUp
    ? `${name}: ${result}. Naechster Schritt: ${followUp}.`
    : `${name}: ${result}. Naechster Schritt: deine Entscheidung.`,
  neugierig: ({ name, result, followUp }) => followUp
    ? `Hey, ${name} hier — ich habe ${result}. Magst du ${followUp}?`
    : `Hey, ${name} hier — ich habe ${result}. Was willst du als Naechstes sehen?`,
  schnell: ({ name, result, followUp }) => followUp
    ? `${name} — ${result}. Zack, ${followUp}?`
    : `${name} — ${result}. Zack, naechster Zug?`,
  handwerklich: ({ name, result, followUp }) => followUp
    ? `Hey, ${name}. Ich habe ${result} sauber hingestellt. Kannst du ${followUp}?`
    : `Hey, ${name}. Ich habe ${result} sauber hingestellt. Die Bank ist frei.`,
  spoettisch: ({ name, result, followUp }) => followUp
    ? `${name} hier. ${result} — kaum zu glauben. Übernimmst du ${followUp}?`
    : `${name} hier. ${result} — kaum zu glauben. Ich bin gespannt.`,
  ruhig: ({ name, result, followUp }) => followUp
    ? `${name}. ${result}. Der nächste Schritt: ${followUp}.`
    : `${name}. ${result}. Der nächste Schritt liegt bei dir.`,
  spielerisch: ({ name, result, followUp }) => followUp
    ? `Hey! ${name} hier, ich habe ${result}. Willst du ${followUp}?`
    : `Hey! ${name} hier, ich habe ${result}. Was spielen wir als Nächstes?`,
})

// Ton -> Buehnen-Text. Der Vertrag darf einen eigenen stageText tragen,
// aber nur saubere Prosa: technischer Schutt wird nie zur Buehnenzeile
// (stageLineFrom). Die Stimme steht als eigener Satz voran, danach spricht
// der verdichtete Fakt — kein Doppelpunkt vor dem Rohtext.
const STAGE_TEMPLATES = Object.freeze({
  trocken: ({ name, summary }) => `${name} tritt vor. ${summary}`,
  bestimmt: ({ name, summary }) => `${name} nimmt die Bühne. ${summary}`,
  knapp: ({ name, summary }) => `${name}. ${summary}`,
  neugierig: ({ name, summary }) => `${name} lehnt sich vor. ${summary}`,
  schnell: ({ name, summary }) => `${name} eilt herein. ${summary}`,
  handwerklich: ({ name, summary }) => `${name} stellt es auf die Bank. ${summary}`,
  spoettisch: ({ name, summary }) => `${name} hebt eine Augenbraue. ${summary}`,
  ruhig: ({ name, summary }) => `${name} sagt leise. ${summary}`,
  spielerisch: ({ name, summary }) => `${name} springt auf die Bühne. ${summary}`,
})

function toneKey(tone) {
  return STATUS_TEMPLATES[String(tone || '').trim()] ? String(tone).trim() : 'trocken'
}

function cleanText(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_LINE)
}

function digest(value) {
  return createHash('sha1').update(String(value)).digest('hex').slice(0, 20)
}

function normalized(value) {
  return String(value || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

function tokenSet(value) {
  return new Set(normalized(value).split(' ').filter(Boolean))
}

// Jaccard auf Woertern. 0.82 ist bewusst streng: "Shinon tritt vor" und "Shinon
// tritt an die Kante" sind zwei Bilder, nicht zwei Kopien.
function similarity(a, b) {
  const left = tokenSet(a)
  const right = tokenSet(b)
  if (!left.size && !right.size) return 1
  let shared = 0
  for (const token of left) if (right.has(token)) shared += 1
  return shared / (left.size + right.size - shared || 1)
}

function csvCell(value) {
  const text = String(value ?? '')
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

function parseCsvLine(line) {
  const cells = []
  let current = ''
  let quoted = false
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i]
    if (quoted) {
      if (char === '"' && line[i + 1] === '"') {
        current += '"'
        i += 1
      } else if (char === '"') {
        quoted = false
      } else {
        current += char
      }
    } else if (char === '"') {
      quoted = true
    } else if (char === ',') {
      cells.push(current)
      current = ''
    } else {
      current += char
    }
  }
  cells.push(current)
  return cells
}

export function readIdentityCsv(file = SEED_CSV) {
  if (!existsSync(file)) return []
  const text = readFileSync(file, 'utf8').replace(/^\uFEFF/, '')
  const lines = text.split(/\r?\n/).filter((line) => line.trim())
  if (!lines.length) return []
  const header = parseCsvLine(lines[0]).map((cell) => cell.trim())
  const index = Object.fromEntries(header.map((name, position) => [name, position]))
  const rows = []
  for (const line of lines.slice(1)) {
    const cells = parseCsvLine(line)
    const role = cleanText(cells[index.role])
    if (!role) continue
    rows.push({
      role,
      name: cleanText(cells[index.name]) || role,
      tone: cleanText(cells[index.tone]) || 'trocken',
      idleLine: cleanText(cells[index.idle_line]),
      stageText: cleanText(cells[index.stage_text]),
    })
  }
  return rows
}

export function writeIdentityCsv(rows, file = RUNTIME_CSV) {
  mkdirSync(path.dirname(file), { recursive: true })
  const header = 'role,name,tone,idle_line,stage_text'
  const body = rows.map((row) => [
    csvCell(row.role), csvCell(row.name), csvCell(row.tone), csvCell(row.idleLine), csvCell(row.stageText),
  ].join(',')).join('\n')
  writeFileSync(file, `${header}\n${body}${body ? '\n' : ''}`, 'utf8')
  return file
}

export function ensureIdentityTables() {
  run(`CREATE TABLE IF NOT EXISTS agent_identities (
    role TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    tone TEXT NOT NULL DEFAULT 'trocken',
    idle_line TEXT NOT NULL DEFAULT '',
    stage_text TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  )`)
  run(`CREATE TABLE IF NOT EXISTS identity_lines (
    id TEXT PRIMARY KEY,
    role TEXT NOT NULL,
    kind TEXT NOT NULL,
    text TEXT NOT NULL,
    tone TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL DEFAULT 'runtime',
    job_id TEXT,
    dedupe_key TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`)
  run('CREATE UNIQUE INDEX IF NOT EXISTS identity_lines_dedupe ON identity_lines(dedupe_key)')
  run('CREATE INDEX IF NOT EXISTS identity_lines_role ON identity_lines(role, kind, created_at)')
}

function identityRow(row) {
  if (!row) return null
  const counts = all('SELECT kind, COUNT(*) AS n FROM identity_lines WHERE role = ? GROUP BY kind', row.role)
  const pool = { total: 0, status: 0, idle: 0, stage: 0 }
  for (const entry of counts) {
    pool.total += Number(entry.n) || 0
    if (pool[entry.kind] !== undefined) pool[entry.kind] = Number(entry.n) || 0
  }
  const latest = {}
  for (const kind of IDENTITY_KINDS) {
    latest[kind] = get(
      'SELECT text FROM identity_lines WHERE role = ? AND kind = ? ORDER BY created_at DESC, rowid DESC LIMIT 1',
      row.role, kind,
    )?.text || ''
  }
  return {
    role: row.role,
    name: row.name,
    // Rollen-Identitaet und Persona nennen denselben Namen (Shinon). Es gibt
    // keinen zweiten Anzeigenamen; der alte Rollenwert `kuro` bleibt nur als
    // Alias aufloesbar, damit gespeicherte Zeilen weiterlesen.
    persona: personaRow(get('SELECT * FROM personas WHERE role = ? ORDER BY id LIMIT 1', row.role)),
    tone: row.tone,
    toneLabel: toneKey(row.tone),
    idleLine: row.idle_line,
    stageText: row.stage_text,
    updatedAt: row.updated_at,
    pool,
    latest,
    cap: POOL_CAP,
  }
}

export function identitiesList() {
  ensureIdentityTables()
  return all('SELECT * FROM agent_identities ORDER BY role').map(identityRow)
}

export function identityFor(role) {
  ensureIdentityTables()
  return identityRow(get('SELECT * FROM agent_identities WHERE role = ?', String(role || '')))
}

// --- Persona-Schicht (P9) --------------------------------------------------

function personaError(code, message, feld = '') {
  const error = new Error(message)
  error.code = code
  if (feld) error.feld = feld
  return error
}

function personaRow(row) {
  if (!row) return null
  return {
    id: row.id,
    role: row.role,
    name: row.name,
    assetId: row.asset_id,
    accent: row.accent,
    active: Number(row.active) === 1,
    agentId: row.agent_id || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function workPermitRow(row) {
  if (!row) return null
  return {
    personaId: row.persona_id,
    role: row.role,
    grantedBy: row.granted_by,
    reason: row.reason,
    grantedAt: row.granted_at,
    revokedAt: row.revoked_at || null,
    expiresAt: row.expires_at || null,
  }
}

export function personasList() {
  return all('SELECT * FROM personas ORDER BY id').map(personaRow)
}

export function personaById(id) {
  return personaRow(get('SELECT * FROM personas WHERE id = ?', String(id || '')))
}

// `personasForRole` stand hier ohne Aufrufer. Die Rollensicht liefert
// `personasList()` plus Filter im Leser; eine zweite Abfrage war keine.

// Idempotent und ohne Erlaubnis: der Seed legt die Figur an, nicht ihren
// Arbeitsplatz. Eine bestehende Agentenbindung wird nicht ueberschrieben.
export function seedPersonas() {
  const at = nowIso()
  tx(() => {
    for (const persona of CAST_PERSONAS) {
      run(
        `INSERT INTO personas(id, role, name, asset_id, accent, active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 1, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           role = excluded.role,
           name = excluded.name,
           asset_id = excluded.asset_id,
           accent = excluded.accent,
           updated_at = excluded.updated_at
         WHERE personas.role <> excluded.role
            OR personas.name <> excluded.name
            OR personas.asset_id <> excluded.asset_id
            OR personas.accent <> excluded.accent`,
        persona.id, persona.role, persona.name, persona.assetId, persona.accent, at, at,
      )
    }
  })
  return personasList()
}

// Die Erlaubnis ist bewusst ein eigener Datensatz. `grantedBy` ist Pflicht:
// ein Cast-Asset kann sich nicht selbst freigeben.
export function grantPersonaWorkPermit({ personaId, role = null, grantedBy, reason = '', expiresAt = null } = {}) {
  const persona = personaById(personaId)
  if (!persona) throw personaError('persona_unknown', `Persona unbekannt: ${personaId}`, 'personaId')
  const targetRole = cleanText(role || persona.role)
  if (targetRole !== persona.role) {
    throw personaError('persona_role_mismatch', `Persona ${persona.id} ist an Rolle ${persona.role} gebunden, nicht an ${targetRole}`, 'role')
  }
  const by = cleanText(grantedBy)
  if (!by) throw personaError('permit_grantor_required', 'Arbeitserlaubnis braucht einen Freigeber', 'grantedBy')
  run(
    `INSERT INTO persona_work_permits(persona_id, role, granted_by, reason, granted_at, revoked_at, expires_at)
     VALUES (?, ?, ?, ?, ?, NULL, ?)
     ON CONFLICT(persona_id, role) DO UPDATE SET
       granted_by = excluded.granted_by,
       reason = excluded.reason,
       granted_at = excluded.granted_at,
       revoked_at = NULL,
       expires_at = excluded.expires_at`,
    persona.id, targetRole, by, cleanText(reason), nowIso(), expiresAt ? cleanText(expiresAt) : null,
  )
  return workPermitFor(persona.id, targetRole)
}

export function revokePersonaWorkPermit(personaId, role = null) {
  const persona = personaById(personaId)
  if (!persona) throw personaError('persona_unknown', `Persona unbekannt: ${personaId}`, 'personaId')
  const targetRole = cleanText(role || persona.role)
  const current = get(
    'SELECT * FROM persona_work_permits WHERE persona_id = ? AND role = ?',
    persona.id, targetRole,
  )
  if (!current) return { changed: false, reason: 'unknown_permit', permit: null }
  if (current.revoked_at) return { changed: false, reason: 'already_revoked', permit: workPermitRow(current) }
  run('UPDATE persona_work_permits SET revoked_at = ? WHERE persona_id = ? AND role = ?', nowIso(), persona.id, targetRole)
  return {
    changed: true,
    reason: 'revoked',
    permit: workPermitRow(get('SELECT * FROM persona_work_permits WHERE persona_id = ? AND role = ?', persona.id, targetRole)),
  }
}

export function workPermitFor(personaId, role = null) {
  const persona = personaById(personaId)
  if (!persona) return { allowed: false, reason: 'unknown_persona', permit: null }
  const targetRole = cleanText(role || persona.role)
  const permit = workPermitRow(get(
    'SELECT * FROM persona_work_permits WHERE persona_id = ? AND role = ?',
    persona.id, targetRole,
  ))
  if (!permit) return { allowed: false, reason: 'no_permit', permit: null }
  if (permit.revokedAt) return { allowed: false, reason: 'revoked', permit }
  if (permit.expiresAt) {
    const expires = Date.parse(permit.expiresAt)
    if (!Number.isFinite(expires) || expires <= Date.now()) {
      return { allowed: false, reason: 'expired', permit }
    }
  }
  return { allowed: true, reason: 'granted', permit }
}

// Diese Funktion ist der Pfad, den jede spaetere Zuweisung rufen muss. Sie
// prueft Persona, Aktivierung, Rollenbindung und die explizite Erlaubnis.
export function canPersonaWork(personaId, role = null) {
  const persona = personaById(personaId)
  if (!persona) return { allowed: false, reason: 'unknown_persona', persona: null }
  if (!persona.active) return { allowed: false, reason: 'inactive_persona', persona }
  if (role && cleanText(role) !== persona.role) {
    return { allowed: false, reason: 'role_mismatch', persona }
  }
  return { ...workPermitFor(persona.id, persona.role), persona }
}

export function assertPersonaCanWork(personaId, role = null) {
  const result = canPersonaWork(personaId, role)
  if (!result.allowed) {
    throw personaError(
      'persona_work_denied',
      `Persona ${personaId} darf nicht arbeiten: ${result.reason}`,
      'workPermit',
    )
  }
  return result
}

// Die Bindung ist der einzige Weg von einer Persona zu einem Runtime-Agenten.
// Ohne Erlaubnis gibt es keine Bindung; ohne Agenten gibt es kein Lernen.
export function bindPersonaAgent(personaId, agentId) {
  const persona = personaById(personaId)
  if (!persona) throw personaError('persona_unknown', `Persona unbekannt: ${personaId}`, 'personaId')
  assertPersonaCanWork(persona.id, persona.role)
  const agent = get('SELECT id, role FROM agents WHERE id = ?', cleanText(agentId))
  if (!agent) throw personaError('persona_agent_unknown', `Agent unbekannt: ${agentId}`, 'agentId')
  if (agent.role !== persona.role) {
    throw personaError('persona_agent_role_mismatch', `Agent ${agent.id} hat Rolle ${agent.role}, Persona braucht ${persona.role}`, 'agentId')
  }
  const other = get('SELECT id FROM personas WHERE agent_id = ? AND id <> ?', agent.id, persona.id)
  if (other) throw personaError('persona_agent_already_bound', `Agent ${agent.id} ist bereits an ${other.id} gebunden`, 'agentId')
  if (persona.agentId && persona.agentId !== agent.id) {
    throw personaError('persona_already_bound', `Persona ${persona.id} ist bereits an ${persona.agentId} gebunden`, 'agentId')
  }
  run('UPDATE personas SET agent_id = ?, updated_at = ? WHERE id = ?', agent.id, nowIso(), persona.id)
  return personaById(persona.id)
}

// `unbindPersonaAgent` stand hier ohne Route, ohne Test, ohne Aufrufer. Loesen
// ist keine Fähigkeit, solange niemand sie anbietet.

// Lernen bleibt am Agenten und damit an genau einer Persona. Kein Rollen-
// Query, kein gemeinsamer Skill-Pool: zwei Personas mit zwei Agenten sehen
// jeweils nur ihre eigenen Zeilen.
export function personaLearningScope(personaId) {
  const persona = personaById(personaId)
  if (!persona) throw personaError('persona_unknown', `Persona unbekannt: ${personaId}`, 'personaId')
  const agentId = persona.agentId
  const rows = agentId
    ? all(
      `SELECT id, agent_id, skill_key, name, level, xp, slot_index
         FROM agent_skills WHERE agent_id = ? ORDER BY slot_index ASC, created_at ASC`,
      agentId,
    )
    : []
  return {
    personaId: persona.id,
    role: persona.role,
    agentId,
    skills: rows.map((row) => ({
      id: row.id,
      agentId: row.agent_id,
      skillKey: row.skill_key,
      name: row.name,
      level: Number(row.level) || 0,
      xp: Number(row.xp) || 0,
      slot: Number(row.slot_index) || 0,
    })),
    isolated: Boolean(agentId) && rows.every((row) => row.agent_id === agentId),
  }
}

// Ein Skill darf nur der Persona zugerechnet werden, deren Agent ihn besitzt.
// Das ist die Schreibgrenze gegen fremde Lernstände.
export function assertPersonaSkillOwner(personaId, skillId) {
  const persona = personaById(personaId)
  if (!persona) throw personaError('persona_unknown', `Persona unbekannt: ${personaId}`, 'personaId')
  const skill = get('SELECT id, agent_id FROM agent_skills WHERE id = ?', cleanText(skillId))
  if (!skill) throw personaError('persona_skill_unknown', `Skill unbekannt: ${skillId}`, 'skillId')
  if (!persona.agentId || skill.agent_id !== persona.agentId) {
    throw personaError(
      'persona_skill_scope',
      `Skill ${skill.id} gehoert Agent ${skill.agent_id}, Persona ${persona.id} ist an ${persona.agentId || 'keinen Agenten'} gebunden`,
      'skillId',
    )
  }
  return true
}

export function identityPool(role) {
  ensureIdentityTables()
  return all(
    'SELECT id, role, kind, text, tone, source, job_id, created_at FROM identity_lines WHERE role = ? ORDER BY created_at DESC, rowid DESC LIMIT ?',
    String(role || ''), POOL_CAP,
  )
}

function upsertIdentity(entry) {
  const clean = {
    role: cleanText(entry.role),
    name: cleanText(entry.name) || cleanText(entry.role),
    tone: toneKey(entry.tone),
    idleLine: cleanText(entry.idleLine),
    stageText: cleanText(entry.stageText),
  }
  if (!clean.role) return null
  run(
    `INSERT INTO agent_identities(role, name, tone, idle_line, stage_text, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(role) DO UPDATE SET
       name = excluded.name, tone = excluded.tone,
       idle_line = CASE WHEN excluded.idle_line != '' THEN excluded.idle_line ELSE agent_identities.idle_line END,
       stage_text = CASE WHEN excluded.stage_text != '' THEN excluded.stage_text ELSE agent_identities.stage_text END,
       updated_at = excluded.updated_at`,
    clean.role, clean.name, clean.tone, clean.idleLine, clean.stageText, nowIso(),
  )
  return clean
}

// Repariert einen bestehenden Datenbestand auf die Cast-Quelle: Name und Ton
// werden ueberschrieben, Anzeigezeilen mit einem abgeloesten Namen (Kuro, Yui,
// Nao) entfernt. Job- und Evidenzhistorie liegt nicht in `identity_lines` und
// bleibt unangetastet.
export function syncCastIdentities() {
  ensureIdentityTables()
  const repaired = []
  tx(() => {
    for (const role of CAST_ROLES) {
      const identity = roleIdentity(role)
      const lines = IDENTITY_LINES[role] || {}
      const superseded = SUPERSEDED_NAMES[canonicalRole(role)] || []
      const stale = (text) => superseded.some((name) => String(text || '').includes(name))
      const current = get('SELECT * FROM agent_identities WHERE role = ?', role)
      if (!current) {
        upsertIdentity({
          role,
          name: identity.name,
          tone: identity.tone,
          idleLine: lines.idleLine || '',
          stageText: lines.stageText || '',
        })
        repaired.push({ role, change: 'created' })
        continue
      }
      const idle = stale(current.idle_line) ? (lines.idleLine || '') : current.idle_line
      const stage = stale(current.stage_text) ? (lines.stageText || '') : current.stage_text
      if (current.name !== identity.name || current.tone !== identity.tone
        || idle !== current.idle_line || stage !== current.stage_text) {
        run(
          'UPDATE agent_identities SET name = ?, tone = ?, idle_line = ?, stage_text = ?, updated_at = ? WHERE role = ?',
          identity.name, identity.tone, idle, stage, nowIso(), role,
        )
        repaired.push({ role, change: 'repaired' })
      }
      for (const name of superseded) {
        const staleLines = all('SELECT id FROM identity_lines WHERE role = ? AND instr(text, ?) > 0', role, name)
        for (const line of staleLines) run('DELETE FROM identity_lines WHERE id = ?', line.id)
        if (staleLines.length) repaired.push({ role, change: 'lines', name, count: staleLines.length })
      }
    }
  })
  if (repaired.length) syncIdentityCsv()
  return repaired
}

export function seedIdentities({ force = false } = {}) {
  ensureIdentityTables()
  seedPersonas()
  const existing = get('SELECT COUNT(*) AS n FROM agent_identities')?.n || 0
  if (existing === 0 || force) {
    tx(() => {
      for (const entry of DEFAULT_IDENTITIES) upsertIdentity(entry)
    })
  }
  syncCastIdentities()
  return identitiesList()
}

// Eine vorhandene Datenbank bekommt neue Kern-Identitaeten nicht ueber
// `seedIdentities` (das seedet nur eine leere Tabelle). Diese Funktion ergaenzt
// genau eine Rolle, ohne bestehende Linien oder Namen zu ueberschreiben.
export function ensureIdentity(role) {
  ensureIdentityTables()
  const id = String(role || '').trim()
  if (!id) return null
  const existing = get('SELECT * FROM agent_identities WHERE role = ?', id)
  if (existing) return existing
  const seed = DEFAULT_IDENTITIES.find((entry) => entry.role === id)
  return seed ? upsertIdentity(seed) : null
}

export function updateIdentity(role, patch = {}) {
  ensureIdentityTables()
  const current = get('SELECT * FROM agent_identities WHERE role = ?', String(role || ''))
  if (!current) throw new Error(`Identitaet unbekannt: ${role}`)
  // Name und Ton sind Teil des Casts, nicht ein Formularfeld. Ein zweiter Name
  // in der Datenbank waere genau die Doppelwahrheit, die diese Quelle aufloest.
  const cast = ROLE_CAST[canonicalRole(role)]
  if (cast) {
    if (patch.name !== undefined && cleanText(patch.name) !== cast.name) {
      throw Object.assign(new Error(`Der Name ist Teil des Casts: ${role} heisst ${cast.name}.`), {
        code: 'cast_locked', status: 409,
      })
    }
    if (patch.tone !== undefined && cleanText(patch.tone) !== cast.tone) {
      throw Object.assign(new Error(`Der Ton ist Teil des Casts: ${role} spricht ${cast.tone}.`), {
        code: 'cast_locked', status: 409,
      })
    }
  }
  const merged = {
    role: current.role,
    name: cast ? cast.name : (patch.name !== undefined ? patch.name : current.name),
    tone: cast ? cast.tone : (patch.tone !== undefined ? patch.tone : current.tone),
    idleLine: patch.idleLine !== undefined ? patch.idleLine : current.idle_line,
    stageText: patch.stageText !== undefined ? patch.stageText : current.stage_text,
  }
  const clean = upsertIdentity(merged)
  syncIdentityCsv()
  emitEvent('identity.updated', { role: clean.role, tone: clean.tone }, {
    dedupeKey: `evt:identity.updated:${clean.role}:${digest(JSON.stringify(clean))}`,
    correlationId: `identity:${clean.role}`,
  })
  return identityFor(clean.role)
}

export function composeStatus({ name, tone, result, followUp }) {
  const template = STATUS_TEMPLATES[toneKey(tone)]
  // Der Status spricht aus den Fakten, nie aus dem Rohtext des Modells:
  // saubere Prosa bleibt, Schutt wird in der Sprachstelle verdichtet.
  const cleanResult = spokenClause(result, 'den Turn abgeschlossen')
  const cleanFollowUp = spokenClause(followUp)
  return template({ name: cleanText(name) || 'Die Factory', result: cleanResult, followUp: cleanFollowUp })
}

export function composeIdle({ name, tone } = {}) {
  const toneName = toneKey(tone)
  const base = DEFAULT_IDENTITIES.find((entry) => entry.tone === toneName)
  return base?.idleLine || `Die Buehne ist still. ${cleanText(name) || 'Die Factory'} wartet auf den naechsten Zug.`
}

export function composeStage({ name, tone, summary, stage = '' }) {
  const template = STAGE_TEMPLATES[toneKey(tone)]
  const label = cleanText(name) || 'Die Factory'
  const stageSentence = spokenSentence(stage, '')
  const body = spokenSentence(summary, 'Der nächste Zug beginnt.')
  const prefix = stageSentence && /[.!?]$/.test(stageSentence) && stageSentence !== body ? `${stageSentence} ` : ''
  return template({ name: label, summary: `${prefix}${body}` })
}

// Ein Buehnen-Text aus dem Vertrag gilt nur, wenn er gesprochen werden kann.
// Technischer Schutt faellt auf die verdichtete Zeile zurueck — der Aufruf
// aus dem Turn bleibt derselbe, die Buehne zeigt nie den Rohtext.
export function stageLineFrom({ name, tone, summary, stageText = '' } = {}) {
  const greeted = cleanText(stageText)
  if (greeted && !hasTextDebris(greeted)) return greeted
  return composeStage({ name, tone, summary })
}

export function recordLine(input) {
  // Identitaets-Zeilen sind globaler Bestand (die Gilde ist ein Team fuer
  // alle Workspaces) — nie im Store des gerade laufenden Jobs.
  return withGlobal(() => recordLineInStore(input))
}

function recordLineInStore({ role, kind, text, tone = '', source = 'runtime', jobId = null }) {
  ensureIdentityTables()
  const cleanRole = String(role || '').trim()
  const cleanKind = String(kind || '').trim()
  const clean = cleanText(text)
  if (!cleanRole || !clean || !IDENTITY_KINDS.includes(cleanKind)) return null
  const total = get('SELECT COUNT(*) AS n FROM identity_lines WHERE role = ?', cleanRole)?.n || 0
  if (total >= POOL_CAP) compressPool(cleanRole)
  const after = get('SELECT COUNT(*) AS n FROM identity_lines WHERE role = ?', cleanRole)?.n || 0
  if (after >= POOL_CAP) {
    // Der Pool ist voll und die Kompression hat nichts entfernt: die neue
    // Zeile ersetzt die aelteste derselben Art, statt den Deckel zu brechen.
    const oldest = get(
      'SELECT id FROM identity_lines WHERE role = ? AND kind = ? ORDER BY created_at ASC, rowid ASC LIMIT 1',
      cleanRole, cleanKind,
    )
    if (oldest?.id) run('DELETE FROM identity_lines WHERE id = ?', oldest.id)
  }
  const id = newId('idn')
  const key = digest(`${cleanRole}\u0000${cleanKind}\u0000${normalized(clean)}`)
  run(
    `INSERT OR IGNORE INTO identity_lines(id, role, kind, text, tone, source, job_id, dedupe_key, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, cleanRole, cleanKind, clean, cleanText(tone), cleanText(source), jobId, key, nowIso(),
  )
  return get('SELECT * FROM identity_lines WHERE dedupe_key = ?', key) || null
}

// Ein Turn ist ein Status-Dialog, ein Idle-Satz und ein Buehnen-Text. Der
// Idle-Satz wird nur einmal in den Pool gelegt (dedupe_key), der Status- und
// Buehnen-Text jedes Mal, damit die Buehne den letzten Zug zeigt.
export function recordTurnIdentity(input = {}) {
  return withGlobal(() => recordTurnIdentityInStore(input))
}

function recordTurnIdentityInStore({ role, result, followUp = '', stageText = '', jobId = null } = {}) {
  ensureIdentityTables()
  const cleanRole = String(role || '').trim()
  if (!cleanRole) return null
  const identity = identityFor(cleanRole) || seedIdentities().find((entry) => entry.role === cleanRole)
  if (!identity) return null
  const status = composeStatus({ name: identity.name, tone: identity.tone, result, followUp })
  const idle = identity.idleLine || composeIdle({ name: identity.name, tone: identity.tone })
  const stage = stageLineFrom({ name: identity.name, tone: identity.tone, summary: result, stageText })
  recordLine({ role: cleanRole, kind: 'status', text: status, tone: identity.tone, source: 'turn', jobId })
  recordLine({ role: cleanRole, kind: 'idle', text: idle, tone: identity.tone, source: 'seed' })
  recordLine({ role: cleanRole, kind: 'stage', text: stage, tone: identity.tone, source: 'turn', jobId })
  run('UPDATE agent_identities SET stage_text = ?, updated_at = ? WHERE role = ?', stage, nowIso(), cleanRole)
  syncIdentityCsv()
  return { status, idle, stage }
}

// Deterministische Kompression: gleiche Art + hohe Wortueberlappung fliegt
// raus, der Rest wird auf POOL_CAP gekuerzt. Kein Modell, kein Netz — der
// Outjob darf danach formulieren, aber nicht der Einzige sein, der aufraeumt.
export function compressPool(role = null) {
  ensureIdentityTables()
  const roles = role
    ? [String(role)]
    : all('SELECT DISTINCT role FROM identity_lines ORDER BY role').map((row) => row.role)
  const report = []
  for (const current of roles) {
    const rows = all('SELECT * FROM identity_lines WHERE role = ? ORDER BY created_at ASC, rowid ASC', current)
    const kept = []
    const removed = []
    for (const row of rows) {
      const duplicate = kept.some((entry) => entry.kind === row.kind && similarity(entry.text, row.text) >= 0.82)
      if (duplicate || kept.length >= POOL_CAP) {
        removed.push(row)
      } else {
        kept.push(row)
      }
    }
    if (removed.length) {
      tx(() => {
        for (const row of removed) run('DELETE FROM identity_lines WHERE id = ?', row.id)
      })
    }
    report.push({ role: current, before: rows.length, after: kept.length, removed: removed.length })
  }
  const total = report.reduce((sum, entry) => sum + entry.removed, 0)
  if (total > 0) {
    emitEvent('identity.pool.compressed', { roles: report }, {
      dedupeKey: `evt:identity.pool.compressed:${digest(JSON.stringify(report))}`,
      correlationId: 'identity:pool',
    })
  }
  return { cap: POOL_CAP, totalRemoved: total, roles: report }
}

export function syncIdentityCsv() {
  ensureIdentityTables()
  const rows = all('SELECT * FROM agent_identities ORDER BY role').map((row) => ({
    role: row.role,
    name: row.name,
    tone: row.tone,
    idleLine: row.idle_line,
    stageText: row.stage_text,
  }))
  try {
    writeIdentityCsv(rows)
  } catch {
    // Der Export ist eine Sicht, kein Zustand: ein schreibgeschuetzter
    // Datenordner darf den Turn nicht scheitern lassen.
  }
  return rows
}

export function identityOutjobMessages(role) {
  ensureIdentityTables()
  const identity = identityFor(role)
  if (!identity) throw new Error(`Identitaet unbekannt: ${role}`)
  const lines = all(
    'SELECT kind, text FROM identity_lines WHERE role = ? ORDER BY created_at ASC, rowid ASC LIMIT ?',
    role, POOL_CAP,
  )
  const system = [
    'Du bist der Stimmen-Kompressor der Factory.',
    'Aufgabe: Verdichte den Textpool einer Agenten-Identitaet.',
    'Minimiere Redundanz, maximiere Variation, behalte den Ton der Identitaet.',
    'Behalte hoechstens 100 Zeilen, verteilt auf die Arten status, idle, stage.',
    'Keine neuen Fakten, keine Namen erfinden, keine Erklaerung.',
    'Antworte NUR mit JSON: {"lines":[{"kind":"status|idle|stage","text":"..."}]}',
  ].join(' ')
  const user = JSON.stringify({
    role: identity.role,
    name: identity.name,
    tone: identity.tone,
    cap: POOL_CAP,
    lines,
  })
  return {
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    count: lines.length,
  }
}

export function parseIdentityOutjobResponse(raw = '') {
  const text = String(raw || '')
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('Outjob lieferte kein JSON-Objekt')
  let parsed
  try {
    parsed = JSON.parse(text.slice(start, end + 1))
  } catch (error) {
    throw new Error(`Outjob-JSON unlesbar: ${error?.message || error}`)
  }
  const lines = Array.isArray(parsed?.lines) ? parsed.lines : null
  if (!lines) throw new Error('Outjob-JSON ohne lines-Array')
  const seen = new Set()
  const clean = []
  for (const entry of lines) {
    const kind = String(entry?.kind || '').trim()
    const textLine = cleanText(entry?.text)
    if (!IDENTITY_KINDS.includes(kind) || !textLine) continue
    const key = `${kind}\u0000${normalized(textLine)}`
    if (seen.has(key)) continue
    seen.add(key)
    clean.push({ kind, text: textLine })
    if (clean.length >= POOL_CAP) break
  }
  if (!clean.length) throw new Error('Outjob lieferte keine gueltigen Zeilen')
  return clean
}

export function applyIdentityOutjob(role, raw = '') {
  ensureIdentityTables()
  const lines = parseIdentityOutjobResponse(raw)
  const identity = identityFor(role)
  if (!identity) throw new Error(`Identitaet unbekannt: ${role}`)
  tx(() => {
    run('DELETE FROM identity_lines WHERE role = ?', role)
    for (const line of lines) {
      const key = digest(`${role}\u0000${line.kind}\u0000${normalized(line.text)}`)
      run(
        `INSERT OR IGNORE INTO identity_lines(id, role, kind, text, tone, source, job_id, dedupe_key, created_at)
         VALUES (?, ?, ?, ?, ?, 'outjob', NULL, ?, ?)`,
        newId('idn'), role, line.kind, line.text, identity.tone, key, nowIso(),
      )
    }
    const latestStage = lines.filter((line) => line.kind === 'stage').at(-1)
    if (latestStage) run('UPDATE agent_identities SET stage_text = ?, updated_at = ? WHERE role = ?', latestStage.text, nowIso(), role)
    else run('UPDATE agent_identities SET updated_at = ? WHERE role = ?', nowIso(), role)
  })
  syncIdentityCsv()
  emitEvent('identity.outjob.applied', { role, lines: lines.length }, {
    dedupeKey: `evt:identity.outjob.applied:${role}:${digest(lines.map((line) => line.text).join('|'))}`,
    correlationId: `identity:${role}`,
  })
  return { role, lines: lines.length, cap: POOL_CAP }
}

// Ein Outjob, kein Dauerlaeufer: der Aufruf holt genau eine Antwort, prueft
// das JSON und ersetzt den Pool. Ohne Key gibt es keinen stillen Fallback.
export async function runIdentityOutjob(role) {
  ensureIdentityTables()
  const cleanRole = String(role || '').trim()
  if (!cleanRole) throw new Error('Rolle fehlt')
  const { messages, count } = identityOutjobMessages(cleanRole)
  if (count < 2) throw new Error('Pool ist zu klein fuer einen Outjob')
  const [{ chat }, { chooseRoute }, { badRequest }] = await Promise.all([
    import('./llm.mjs'),
    import('./model-router.mjs'),
    import('./domain/errors.mjs'),
  ])
  const selection = chooseRoute({ role: 'orchestrator', task: `Identitaet ${cleanRole} komprimieren`, config })
  const routes = selection?.routes || []
  if (!routes.length) throw badRequest('Kein Modell mit Key fuer den Identitaets-Outjob')
  const response = await chat({
    config,
    messages,
    routes,
    role: 'orchestrator',
    maxSteps: 0,
    limitRpm: Number(config.rpmLimit || 40),
  })
  const applied = applyIdentityOutjob(cleanRole, String(response.content || ''))
  return { ...applied, model: response.model || null, provider: response.provider || null }
}
