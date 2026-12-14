// Reasoning-Routing: Die Stufe wird nicht aus "mehr ist besser" abgeleitet,
// sondern aus echten Jobs verglichen. Erst wenn eine Stufe genug Stichproben
// hat, darf sie den heuristischen Startwert ueberstimmen.
//
// Uebernommen aus PR #60, aber ohne dessen Rueckbau: die Stichprobe besteht nur
// aus Jobs, in denen eine Modellantwort zurueckkam (`SCORED_STATES`). Laufende
// Jobs und solche, die an Transport, Auth oder Freigabe gestorben sind, fehlen —
// ein laufender Job haette die Stufe, die er gerade benutzt, mit Qualitaet 0
// belastet, und ein 401 auf `high` ist kein Beleg gegen `high`.
import { all, run } from './db.mjs'
import { classifyTask } from './routing-policy.mjs'
import { usageTokens } from './job-ledger.mjs'

export const REASONING_EFFORTS = ['low', 'medium', 'high']
const MIN_SAMPLES = 3
const CACHE_MS = 5000
// Nicht "terminal", sondern "es kam eine Modellantwort zurueck". Nur solche
// Jobs sagen etwas ueber die Stufe aus: `failed` und `blocked` sterben oft an
// Transport, Auth oder Freigabe — ein 401 auf `high` ist kein Beleg dafuer,
// dass `high` nicht lohnt. `cancelled`, `retired` und `invalid_contract` fehlen
// aus demselben Grund. Der Ledger bleibt die Wahrheit ueber "entschieden".
const SCORED_STATES = "('complete', 'complete_with_errors')"
let cache = { at: 0, rows: [] }

// Fertig heisst fertig; ein zweiter Qualitaetsbegriff ("mit Warnungen") waere
// eine Zahl ohne Quelle. `complete_with_errors` zaehlt als nicht erfuellt, weil
// der Contract dann nicht stand.
function qualityOf(row) {
  return String(row.status || '') === 'complete' || String(row.state || '') === 'complete' ? 1 : 0
}

function sampleRows() {
  if (Date.now() - cache.at < CACHE_MS) return cache.rows
  const rows = all(
    `SELECT role, task, provider, model, reasoning_effort, state, status, started_at, finished_at, usage
       FROM jobs
      WHERE reasoning_effort IS NOT NULL AND reasoning_effort <> ''
        AND provider IS NOT NULL AND model IS NOT NULL
        AND state IN ${SCORED_STATES}
      ORDER BY finished_at DESC LIMIT 400`,
  ).map((row) => ({
    role: row.role,
    scope: classifyTask(row.role, row.task),
    provider: row.provider,
    model: row.model,
    effort: row.reasoning_effort,
    quality: qualityOf(row),
    tokens: usageTokens(row),
    ms: row.started_at && row.finished_at ? Math.max(0, Date.parse(row.finished_at) - Date.parse(row.started_at)) : 0,
  }))
  cache = { at: Date.now(), rows }
  return rows
}

export function reasoningStats({ provider = '', model = '', scope = '' } = {}) {
  const groups = new Map()
  for (const row of sampleRows()) {
    if (provider && row.provider !== provider) continue
    if (model && row.model !== model) continue
    if (scope && row.scope !== scope) continue
    const key = `${row.scope}|${row.provider}|${row.model}|${row.effort}`
    if (!groups.has(key)) groups.set(key, { scope: row.scope, provider: row.provider, model: row.model, effort: row.effort, attempts: 0, quality: 0, tokens: 0, ms: 0 })
    const group = groups.get(key)
    group.attempts += 1
    group.quality += row.quality
    group.tokens += row.tokens
    group.ms += row.ms
  }
  return [...groups.values()].map((group) => ({
    ...group,
    quality: Number((group.quality / group.attempts).toFixed(4)),
    avgTokens: Math.round(group.tokens / group.attempts),
    avgMs: Math.round(group.ms / group.attempts),
    utility: Number((group.quality / group.attempts - (group.tokens / group.attempts) / 24000 - (group.ms / group.attempts) / 60000).toFixed(4)),
  })).sort((a, b) => a.scope.localeCompare(b.scope) || a.provider.localeCompare(b.provider) || a.model.localeCompare(b.model) || a.effort.localeCompare(b.effort))
}

// Provider akzeptieren nicht jede Stufe: NVIDIA fuehrt fuer mehrere Modelle
// `none|low|high` (kein `medium`), OpenAI erlaubt modelabhaengig bis `max`. Nennt
// die Capability eine Liste, wird auf den naechsten kleineren erlaubten Wert
// abgebildet — statt eine Stufe zu schicken, die der Provider mit 400 abweist.
function clampEffort(effort, allowed) {
  if (!Array.isArray(allowed) || !allowed.length || allowed.includes(effort)) return effort
  // Nur nach unten abbilden, nie nach oben: eine hoehere Stufe kostet Tokens,
  // und niemand hat sie beauftragt. Passt keine erlaubte Stufe unter die
  // gewaehlte, bleibt das Feld leer — "unbekannt" statt geraten.
  const index = REASONING_EFFORTS.indexOf(effort)
  for (let i = index; i >= 0; i -= 1) if (allowed.includes(REASONING_EFFORTS[i])) return REASONING_EFFORTS[i]
  return ''
}

// Verteilung der gesetzten Stufen. Ohne Leser war `jobs.reasoning_effort` ein
// Tagebuch: `report-weights` nennt die Zahlen jetzt, damit "high wird seltener"
// belegbar ist statt behauptet.
export function reasoningMix() {
  const mix = { low: 0, medium: 0, high: 0, other: 0 }
  for (const row of sampleRows()) {
    if (row.effort === 'low' || row.effort === 'medium' || row.effort === 'high') mix[row.effort] += 1
    else mix.other += 1
  }
  return mix
}

// Nur als Startwert. Jede Stufe bleibt eine Hypothese, bis der Ledger sie
// verglichen hat; ein unbekanntes Modell bekommt nicht "high" als Belohnung.
export function heuristicEffort({ role = '', task = '', shape = '' } = {}) {
  const scope = classifyTask(role, task)
  const text = String(task || '')
  if (role === 'assistant') return 'low'
  if (text.length < 600 && /\?\s*$/.test(text)) return 'low'
  if (shape === 'deep' || text.length > 5000) return 'high'
  if (/plan|architekt|design|debug|review|analyse|audit|diagnos/.test(scope)) return 'high'
  if (/chat|search|lookup|status/.test(scope)) return 'low'
  if (/implement|edit|test|fix/.test(scope)) return 'medium'
  return 'medium'
}

export function chooseReasoningEffort({ role = '', task = '', shape = '', provider = '', model = '', supportsThinking = false, allowedEfforts = null } = {}) {
  if (!supportsThinking) return ''
  // Ohne deklarierte Liste ist `none|low|high` die einzige belegte Menge: mehr
  // Stufen dokumentieren die Provider nicht. `medium` waere geraten — und bei
  // genau den Modellen ein 400, fuer die dieser Clamp existiert.
  const allowed = Array.isArray(allowedEfforts) && allowedEfforts.length
    ? allowedEfforts
    : supportsThinking ? ['none', 'low', 'high'] : null
  const clamped = (effort) => clampEffort(effort, allowed)
  const scope = classifyTask(role, task)
  const allRows = reasoningStats({ provider, model, scope })
  const byEffort = new Map()
  for (const row of allRows) {
    if (!byEffort.has(row.effort)) byEffort.set(row.effort, row)
  }
  const enough = [...byEffort.values()].filter((row) => row.attempts >= MIN_SAMPLES)
  if (enough.length >= 2) {
    const low = byEffort.get('low')
    const medium = byEffort.get('medium')
    const high = byEffort.get('high')
    // Overthinking: high kostet mehr, liefert aber keinen messbaren Vorsprung.
    if (high && low && high.attempts >= MIN_SAMPLES && low.attempts >= MIN_SAMPLES
      && high.quality <= low.quality + 0.02 && high.avgTokens > low.avgTokens * 1.1) {
      if (!medium || low.quality >= medium.quality - 0.02) return clamped('low')
      return clamped('medium')
    }
    return clamped(enough.sort((a, b) => b.utility - a.utility)[0].effort)
  }
  return clamped(heuristicEffort({ role, task, shape }))
}

// Schreibt die tatsaechlich gesendete Stufe an den Job. Kein Cache-Reset: die
// Stichprobe besteht nur aus Jobs mit Modellantwort, der gerade laufende Job kann sie
// nicht veraendern — ein Reset wuerde nur 400 Zeilen pro Modellschritt neu lesen.
export function recordReasoningChoice(jobId, effort) {
  if (!jobId || !effort) return
  // Kein stiller catch: ein nicht geschriebener Beleg ist genau die Luege, die
  // die Auswertung spaeter teuer macht. Eine fehlende `jobs`-Zeile ist kein
  // Fehler (UPDATE trifft dann null Zeilen), eine kaputte DB ist einer.
  run('UPDATE jobs SET reasoning_effort = ? WHERE id = ?', effort, jobId)
}
