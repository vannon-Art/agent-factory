// Werkbericht am Ende eines Jobs.
//
// Der Bericht ist bewusst kein zweiter LLM-Aufruf: Contract, Ergebnis,
// Evidenz und Laufzeit liegen bereits vor. Die Redaktion setzt daraus einen
// lesbaren Text zusammen. Die Stimme kommt von dem Agenten, der den Lauf
// verantwortet – nicht von einem Stil-Regler.
// Diese Datei ist frei von React und DOM, damit `test:l4` sie ohne Browser
// pruefen kann.
import { accentFor, aliasesFor, canonicalRole, nameFor, portraitSrc, roleIdentity, toneForReport } from '/ui/cast.js'

export const REPORT_ARCHIVE_KEY = 'factory.jobReports.v1'
export const REPORT_SETTINGS_KEY = 'factory.jobReportSettings.v1'
export const MAX_REPORT_ARCHIVE = 24

export const DEFAULT_REPORT_SETTINGS = Object.freeze({
  tone: 'sachlich',
  note: '',
  sound: true,
})

// Die fünf Hauptagenten. Jeder hat einen anderen Blick auf dasselbe Projekt:
// Shinon ordnet, Vannon prüft und liefert, Lhytaria schneidet und liest nach,
// Lillith zweifelt, Jenova prüft den Beleg. Layout, Stimme und Schwerpunkt
// sind absichtlich nicht austauschbar. Name, Perspektive, Porträt und Ton
// kommen aus `roleIdentity()` in cast.js — dieselbe Quelle wie Chat und Bühne.
// Die Profile halten nur noch Layout und Prosa.
function castProfile(role) {
  const identity = roleIdentity(role)
  return {
    name: identity.name,
    perspective: identity.perspective || identity.name,
    portraitRole: identity.canonicalRole,
    tone: toneForReport(role),
  }
}

export const AGENT_REPORT_PROFILES = Object.freeze({
  orchestrator: Object.freeze({
    id: 'orchestrator', role: 'orchestrator',
    roleTitle: 'Die Orchestratorin',
    ...castProfile('orchestrator'),
    aliases: aliasesFor('orchestrator'),
    aspect: 'Lage und Entscheidung', priority: 'Zusammenhang vor Tempo',
    layout: 'lageplan', voice: 'bestimmt, knapp, ordnend',
    kicker: 'Lageplan', paperLabel: 'Lagebericht', stamp: 'Faden gehalten',
    resultTitle: 'Die Lage', focusTitle: 'Der nächste Zug',
    image: 'die Halle, in der alle Fäden zusammenlaufen',
    intro: (name, task) => `${name} steht in der Halle und hält die Fäden zusammen: \u201e${task}\u201c ist durch, und der nächste Zug wird aus der Lage heraus bestimmt, nicht aus dem Kalender.`,
    interim: (name) => `${name} hält den Faden in der Halle, auch wenn der Kontext an einer Stelle gekürzt wurde.`,
    interimFocus: ({ reasons }) => reasons.includes('decision')
      ? 'Eine Entscheidung ist gefallen, und sie trägt den nächsten Zug. Was sie kostet, wird erst sichtbar, wenn die Delegation sie wirklich umsetzt.'
      : reasons.includes('hindrance')
        ? 'Ein Hindernis steht im Weg, und es hilft nichts, so zu tun, als wäre die Halle frei. Der Schnitt gehört hierher, nicht ans Ende.'
        : 'Die Lage hat sich bewegt, und ich lege den nächsten Schritt offen auf den Tisch, statt ihn im Hintergrund zu verschieben.',
    focus: ({ status, acceptance, issues }) => {
      if (status === 'failed' || status === 'blocked') return 'Der Lauf ist nicht durchgekommen. Die Akte nennt den Status; die Entscheidung bleibt beim Team.'
      if (!acceptance) return 'Eine Abnahme steht nicht in der Akte. Das ist keine Kleinigkeit: ohne sie ist „fertig“ nur ein Wort.'
      return `Die Abnahme ist notiert: ${acceptance}${issues.length ? ' Offene Punkte bleiben trotzdem auf dem Tisch.' : ''}`
    },
  }),
  main: Object.freeze({
    id: 'main', role: 'main',
    roleTitle: 'Der Solo Developer',
    ...castProfile('main'),
    aliases: aliasesFor('main'),
    aspect: 'Vertrag und Werkbank', priority: 'Prüfen, freigeben, liefern',
    layout: 'werkbank', voice: 'handwerklich, direkt, knapp',
    kicker: 'Werkbank', paperLabel: 'Werkbankzettel', stamp: 'Geliefert',
    resultTitle: 'Was auf der Bank liegt', focusTitle: 'Der nächste Handgriff',
    image: 'die Werkbank mit dem Prüfstand daneben',
    intro: (name, task) => `${name} legt es auf die Werkbank: \u201e${task}\u201c ist geprüft, aber noch nicht automatisch abgenommen. Was auf der Bank liegt, wird nicht schöngeredet.`,
    interim: (name) => `${name} hat auf der Werkbank Platz gemacht, damit die Arbeit weitergehen kann.`,
    interimFocus: ({ reasons }) => reasons.includes('failed_check')
      ? 'Am Prüfstand ist etwas gekippt, und das muss man nicht erklären, man muss es beheben. Ich halte den Fehler offen, bis er weg ist.'
      : reasons.includes('acceptance')
        ? 'Die Abnahme ist erreicht, und sie zählt nur, weil ein Beleg darunter steht. Ohne den wäre das Stück nur behauptet.'
        : 'Der Kontext ist kürzer geworden, die Arbeit nicht. Was auf der Bank bleibt, muss den nächsten Handgriff tragen.',
    focus: ({ evidence, issues, status, acceptance }) => {
      if (status === 'failed' || status === 'blocked') return 'Die Lieferung ist nicht rausgegangen. Kein schöner Abschluss, aber ein ehrlicher.'
      if (!acceptance) return 'Keine Abnahme in der Akte. Dann ist das hier eine Bank, kein Versand.'
      if (!evidence.length) return 'Es gibt keinen Beleg im Contract. Die Lieferung steht, der Beweis fehlt.'
      return `Was auf der Bank liegt, hat einen Beleg darunter. ${issues.length ? 'Offene Punkte bleiben liegen und werden nicht weggeredet.' : 'Kein offener Punkt liegt daneben.'}`
    },
  }),
  editor: Object.freeze({
    id: 'editor', role: 'editor',
    roleTitle: 'Die Edit-Expertin',
    ...castProfile('editor'),
    aliases: aliasesFor('editor'),
    aspect: 'Änderung und Nachprüfung', priority: 'Nachlesen vor Behaupten',
    layout: 'uhrwerk', voice: 'bestimmt, trocken, gemessen',
    kicker: 'Uhrwerk', paperLabel: 'Messblatt', stamp: 'Nachgelesen',
    resultTitle: 'Der Schnitt', focusTitle: 'Die Naht',
    image: 'das Uhrwerk mit der Naht, die nachgelesen wird',
    intro: (name, task) => `${name} hat den Schnitt gesetzt: „${task}“. Die Naht ist nachgelesen.`,
    interim: (name) => `${name} hat die Naht nachgeschnitten, damit der Stoff wieder sauber liegt.`,
    interimFocus: ({ reasons }) => reasons.includes('finding')
      ? 'Ein neuer Befund hat den Schnitt verändert. Ich schreibe ihn so auf, dass man ihn nachmessen kann, statt ihn zu behaupten.'
      : 'Die Form ist kürzer geworden. Ob der Inhalt trägt, entscheidet der nächste Lauf, nicht diese Zusammenfassung.',
    focus: ({ acceptance, evidence }) => {
      if (!acceptance) return 'Die Abnahme fehlt. Ohne sie bleibt die Änderung eine Behauptung mit guter Typografie.'
      return `Die Abnahme lautet: ${acceptance}${evidence.length ? ' Die Belege stehen darunter, nicht im Kleingedruckten.' : ''}`
    },
  }),
  'evil-twin': Object.freeze({
    id: 'evil-twin', role: 'evil-twin',
    roleTitle: 'The Evil Rein',
    ...castProfile('evil-twin'),
    aliases: aliasesFor('evil-twin'),
    aspect: 'Risiko und Gegenbeleg', priority: 'Gegenposition vor Ergebnis',
    layout: 'revue', voice: 'schneidend, trocken, präzise',
    kicker: 'Rote Revision', paperLabel: 'Revisionszettel', stamp: 'Zerlegt',
    resultTitle: 'Der Einwand', focusTitle: 'Was brechen kann',
    image: 'der Prüfstand, auf dem jede Behauptung zuerst bricht',
    intro: (name, task) => `${name} hat den Entwurf noch einmal auf den Tisch gelegt: „${task}“ ist durch, aber nicht ungeprüft.`,
    interim: (name) => `${name} hat den Zwischenstand auf dem Prüfstand zerlegt, statt ihn abzunicken.`,
    interimFocus: ({ reasons }) => reasons.includes('hindrance')
      ? 'Hier steht das Hindernis, und ich verwerfe die bequeme Richtung. Wer jetzt einfach weitermacht, baut über den Riss hinweg.'
      : reasons.includes('failed_check')
        ? 'Die Prüfung ist gekippt. Das ist kein Schönheitsfehler am Rand, das ist der Punkt, an dem die Behauptung fallen muss.'
        : 'Eine Verdichtung ist kein Beweis. Sie kann Belege verlieren, wenn niemand sie nachliest, also lese ich nach.',
    focus: ({ issues }) => {
      if (!issues.length) return 'Kein belegter Einwand im Contract. Das ist kein Freispruch; es heißt nur, dass niemand einen Gegenbeleg eingetragen hat.'
      return `Der Einwand steht: ${issues.slice(0, 3).join(' · ')}.`
    },
  }),
  crosscheck: Object.freeze({
    id: 'crosscheck', role: 'crosscheck',
    roleTitle: 'Die Zeugin mit zwei Blicken',
    ...castProfile('crosscheck'),
    aliases: aliasesFor('crosscheck'),
    aspect: 'Beleg und Gegenprobe', priority: 'Beweis vor Behauptung',
    layout: 'pruefblatt', voice: 'misstrauisch, doppelspurig, prüfend',
    kicker: 'Prüfblatt', paperLabel: 'Prüfblatt', stamp: 'Gegengeprüft',
    resultTitle: 'Befund', focusTitle: 'Gegenprobe',
    image: 'der Zeugenstand mit zwei Spuren, die nebeneinander liegen',
    intro: (name, task) => `${name} hat zwei Spuren gegengeprüft: „${task}“ ist beendet, der Befund liegt vor.`,
    interim: (name) => `${name} hat im Zeugenstand abgeglichen, was die Verdichtung behauptet und was die Belege hergeben.`,
    interimFocus: ({ reasons }) => reasons.includes('acceptance')
      ? 'Die Abnahme steht im Protokoll, weil ein Beleg darunter liegt. Was ohne Beleg wäre, würde ich anzweifeln, und sei es noch so plausibel.'
      : 'Was nicht unter dem Befund steht, ist nicht belegt. Zwei Aussagen sind noch kein Beweis, auch wenn sie gleich klingen.',
    focus: ({ evidence, acceptance, issues }) => {
      const base = evidence.length
        ? 'Unter dem Befund liegt ein Beleg, und das ist die ganze Stärke dieser Spur.'
        : 'Kein Beleg liegt darunter. Damit ist der Befund nicht gedeckt, so sauber er auch formuliert ist.'
      return `${base}${acceptance ? ` Die Abnahme lautet, dass ${acceptance}` : ' Eine Abnahme fehlt, und sie fehlt nicht aus Versehen.'}${issues.length ? ' Offene Hinweise stehen noch im Protokoll und werden nicht still gestrichen.' : ''}`
    },
  }),
})

export const MAIN_REPORT_PROFILES = Object.freeze(Object.values(AGENT_REPORT_PROFILES))

// Nur die fünf Kernstimmen schreiben Berichte. Rollen ausserhalb des Kerns
// werden auf die naechstliegende Kernstimme abgebildet, statt eine sechste
// Stimme zu erfinden.
const FALLBACK_VOICE = Object.freeze({
  'department-manager': 'orchestrator',
  'team-lead': 'orchestrator',
  thinker: 'editor',
  atomizer: 'main',
  'static-analyst': 'main',
  'test-agent': 'crosscheck',
  'art-director': 'editor',
  runner: 'main',
  agent: 'main',
})

function fallbackProfileFor(role) {
  const key = String(role || '').toLowerCase()
  const voice = FALLBACK_VOICE[key] || 'main'
  return AGENT_REPORT_PROFILES[voice]
}

const STATUS_WORDS = Object.freeze({
  complete: 'abgeschlossen',
  done: 'abgeschlossen',
  blocked: 'blockiert',
  failed: 'fehlgeschlagen',
  error: 'fehlgeschlagen',
  cancelled: 'abgebrochen',
  canceled: 'abgebrochen',
  invalid_contract: 'Regel verletzt',
  complete_with_warnings: 'abgeschlossen, mit Hinweisen',
})

export function agentProfileFor(role) {
  const canonical = canonicalRole(role)
  if (AGENT_REPORT_PROFILES[canonical]) return AGENT_REPORT_PROFILES[canonical]
  const key = String(role || '').toLowerCase()
  if (AGENT_REPORT_PROFILES[key]) return AGENT_REPORT_PROFILES[key]
  for (const profile of MAIN_REPORT_PROFILES) {
    if (Array.isArray(profile.aliases) && profile.aliases.includes(key)) return profile
  }
  return fallbackProfileFor(role)
}

// Die fuenf Stimmen in Cast-Reihenfolge. Kein sechster Name, kein Menue.
export const REPORT_VOICES = Object.freeze(
  MAIN_REPORT_PROFILES.map((profile) => profile.id),
)

function reportStamp(profile, job, status, acceptance) {
  if (profile.id === 'main') {
    if (status === 'failed' || status === 'blocked' || status === 'cancelled') return 'Nicht abgenommen'
    return acceptance ? 'Geliefert' : 'Nicht abgenommen'
  }
  return profile.stamp
}

export function normalizeReportSettings(input = {}) {
  const tones = new Set(['sachlich', 'knapp', 'warm', 'sarkastisch'])
  return {
    // `tone` bleibt im gespeicherten Vertrag, wird aber beim Bauen von der
    // Stimme des Agenten ueberschrieben. `structure` aus alten Einstellungen
    // wird gelesen und ignoriert: es gibt keine Auswahl mehr.
    tone: tones.has(input.tone) ? input.tone : DEFAULT_REPORT_SETTINGS.tone,
    note: String(input.note || '').replace(/\s+/g, ' ').trim().slice(0, 320),
    sound: input.sound === undefined ? DEFAULT_REPORT_SETTINGS.sound : Boolean(input.sound),
  }
}

export function parseContract(job = {}) {
  const raw = job.contract
  if (!raw) return {}
  if (typeof raw === 'object') return raw
  const text = String(raw)
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) return {}
  try {
    const parsed = JSON.parse(text.slice(start, end + 1))
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

export function reportStatus(job = {}) {
  const state = String(job.state || job.status || '').toLowerCase()
  if (state === 'blocked') return 'blocked'
  if (state === 'cancelled' || state === 'canceled') return 'cancelled'
  if (state === 'failed' || state === 'error' || state === 'invalid_contract') return 'failed'
  if (state === 'complete' || state === 'done' || state === 'complete_with_warnings') return 'complete'
  const exit = Number(job.exit)
  if (Number.isFinite(exit) && exit > 0) return 'failed'
  return state || 'complete'
}

export function reportStatusLabel(job = {}) {
  const status = reportStatus(job)
  return STATUS_WORDS[status] || status || 'unbekannt'
}

export function reportStatusTone(job = {}) {
  const status = reportStatus(job)
  if (status === 'failed' || status === 'blocked' || status === 'cancelled') return 'bad'
  if (String(job.state || job.status || '').toLowerCase() === 'complete_with_warnings') return 'warn'
  return 'ok'
}

function cleanMarkdown(text) {
  return String(text || '')
    .replace(/\\n/g, '\n')
    .replace(/(^|\n)\s*CONTRACT\s*:[\s\S]*$/i, ' ')
    .replace(/^```[a-z0-9_-]*\s*$/gim, '')
    .replace(/```/g, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*•]\s+/gm, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function cutAtSentence(text, max) {
  const clean = String(text || '').trim()
  if (clean.length <= max) return clean
  const slice = clean.slice(0, max)
  const stop = Math.max(
    slice.lastIndexOf('. '),
    slice.lastIndexOf('! '),
    slice.lastIndexOf('? '),
    slice.lastIndexOf('; '),
    slice.lastIndexOf('\n'),
  )
  const cut = stop >= Math.floor(max * 0.45) ? slice.slice(0, stop + 1) : slice.replace(/\s+\S*$/, '')
  return cut.trim() + ' …'
}

export function cleanProse(value, max = 900) {
  return cutAtSentence(cleanMarkdown(value).replace(/\s+/g, ' '), max)
}

// Berichte zeigen keine Codeteile, Dateipfade oder Zähler. Was nur aus
// Pfad, Zeilennummer oder Ziffern besteht, fällt heraus; was sonst als
// Satz steht, bleibt als Satz stehen.
const PATH_TOKEN = /(?:[A-Za-z0-9_.-]+\/)+[A-Za-z0-9_.-]+(?:\.\w+)?(?::\d+)?/g
const BOOKKEEPING_LINE = /KONTEXT VERDICHTET|aeltere Nachricht\(en\)|ältere Nachrichten|zusammengefasst\s*\(|Tool-Ergebnis|Assistant-Antwort|\b\d[\d.,]*\s*(?:kB|B|Bytes?)\b|evidence-sieve|tail-window|contract-anchor|insight-report/i

function stripCodeTokens(text) {
  return String(text || '')
    .replace(/`[^`]*`/g, ' ')
    .replace(PATH_TOKEN, ' ')
    .replace(/\b[a-zA-Z_][\w]*\(/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function proseLine(text) {
  const clean = stripCodeTokens(cleanProse(text, 260))
  if (!clean || BOOKKEEPING_LINE.test(clean)) return ''
  if (clean.length < 12) return ''
  // reine Zahlen-/Symbolzeilen sind keine Aussage
  if (!/[A-Za-zÄÖÜäöüß]{4,}/.test(clean)) return ''
  return sentence(clean)
}

function substanceText(compression = {}) {
  const lines = [
    ...(Array.isArray(compression.substanceLines) ? compression.substanceLines : []),
    ...(Array.isArray(compression.evidence) ? compression.evidence : []),
  ]
  const out = []
  for (const line of lines) {
    const p = proseLine(line)
    if (!p) continue
    // Nahezu gleiche Saetze (substanceLines + evidence) nur einmal zeigen.
    const key = p.slice(0, 60)
    if (out.some((prev) => prev.startsWith(key) || p.startsWith(prev.slice(0, 60)))) continue
    out.push(p)
    if (out.length >= 4) break
  }
  if (out.length) return out.join(' ')
  // Kein belegter Satz im Verdichteten: ehrlich schweigen, statt Zähler zu zeigen.
  return 'Im Verdichteten liegt kein belegter Satz, der einen Bericht tragen würde. Der Lauf geht weiter, und was wichtig wurde, wird an seinem Ort berichtet.'
}

function sentence(value) {
  const text = String(value || '').trim()
  if (!text) return ''
  const upper = text.replace(/^([a-zäöüß])/, (char) => char.toUpperCase())
  return /[.!?…:]$/.test(upper) ? upper : upper + '.'
}

function shortTask(value, max = 68) {
  const text = cleanMarkdown(value).replace(/\s+/g, ' ').trim()
  if (!text) return 'Auftrag'
  return text.length > max ? text.slice(0, max - 1).replace(/\s+\S*$/, '') + '…' : text
}

export function reportSummary(job = {}) {
  const contract = parseContract(job)
  const candidates = [
    contract.summary,
    contract.board?.summary,
    job.summary,
    job.resultPreview,
    job.result,
    job.error,
  ]
  for (const candidate of candidates) {
    const text = cleanProse(candidate, 720)
    if (text && !/^\{/.test(text)) return text
  }
  return reportStatus(job) === 'complete'
    ? 'Der Lauf ist beendet. Ein ausformuliertes Ergebnis liegt nicht vor.'
    : `Der Lauf wurde mit dem Status „${reportStatusLabel(job)}“ beendet. Ein Ergebnisbericht liegt nicht vor.`
}

export function reportTitle(job = {}) {
  if (job.compression) {
    const profile = agentProfileFor(job.role)
    return `Zwischenbericht von ${profile.name}`
  }
  return shortTask(job.task || job.title || 'Auftrag ohne Titel')
}

export function reportDuration(job = {}) {
  const start = Date.parse(job.startedAt || job.createdAt || '')
  const end = Date.parse(job.finishedAt || '')
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return 'nicht erfasst'
  const total = Math.round((end - start) / 1000)
  if (total < 60) return `${total} s`
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  if (minutes < 60) return `${minutes}:${String(seconds).padStart(2, '0')} min`
  const hours = Math.floor(minutes / 60)
  return `${hours} h ${String(minutes % 60).padStart(2, '0')} min`
}

function compressionFacts() {
  // Byte-Bilanz, Ebene und Methode sind Buchhaltung (`context_compressions`).
  // Sie gehören nicht als Überschrift in einen Bericht.
  return []
}

function interimStamp(reasons = []) {
  if (reasons.includes('failed_check')) return 'Prüfung gekippt'
  if (reasons.includes('hindrance')) return 'Hindernis erkannt'
  if (reasons.includes('acceptance')) return 'Abnahme erreicht'
  if (reasons.includes('decision')) return 'Entscheidung gefallen'
  if (reasons.includes('finding')) return 'Neuer Befund'
  return 'Im Lauf geprüft'
}

function reportFacts(job = {}) {
  if (job.compression) return compressionFacts(job)
  const contract = parseContract(job)
  const facts = [
    { label: 'Status', value: reportStatusLabel(job) },
    { label: 'Dauer', value: reportDuration(job) },
  ]
  if (job.finishedAt) {
    const date = new Date(job.finishedAt)
    if (!Number.isNaN(date.getTime())) {
      facts.push({ label: 'Beendet', value: date.toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }) })
    }
  }
  if (contract.acceptance) facts.push({ label: 'Abnahme', value: cleanProse(contract.acceptance, 180) })
  return facts
}

function reportEvidence(job = {}) {
  if (job.compression) {
    const listed = Array.isArray(job.compression.substanceLines) ? job.compression.substanceLines : []
    const rawListed = Array.isArray(job.compression.evidence) ? job.compression.evidence : []
    return [...listed, ...rawListed]
      .map((item) => proseLine(item))
      .filter((item, index, all) => item && !all.slice(0, index).some((prev) => (
        prev === item || prev.startsWith(item) || item.startsWith(prev)
      )))
      .slice(0, 7)
  }
  const contract = parseContract(job)
  const list = []
  const add = (value) => {
    const text = proseLine(value)
    if (text && !list.includes(text)) list.push(text)
  }
  for (const item of Array.isArray(contract.evidence) ? contract.evidence : []) add(item)
  for (const item of Array.isArray(contract.board?.checked) ? contract.board.checked : []) add('geprüft: ' + item)
  for (const item of Array.isArray(contract.board?.knownIssues) ? contract.board.knownIssues : []) add('Hinweis: ' + item)
  for (const item of Array.isArray(contract.board?.openTasks) ? contract.board.openTasks : []) add('offen: ' + item)
  return list.slice(0, 7)
}

function reportIssues(job = {}) {
  const contract = parseContract(job)
  return [
    ...(Array.isArray(contract.board?.knownIssues) ? contract.board.knownIssues : []),
    ...(Array.isArray(contract.board?.openTasks) ? contract.board.openTasks : []),
  ].map((item) => cleanProse(item, 160)).filter(Boolean)
}

function profileOrder(profile, settings, sections) {
  // Eine feste Fassung, vom Berichterstatter geschrieben. Keine Auswahl,
  // keine austauschbaren Gerippe. Beim Zwischenbericht steht die Substanz
  // bereits im Verlauf; ein zweiter Beleg-Abschnitt würde sie wiederholen.
  const { result, evidence, note, interim } = sections
  return [
    interim ? { id: 'verlauf', title: profile.resultTitle, body: sections.digest } : result,
    { id: `fokus-${profile.id}`, title: profile.focusTitle, body: sections.focus },
    interim ? null : evidence,
    note,
  ].filter(Boolean)
}

export function buildJobReport(job = {}, settingsInput = {}) {
  const profile = agentProfileFor(job.role)
  const inputSettings = normalizeReportSettings(settingsInput)
  // Die Stimme ist kein Regler und keine Auswahl: der Agent, der den Lauf
  // verantwortet, schreibt. Alte Structure-Einstellungen werden ignoriert.
  const settings = { ...inputSettings, tone: profile.tone }
  const compression = job.compression || null
  const interim = Boolean(compression)
  const task = shortTask(job.task)
  const summary = reportSummary(job)
  const status = interim ? 'running' : reportStatus(job)
  const toneValue = interim ? 'info' : reportStatusTone(job)
  const contract = parseContract(job)
  const evidence = reportEvidence(job)
  const issues = reportIssues(job)
  const acceptance = cleanProse(contract.acceptance, 180)
  const name = profile.name || nameFor(job.role || 'agent')
  const substanceReasons = interim && Array.isArray(compression.substanceReasons)
    ? compression.substanceReasons : []
  const intro = interim
    ? profile.interim(name)
    : profile.intro(name, task)
  const warning = interim
    ? ''
    : toneValue === 'bad'
      ? ` Der Lauf ist nicht sauber durchgekommen; der Status lautet „${reportStatusLabel(job)}“.`
      : toneValue === 'warn'
        ? ' Der Lauf ist abgeschlossen, aber es gibt offene Hinweise.'
        : ''
  const lead = sentence(`${intro}${warning}`.replace(/\s+/g, ' ').trim())
  const focus = interim
    ? profile.interimFocus({ evidence, compression, summary, reasons: substanceReasons })
    : profile.focus({ status, acceptance, evidence, issues, summary })
  const quote = interim ? sentence(cleanProse(focus, 240)) : sentence(cleanProse(summary, 210))
  const facts = reportFacts(job)
  const resultTitle = profile.resultTitle
  const resultSection = interim ? null : { id: 'ergebnis', title: resultTitle, body: sentence(stripCodeTokens(summary)) }
  const sections = profileOrder(profile, settings, {
    task: sentence(task),
    result: resultSection,
    facts,
    focus: sentence(focus),
    interim,
    digest: interim ? substanceText(compression) : null,
    evidence: evidence.length ? {
      id: 'belege',
      title: 'Was belegt ist',
      body: evidence.join(' '),
    } : null,
    note: inputSettings.note ? { id: 'notiz', title: 'Zusatz aus dem Büro', body: inputSettings.note } : null,
  }).filter(Boolean)

  return {
    jobId: job.id || '',
    compressionId: compression?.id || null,
    kind: interim ? 'compression' : 'job',
    compression,
    role: job.role || 'agent',
    name,
    profileId: profile.id,
    profile,
    layout: profile.layout,
    aspect: profile.aspect,
    priority: profile.priority,
    voice: profile.voice,
    stamp: interim ? interimStamp(substanceReasons) : reportStamp(profile, job, status, acceptance),
    hasSubstance: interim ? compression.hasSubstance === true : false,
    substanceReasons,
    paperLabel: interim ? 'Zwischenbericht' : profile.paperLabel,
    accent: accentFor(job.role || 'agent'),
    roleTitle: profile.roleTitle || profile.aspect,
    perspective: profile.perspective || profile.aspect,
    image: profile.image || '',
    avatarRole: profile.portraitRole || job.role || 'agent',
    portrait: portraitSrc(profile.portraitRole || job.role || 'agent'),
    kicker: profile.kicker,
    title: reportTitle(job),
    substitute: task,
    lead,
    quote,
    status,
    statusLabel: interim ? interimStamp(substanceReasons) : reportStatusLabel(job),
    statusTone: toneValue,
    facts,
    evidence,
    issues,
    note: inputSettings.note,
    settings,
    sections,
    finishedAt: job.finishedAt || null,
    createdAt: job.createdAt || null,
    model: job.model || '',
    job,
  }
}

export function reportToPlainText(report) {
  if (!report) return ''
  const role = [
    `${report.name} · ${report.roleTitle || report.aspect}`,
    report.perspective && report.perspective !== report.roleTitle ? `Blick: ${report.perspective}` : '',
  ].filter(Boolean)
  const lines = [`${report.kicker}: ${report.title}`, ...role, '', report.lead]
  for (const section of report.sections || []) {
    lines.push('', section.title)
    if (section.body) lines.push(section.body)
    for (const bullet of section.bullets || []) lines.push('• ' + bullet)
    for (const fact of section.facts || []) lines.push(`• ${fact.label}: ${fact.value}`)
  }
  if (report.note) lines.push('', 'Zusatz aus dem Büro', report.note)
  return lines.join('\n').trim()
}

// Ein kurzer Dreiklang, kein Alarm. Der Browser darf Autoplay verweigern;
// dann bleibt der Bericht sichtbar und es gibt keinen zweiten Fehler.
export function playReportChime(enabled = true) {
  if (!enabled) return false
  const Ctor = globalThis.AudioContext || globalThis.webkitAudioContext
  if (typeof Ctor !== 'function') return false
  try {
    const ctx = new Ctor()
    const now = ctx.currentTime
    const master = ctx.createGain()
    master.gain.setValueAtTime(0.0001, now)
    master.gain.exponentialRampToValueAtTime(0.11, now + 0.025)
    master.gain.exponentialRampToValueAtTime(0.0001, now + 1.05)
    master.connect(ctx.destination)
    ;[523.25, 659.25, 783.99].forEach((frequency, index) => {
      const oscillator = ctx.createOscillator()
      const gain = ctx.createGain()
      const start = now + index * 0.14
      oscillator.type = 'sine'
      oscillator.frequency.setValueAtTime(frequency, start)
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.exponentialRampToValueAtTime(0.8, start + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.55)
      oscillator.connect(gain)
      gain.connect(master)
      oscillator.start(start)
      oscillator.stop(start + 0.6)
    })
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
    // Aufraeumen beim Schliessen: der Handle ist danach wertlos, der Fehler aendert nichts.
    globalThis.setTimeout?.(() => { try { void ctx.close() } catch {} }, 1600)
    return true
  } catch {
    return false
  }
}

export function reportSettingsFromStorage(storage) {
  try {
    const raw = storage?.getItem?.(REPORT_SETTINGS_KEY)
    return normalizeReportSettings(raw ? JSON.parse(raw) : {})
  } catch {
    return { ...DEFAULT_REPORT_SETTINGS }
  }
}

export function reportArchiveFromStorage(storage) {
  try {
    const raw = storage?.getItem?.(REPORT_ARCHIVE_KEY)
    const list = raw ? JSON.parse(raw) : []
    return Array.isArray(list) ? list.filter((entry) => entry && entry.id).slice(0, MAX_REPORT_ARCHIVE) : []
  } catch {
    return []
  }
}
