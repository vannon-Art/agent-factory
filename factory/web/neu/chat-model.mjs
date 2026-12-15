// Chat-Sicht: baut aus echten Laufzeitdaten die Nachrichtenliste. Keine
// erfundenen Sätze: jede Nachricht hat einen Beleg (Job-Feld, Impuls, Fehler).
// Unbekanntes bleibt unbekannt und wird als solches benannt.
import { jobGroup, stateLabel } from './api.js'
import { nameFor } from '/ui/cast.js'

const cut = (value, max = 160) => {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim()
  return text.length > max ? text.slice(0, max - 1) + '…' : text
}

// Eine Rueckfrage statt eines Auftrags: zu kurz, um daraus Arbeit zu machen.
export function needsQuestion(text) {
  const value = String(text || '').trim()
  return value.length < 12
}

// Was meint der Nutzer? Freigabe, Korrektur, Abbruch oder neuer Auftrag.
// Der wartende Job ist das Ziel einer Antwort; sonst entsteht ein Auftrag.
export function planIntent(text, jobs = []) {
  const value = String(text || '').trim()
  const waiting = jobs.find((job) => String(job.state) === 'waiting')
  const lower = value.toLowerCase()
  if (/(^|\s)(abbrechen|abbrich|stopp|stop|cancel)(\s|$)/.test(lower)) {
    const running = jobs.find((job) => jobGroup(job.state) === 'laeuft') || waiting
    return { kind: 'cancel', jobId: running?.id || null, text: value }
  }
  if (waiting && !/^(neu|neuer auftrag|auftrag:)/.test(lower)) {
    return { kind: 'reply', jobId: waiting.id, text: value }
  }
  return { kind: 'command', jobId: null, text: value }
}

// Rolle aus dem Text? Ohne Modell geraten wir nicht: die Rolle kommt aus der
// Auswahl im Chat oder bleibt bei "editor" (die Standard-Rolle der Runtime).
export function roleFromHint(text, fallback = 'editor') {
  const lower = String(text || '').toLowerCase()
  const table = [
    [/(test|prüf|pruef)/, 'test-agent'],
    [/(recherch|such|finde)/, 'code-searcher'],
    [/(review|gegenprüf|gegenpruef)/, 'crosscheck'],
    [/(doku|text|schreib)/, 'editor'],
    [/(plan|denk|überleg|ueberleg)/, 'thinker'],
    [/(härt|haert|sicher)/, 'harden'],
  ]
  const hit = table.find(([pattern]) => pattern.test(lower))
  return hit ? hit[1] : fallback
}

// Nachrichtenliste: Auftrag angenommen, gestartet, Teilschritt, blockiert,
// fertig, gescheitert. `details` sind Job-Akten (Vertrag/Ergebnis) je Job-ID.
export function buildMessages({ jobs = [], details = {}, impulses = [], escalations = [], userMessages = [] }) {
  const rows = []
  for (const entry of userMessages) {
    // Direkt-Chat aus der Charakter-Karte landet im selben Verlauf. Der
    // Adressat steht davor, damit vor dem Lesen klar ist, an wen es ging.
    rows.push({
      key: 'u-' + entry.id, at: entry.at, who: entry.to ? 'Du → ' + nameFor(entry.to) : 'Du',
      mine: true, tone: 'info', text: entry.text,
      foot: entry.to ? 'Direkt an ' + nameFor(entry.to) + ' · gleicher Verlauf wie die Karte' : null,
    })
  }
  for (const job of jobs) {
    const name = nameFor(job.role)
    const task = cut(job.task, 150)
    rows.push({
      key: 'accept-' + job.id, at: job.createdAt, who: name, role: job.role, tone: 'info',
      text: 'Angenommen: ' + task,
      foot: 'Priorität ' + (job.priority ?? 0),
    })
    if (job.startedAt) {
      rows.push({ key: 'start-' + job.id, at: job.startedAt, who: name, role: job.role, tone: 'run', text: 'Arbeit gestartet.' })
    }
    const group = jobGroup(job.state)
    if (group === 'wartet' && String(job.state) === 'waiting') {
      rows.push({ key: 'ask-' + job.id, at: job.finishedAt || job.createdAt, who: name, role: job.role, tone: 'wait', text: 'Wartet auf deine Antwort. Antworte im Chat, dann läuft es weiter.' })
    }
    if (group === 'fertig') {
      const detail = details[job.id]
      const contract = detail?.contract || null
      const summary = contract?.summary || detail?.resultPreview || null
      const belege = Array.isArray(contract?.evidence) ? contract.evidence.length : null
      rows.push({
        key: 'done-' + job.id, at: job.finishedAt || job.createdAt, who: name, role: job.role, tone: 'ok',
        text: summary ? 'Fertig: ' + cut(summary, 220) : 'Fertig. Zusammenfassung liegt nicht vor.',
        foot: belege === null ? 'Belege: unbekannt' : 'Belege: ' + belege + (contract?.status ? ' · Vertrag ' + contract.status : ''),
      })
    }
    if (group === 'blockiert' || group === 'fehler') {
      const reason = job.error || details[job.id]?.contractError || (job.exit === null || job.exit === undefined ? null : 'Exit ' + job.exit)
      rows.push({
        key: 'bad-' + job.id, at: job.finishedAt || job.createdAt, who: name, role: job.role,
        tone: group === 'blockiert' ? 'wait' : 'bad',
        text: (group === 'blockiert' ? 'Blockiert: ' : 'Gescheitert: ') + (reason ? cut(reason, 200) : 'Grund nicht gemeldet.'),
        foot: group === 'blockiert' ? 'Wartet auf eine Entscheidung.' : 'Kein Erfolg — nicht als fertig gezählt.',
      })
    }
  }
  for (const impulse of impulses) {
    rows.push({
      key: 'imp-' + impulse.id, at: impulse.createdAt, who: nameFor(impulse.role), role: impulse.role, tone: 'xp',
      text: cut(impulse.summary, 200),
      foot: 'Fähigkeit · ' + (impulse.domainLabel || impulse.domain || 'Bereich unbekannt'),
    })
  }
  for (const escalation of escalations) {
    rows.push({
      key: 'esc-' + escalation.id, at: escalation.createdAt || escalation.at, who: 'Wache', tone: 'wait',
      text: 'Braucht eine Entscheidung: ' + cut(escalation.cause || escalation.reason || 'Grund nicht gemeldet.', 200),
    })
  }
  return rows
    .filter((row) => row.at || row.key.startsWith('u-'))
    .sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')))
    .slice(-80)
}

// Kopfzeile: eine Zeile Wahrheit über die Lage, ohne Rohzustände.
export function situationLine(status) {
  if (!status) return 'Lage unbekannt'
  const running = (status.runningJobs || []).length
  const waiting = (status.waitingJobs || []).length + (Number(status.queue) || 0)
  const blocked = Number(status.blockedJobs) || 0
  const parts = []
  parts.push(running ? `${running} in Arbeit` : 'niemand arbeitet')
  parts.push(waiting ? `${waiting} wartend` : 'nichts wartet')
  if (blocked) parts.push(`${blocked} blockiert`)
  return parts.join(' · ')
}

export const stateWord = stateLabel
