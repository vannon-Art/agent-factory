// Berichte in Prosa: distill nimmt alle bisherigen Ergebnisse und schreibt sie
// menschenlesbar, im Ton des schreibenden Agenten; wer schreibt, entscheidet
// der Zeitpunkt (Moment/Auftrag). compact springt ein, wenn zu viel Kontext
// getragen wird. Keine erfundenen Werte, keine Code-Zitate in der Antwort.
export const COMPACT_CONTEXT_CHARS = 12000

export const REPORT_VOICES = Object.freeze({
  orchestrator: Object.freeze({ name: 'Shinon', tone: 'ruhig und fuehrend' }),
  main: Object.freeze({ name: 'Vannon', tone: 'rau und handwerklich' }),
  editor: Object.freeze({ name: 'Lhytaria', tone: 'warm und genau' }),
  'evil-twin': Object.freeze({ name: 'Lillith', tone: 'spitz und herausfordernd' }),
  crosscheck: Object.freeze({ name: 'Jenova', tone: 'sachlich und beobachtend' }),
  distill: Object.freeze({ name: 'Sera', tone: 'erzaehlend und geordnet' }),
  compress: Object.freeze({ name: 'Nia', tone: 'knapp und klar' }),
})
const DEFAULT_VOICE = Object.freeze({ name: 'Die Werkstatt', tone: 'klar und knapp' })

const clean = (value) => (typeof value === 'string' ? value.trim() : '')
const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const clip = (value, max) => (value.length > max ? `${value.slice(0, max - 1)}…` : value)

export function voiceForRole(role) {
  const key = clean(role).toLowerCase()
  const voice = REPORT_VOICES[key] || DEFAULT_VOICE
  return { role: key || 'unbekannt', name: voice.name, tone: voice.tone }
}

// Wer den Bericht schreibt, entscheidet der Zeitpunkt: compact, wenn zu viel
// Kontext getragen wird; distill fuer die Zusammenfassung einer Kette; sonst
// die Rolle des Jobs selbst.
export function reportAuthorFor({ moment = 'job', job = null } = {}) {
  if (moment === 'compact') return 'compress'
  if (moment === 'distill' || moment === 'chain') return 'distill'
  return clean(job?.role) || 'orchestrator'
}

export function compactDue({ promptPlan = null, budgetChars = null, contextChars = 0 } = {}) {
  if (isRecord(promptPlan)) {
    const dropped = Array.isArray(promptPlan.droppedParts) ? promptPlan.droppedParts.length : 0
    const droppedBlocks = Array.isArray(promptPlan.droppedBlocks) ? promptPlan.droppedBlocks.length : 0
    const truncated = Array.isArray(promptPlan.truncatedParts) ? promptPlan.truncatedParts.length : 0
    if (dropped + droppedBlocks + truncated > 0) return true
  }
  const chars = Number.isInteger(contextChars) && contextChars > 0 ? contextChars : 0
  if (Number.isInteger(budgetChars) && budgetChars > 0 && chars > budgetChars) return true
  return chars > COMPACT_CONTEXT_CHARS
}

const ERROR_TEXT = Object.freeze({
  no_key: 'Es fehlt ein gueltiger Schluessel fuer den Anbieter.',
  provider_unavailable: 'Der Anbieter war nicht erreichbar.',
  contract_invalid: 'Die Antwort des Modells war kein gueltiger Ergebnisvertrag.',
  tool_forbidden: 'Diese Rolle darf dieses Werkzeug nicht nutzen.',
  unknown_role: 'Die Rolle ist unbekannt.',
  loop_guard: 'Der Lauf wurde gestoppt, weil sich derselbe Fehler wiederholt hat.',
})

// Fehler in klarer Sprache: kein Code-Zitat in Klammern, kein roher Code vor
// dem Doppelpunkt. Der echte Fehlertext bleibt erhalten.
export function humanError(result = {}) {
  const code = clean(result?.code)
  const raw = clean(result?.error).replace(/^[a-z0-9_]+:\s*/i, '')
  const known = ERROR_TEXT[code]
  if (known) return raw && !raw.startsWith(known) ? `${known} ${raw}` : (raw || known)
  return raw ? `Das hat nicht geklappt: ${raw}` : 'Das hat nicht geklappt.'
}

const STATE_WORDS = Object.freeze({
  complete: 'fertig',
  complete_with_warnings: 'fertig mit Hinweis',
  partial: 'braucht noch eine Eingabe',
  blocked: 'kommt nicht weiter',
  failed: 'gescheitert',
})

// Abschlussbericht eines Jobs in Prosa: Summary, sonst ehrlicher Fehler ohne
// Code-Zitat, sonst ein schlichter Zustandssatz.
export function finalReportFor(job) {
  const result = isRecord(job?.result) ? job.result : {}
  const contract = isRecord(result.contract) ? result.contract : {}
  const state = clean(job?.state) || 'unbekannt'
  const ok = state === 'complete' || state === 'complete_with_warnings'
  const summary = clean(contract.summary)
  let text = summary
  if (!text && state === 'blocked') text = clean(contract.blockedReason) || 'Der Lauf kommt nicht weiter.'
  if (!text && state === 'partial') text = clean(contract.missingInput) || 'Es fehlt noch eine Eingabe.'
  if (!text && (clean(result.error) || clean(result.code))) text = humanError(result)
  if (!text) {
    const word = STATE_WORDS[state] || 'noch ohne Ergebnis'
    text = state === 'complete' || state === 'complete_with_warnings' ? 'Fertig.' : `Noch kein Ergebnis: ${word}.`
  }
  return { text, status: ok ? 'ok' : 'error' }
}

// distill: alle bisherigen Ergebnisse in einem lesbaren Absatz, im Ton des
// schreibenden Agenten. Jeder Satz stammt aus einem echten Job.
export function distillReport({ jobs = [], author = 'distill' } = {}) {
  const voice = voiceForRole(author)
  const list = Array.isArray(jobs) ? jobs.filter(isRecord) : []
  const lines = []
  for (const job of list) {
    const result = isRecord(job.result) ? job.result : {}
    const contract = isRecord(result.contract) ? result.contract : {}
    const state = clean(job.state) || 'unbekannt'
    const summary = clean(contract.summary) || clean(result.error) || clean(contract.blockedReason) || ''
    const who = clean(job.role) || 'Ein Lauf'
    lines.push(`${who}: ${clip(summary || `Zustand ${state}`, 200)}`)
  }
  const body = lines.length > 0 ? lines.join(' ') : 'Noch liegt kein Ergebnis vor.'
  return `${voice.name} fasst zusammen (${voice.tone}): ${body}`
}
