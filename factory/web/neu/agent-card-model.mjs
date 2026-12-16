// Charakter-Karte: reine Ableitung aus echten Runtime-Daten, kein DOM.
// Eine Wahrheit je Person: dieselbe Karte oeffnet aus Graph, Legende und
// Figuren-Szene. Was die Runtime nicht meldet, bleibt `null` und wird als
// "unbekannt" gezeigt; Lore ist als Lore gekennzeichnet und nie ein Messwert.
import {
  nameFor, accentFor, portraitSrc, canonicalRole, roleIdentity, toneFor,
  PORTRAIT_MARKS, ROLE_PORTRAIT,
} from '/ui/cast.js'
import { jobGroup } from './api.js'
import { arcFor } from './character-lore.mjs'
import { figureSrc, hasFigureArt, hasCutArt } from './portraits.js'

// Zustandsposen im Store: Kern-4 (work/done/…) und Jenova (active/done/…).
// Alle anderen Pool-Rollen haben Ganzkoerper-Cuts ohne Zustandsposen; die
// Galerie zeigt dann den Cut einmal ehrlich statt zwei erfundene Posen.

export const STATE_WORD = {
  laeuft: 'arbeitet', wartet: 'wartet', blockiert: 'blockiert',
  fehler: 'Fehler', fertig: 'fertig', sonstig: 'unbekannt', idle: 'ruht',
}

const STATE_SYMBOL = {
  laeuft: '⚙', wartet: '⏳', blockiert: '!', fehler: '✕', fertig: '✓', sonstig: '·', idle: '·',
}

// Die Lore kommt aus der Cast-Quelle (Gattung, drei Merkmale, Perspektive) und
// wird hier nur zu zwei bis vier Saetzen gefuegt. Sie beschreibt die Figur in
// dieser Welt, nicht ihre Leistung: Zahlen stehen getrennt daneben.
export function loreFor(role) {
  const key = canonicalRole(role)
  const poolId = ROLE_PORTRAIT[key] || key
  const marks = PORTRAIT_MARKS[poolId] || PORTRAIT_MARKS[key] || null
  const identity = roleIdentity(role)
  if (!marks) {
    return [
      identity.name + ' traegt die Rolle ' + key + ' im Betrieb.',
      'Fuer diese Rolle ist keine Gattung im Cast hinterlegt; die Karte beschreibt deshalb nur, wofuer sie ansprechbar ist.',
    ]
  }
  const [first, second, third] = marks.marks
  const tone = toneFor(role)
  // Ohne Artikel: das Geschlecht einer Gattung ist nicht ableitbar, und ein
  // falscher Artikel ist schlechter als keiner. Traegt die Figur ihre Gattung
  // als Namen, nennt der Satz die Gattung statt sie zu wiederholen.
  const intro = identity.name === marks.archetype
    ? 'Diese Figur gehoert als ' + marks.archetype + ' zur Werkstatt.'
    : identity.name + ' gehoert als ' + marks.archetype + ' zur Werkstatt.'
  return [
    intro,
    'Merkmale: ' + first + ', ' + second + ', ' + third + '.',
    'Angesprochen wird ' + identity.name + ' ' + (tone === 'trocken' ? 'kurz und sachlich' : 'im Ton ' + tone) + ', wenn die Rolle ' + key + ' gebraucht wird.',
    identity.perspective ? 'Blick auf die Arbeit: ' + identity.perspective + '.' : 'Die Figur arbeitet in ihrer Rolle, nicht daneben.',
  ]
}

// Drei Situationen. Jede Kachel sagt, was das Bild wirklich zeigt. Fehlt eins,
// steht der Grund da statt eines kaputten Bildes.
export function galleryFor(role) {
  const key = canonicalRole(role)
  const poolId = ROLE_PORTRAIT[key] || key
  const name = nameFor(role)
  // Drei Situationen aus derselben Figur: Ruhe, Arbeit, Erfolg. Die Posen
  // sind Store-Zustandsbilder (`state-<id>-<zustand>-cut.png`), keine fremde
  // Figur. Jenova nutzt ihre eigenen Posennamen (active statt work).
  // Rollen mit Ganzkoerper-Cut ohne Zustandsposen zeigen den Cut einmal
  // (Arbeit) und sonst den ehrlichen Platzhalter. Fehlt alles, steht der
  // Platzhalter mit Situationsname statt eines kaputten Bildes.
  const pose = (state, situation, caption) => {
    if (hasFigureArt(role)) {
      return { key: state, situation, src: '/ui/state-' + poolId + '-' + state + '-cut.png', caption, missing: null }
    }
    if (poolId === 'jenova') {
      return { key: state, situation, src: figureSrc(role, state === 'work' ? 'laeuft' : 'fertig'), caption, missing: null }
    }
    if (hasCutArt(role) && state === 'work') {
      return { key: state, situation, src: figureSrc(role, 'idle'), caption: 'Ganzkoerper-Cut aus dem Store (keine eigene Zustandspose).', missing: null }
    }
    return { key: state, situation, src: null, caption: 'Kein ' + situation + '-Bild im Store.', missing: 'Fuer ' + name + ' liegt im Store nur das Portraet, keine ' + situation + '-Aufnahme. Die Karte erfindet keine.' }
  }
  return [
    { key: 'idle', situation: 'Ruhe', src: portraitSrc(role), caption: 'Bueste aus dem Store, Ruhepose.', missing: null },
    pose('work', 'Arbeit', 'Zustandspose aus dem Store: Arbeit am Platz.'),
    pose('done', 'Erfolg', 'Zustandspose aus dem Store: Abschluss.'),
  ]
}

// Der Auftrag dieser Figur: laufend zuerst, dann wartend, dann zuletzt fertig.
const ORDER = { laeuft: 0, wartet: 1, blockiert: 2, fehler: 3, fertig: 4, sonstig: 5 }
export function jobForRole(role, jobs) {
  const list = Array.isArray(jobs) ? jobs : []
  const key = canonicalRole(role)
  const own = list.filter((job) => canonicalRole(job.role) === key)
  own.sort((a, b) => (ORDER[jobGroup(a.state)] ?? 9) - (ORDER[jobGroup(b.state)] ?? 9))
  return own[0] || null
}

function skillsFor(progression, role) {
  const entry = progression?.roles?.[canonicalRole(role)] || progression?.roles?.[role] || null
  const pool = entry?.skillPool || null
  const skills = Array.isArray(pool?.skills) ? pool.skills : []
  return skills.map((skill) => ({
    id: skill.id || skill.skillKey || skill.name,
    name: skill.name || 'Faehigkeit ohne Namen',
    level: skill.level ?? null,
    // Spezialisierung und gemessene Werte nur, wenn die Runtime sie meldet
    // (domainLabel/domain je Skill, activationCount, xp, avgQuality).
    specialization: skill.domainLabel || skill.domain || null,
    xp: typeof skill.xp === 'number' ? skill.xp : null,
    activations: typeof skill.activationCount === 'number' ? skill.activationCount : null,
    quality: typeof skill.avgQuality === 'number' ? skill.avgQuality : null,
    progressPct: typeof skill.progressPct === 'number' ? skill.progressPct : null,
    // Wirkung nur, wenn die Runtime sie meldet. Sonst "nicht gemeldet" —
    // ein Skill ohne nachweisbare Wirkung wird nicht als Fortschritt verkauft.
    effect: skill.effect || skill.description || skill.summary || null,
    lastUsed: skill.lastUsedAt || skill.lastActivatedAt || null,
    secret: Boolean(skill.isSecretPower),
  }))
}

function providerStatus(agents, role) {
  const list = Array.isArray(agents) ? agents : []
  const key = canonicalRole(role)
  const own = list.find((agent) => canonicalRole(agent.role) === key) || null
  const model = own?.model || own?.status?.model || null
  const provider = own?.provider || own?.status?.provider || null
  return {
    agentId: own?.id || null,
    owner: own?.owner || null,
    team: own?.team || own?.status?.team || null,
    model,
    provider,
    // Nur Status, nie Schluesselwerte: die Runtime liefert hier keine Keys.
    label: model || provider ? [provider, model].filter(Boolean).join(' · ') : 'nicht gemeldet',
  }
}

// Beziehungen nur aus gemeldeten Feldern: Team (Gilde) der eigenen Instanz,
// der Owner als Rohwert der Runtime und die übrigen Figuren desselben Teams.
// Erfundene Rang-/Rivalitaetsdaten stehen hier nie; fehlt das Team, bleibt
// die Abteilung ehrlich leer ("unbekannt").
function relationsFor(agents, role, team) {
  const list = Array.isArray(agents) ? agents : []
  const key = canonicalRole(role)
  if (!team) return { team: null, owner: null, teammates: [] }
  const own = list.find((agent) => canonicalRole(agent.role) === key) || null
  const teammates = []
  const seen = new Set([nameFor(role)])
  for (const agent of list) {
    const agentTeam = agent.team || agent.status?.team || null
    if (agentTeam !== team) continue
    const name = nameFor(agent.role)
    if (seen.has(name)) continue
    seen.add(name)
    teammates.push({ role: agent.role, name, state: agent.state || agent.status?.state || null })
  }
  return { team, owner: own?.owner || null, teammates: teammates.slice(0, 12) }
}

// Offen heisst: die Runtime nimmt Nachrichten an. Ein fertiger oder
// gescheiterter Auftrag ist terminal; eine Nachricht dort kommt nie an.
const OPEN = new Set(['queued', 'waiting', 'claimed', 'running', 'blocked'])
export const jobAcceptsMessages = (job) => Boolean(job && OPEN.has(String(job.state)))

export function buildAgentCard({ role, jobs = [], progression = null, agents = [] } = {}) {
  const key = canonicalRole(role)
  const job = jobForRole(role, jobs)
  const open = jobAcceptsMessages(job)
  const group = job ? jobGroup(job.state) : 'idle'
  const entry = progression?.roles?.[key] || progression?.roles?.[role] || null
  const level = entry?.level ?? null
  const xp = entry?.xp ?? null
  const next = entry?.nextThreshold ?? null
  const provider = providerStatus(agents, role)
  const marks = PORTRAIT_MARKS[ROLE_PORTRAIT[key] || key] || PORTRAIT_MARKS[key] || null
  const story = arcFor(key, roleIdentity(role), marks)
  return {
    role,
    canonicalRole: key,
    personaId: key,
    specialization: entry?.skillPool?.specialization || null,
    stats: entry?.stats ? {
      cleanJobs: entry.stats.cleanJobs ?? null,
      failedExperiences: entry.stats.failedExperiences ?? null,
      delegations: entry.stats.delegations ?? null,
      warnJobs: entry.stats.warnJobs ?? null,
      pingsAnswered: entry.stats.pingsAnswered ?? null,
    } : null,
    name: nameFor(role),
    accent: accentFor(role),
    guild: provider.team,
    team: provider.team,
    level,
    xp,
    next,
    progress: level !== null && next !== null && next > 0 && xp !== null ? Math.min(100, Math.round((xp / next) * 100)) : null,
    skills: skillsFor(progression, role),
    state: { group, word: STATE_WORD[group] || STATE_WORD.sonstig, symbol: STATE_SYMBOL[group] || '·', raw: job?.state || null },
    job: job ? { id: job.id, state: job.state, task: String(job.task || ''), priority: job.priority ?? null } : null,
    provider,
    lore: loreFor(role),
    gallery: galleryFor(role),
    // Charakterbogen: Erzähltext, sichtbar getrennt von Messwerten.
    story,
    // Ganzkörper nur, wenn der Store ein Cutout hat. Sonst Silhouette.
    fullBody: hasFigureArt(role) || hasCutArt(role) ? figureSrc(role, group === 'idle' ? 'idle' : group) : null,
    // Schreiben geht nur ueber einen echten Auftrag: ohne Auftrag gibt es
    // keinen Kanal, und die Karte sagt das, statt eine Nachricht zu schlucken.
    open,
    canWrite: open,
    writeBlockedReason: open
      ? null
      : job?.id
        ? 'Der Auftrag ' + job.id + ' ist ' + job.state + '; die Runtime nimmt dorthin keine Nachricht mehr an.'
        : 'Kein Auftrag fuer ' + nameFor(role) + '. Ohne offenen Auftrag nimmt die Runtime keine Nachricht an; der Chat legt einen an.',
    evidence: entry?.history ? entry.history.slice(-3).map((row) => ({
      at: row.createdAt, category: row.category, reason: row.reason, xp: row.xpDelta,
    })) : [],
    // Voller Verlauf (neueste zuerst) für den Verlauf-Tab; Evidenz oben bleibt
    // die letzten drei geprüften Ergebnisse wie bisher.
    history: entry?.history ? entry.history.slice().reverse().map((row) => ({
      at: row.createdAt, category: row.category, reason: row.reason, xp: row.xpDelta,
    })) : [],
    relations: relationsFor(agents, role, provider.team),
    milestones: Array.isArray(entry?.milestones) ? entry.milestones : [],
  }
}

// Verlauf je Figur: gespeichert im Browser, ueberlebt Neustart. Reine
// Speicherfunktion ohne Netz, damit die Karte sie testen kann.
export const historyKey = (role) => 'factory.ui.agentchat.' + canonicalRole(role)

export function readHistory(storage, role) {
  try {
    const raw = storage?.getItem(historyKey(role))
    const rows = raw ? JSON.parse(raw) : []
    return Array.isArray(rows) ? rows.slice(-60) : []
  } catch {
    return []
  }
}

export function writeHistory(storage, role, rows) {
  try {
    storage?.setItem(historyKey(role), JSON.stringify((rows || []).slice(-60)))
    return true
  } catch {
    return false
  }
}
