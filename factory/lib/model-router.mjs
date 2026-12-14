// Modell-Routing: verteilt Agenten auf Provider und lernt aus jedem Turn.
// Die Entscheidung ist provider-neutral; Key-Werte bleiben in router.mjs.
// Score-Ledger und Gewichte liegen in ./scoring/ und werden hier re-exportiert.
import { all, get } from './db.mjs'
import { effectiveEnv } from './env.mjs'
// `config as storeConfig`: in chooseRoute heisst der Parameter `config` — dort
// gewinnt bewusst der Aufrufer. Die Datei selbst liest die Projektdatei.
import { config as storeConfig } from './store.mjs'
import { activeProviderId, getProvider, isRoutableModel, modelFamily, providerModel, providers, routableModels, routableProvider } from './providers.mjs'
import { isAgnesFlashModel } from './model-policy.mjs'
import { keyCount, providerCapacity, rpmLimitFor } from './router.mjs'
import { capabilityInputBytes, isVisionModel } from './model-capabilities.mjs'
import { classifyTask, rankCandidates, scoreKey } from './routing-policy.mjs'
import { loadScoresCached } from './scoring/ledger.mjs'
import { modelHealthMap } from './routing/model-health.mjs'
import { weightsFor } from './scoring/weights.mjs'
import { isReviewRole, pickIndependentRoute, submissionRoutesFor } from './review-independence.mjs'

const assigned = new Map()

function runningByRoute() {
  const counts = {}
  for (const row of all(`SELECT provider, model, COUNT(*) AS n FROM jobs_active WHERE state = 'running' AND provider IS NOT NULL GROUP BY provider, model`)) {
    if (row.provider) counts[`${row.provider}:${row.model || ''}`] = Number(row.n) || 0
  }
  return counts
}

function activeAgentByRoute() {
  const counts = {}
  for (const row of all(`SELECT a.provider, a.model, COUNT(*) AS n FROM agents a
      JOIN agent_status s ON s.agent_id = a.id
      WHERE a.state = 'active' AND s.state = 'working' AND a.provider IS NOT NULL
      GROUP BY a.provider, a.model`)) {
    if (row.provider) counts[`${row.provider}:${row.model || ''}`] = Number(row.n) || 0
  }
  return counts
}

// Kandidaten sind nur Provider, die fuer diesen Job ueberhaupt in Frage kommen.
// Ein explizites Modell oder eine leere Fallback-Liste bleibt bewusst pinned;
// nur der Spread-Modus verteilt parallel auf mehrere freie APIs.
export function chooseRoute({
  role,
  task = '',
  model = '',
  providerId = '',
  config = {},
  contextBytes = 0,
  preferredModel = '',
  preferredProvider = '',
  reserve = false,
  exclude = [],
  jobId = '',
  now = Date.now(),
} = {}) {
  const active = providerId || activeProviderId()
  // FACTORY_BASE_URL ist ein Override fuer den AKTIVEN Provider, nicht fuer
  // jeden Fallback. Diese Entscheidung gehoert hierher, nicht in den Executor.
  const envActive = activeProviderId()
  // Ein Job-Modell ist ein harter Pin, sofern es im Pool liegt. FACTORY_MODEL ist die Praeferenz des
  // aktiven Providers, kein stiller Pin: sonst wuerde jede Provider-Aktivierung
  // den Modell-Pool aushebeln. Nur routeStrategy=pinned stellt das alte
  // Verhalten wieder her; ein Job-Modell pinnt immer.
  const envModel = String(effectiveEnv().FACTORY_MODEL || '').trim()
  const jobModel = String(model || '').trim()
  // effectiveEnv, nicht process.env: die UI schreibt die Strategie ins Overlay.
  // Mit process.env allein war der Schreiber wirkungslos, obwohl /api/config
  // danach den neuen Wert anzeigte — Anzeige und Routing haetten sich getrennt.
  const strategy = String(effectiveEnv().FACTORY_ROUTE_STRATEGY || config.routeStrategy || 'spread')
  const pinnedStrategy = strategy === 'pinned'
  const wantedModel = jobModel || (pinnedStrategy ? envModel : '')
  const preferredModelEnv = wantedModel ? '' : envModel
  const preferredProviderEnv = preferredModelEnv ? activeProviderId() : ''
  const explicitProvider = Boolean(providerId)
  // S1: Der Kandidatenvorrat ist der Pool verfuegbarer Provider, sonst nichts.
  // S2: Keylos ist kein Ausschlusskriterium; `routableProvider()` entscheidet
  // fuer Scan und Ausfuehrung gleich. Ein explizit gebundener Provider oder ein
  // Pin schliesst den Scan aus.
  const configuredProviders = !wantedModel && !explicitProvider && !pinnedStrategy
    ? providers().filter(routableProvider).map((p) => p.id)
    : []
  const spread = !wantedModel && !explicitProvider && !pinnedStrategy && configuredProviders.length > 0
  // Ein Modellwunsch bindet das Modell, nicht den Provider. Vorher loeste der
  // Pin ausschliesslich gegen den aktiven Provider auf: ein Modell, das im Pool
  // eines anderen Providers lag, ergab "kein routbares Pool-Modell", obwohl es
  // Gewicht 1 und einen gueltigen Schluessel hatte. Der Scan geht deshalb ueber
  // alle routbaren Provider; `modelIds` verwirft die, die den Pin nicht haben.
  // Ein explizit gebundener Provider bleibt gebunden (Resume faellt bewusst
  // ueber `routing.bound_fallback` zurueck).
  const pinScan = wantedModel && !explicitProvider
    ? providers().filter(routableProvider).map((p) => p.id)
    : []
  const ids = [...new Set([active, ...(spread ? configuredProviders : []), ...pinScan])].filter((id) => id && !exclude.includes(id))
  const scope = classifyTask(role, task)
  // Der Art-Director liest Bilder. Ein Textmodell ist fuer diese Rolle kein
  // gueltiger Kandidat, auch wenn es den Task sonst gewinnen wuerde.
  const visionOnly = String(role || '').toLowerCase() === 'art-director'
  const scores = loadScoresCached(scope)
  const running = runningByRoute()
  const agentLoad = activeAgentByRoute()
  const assignedNow = {}
  const candidates = []

  for (const id of ids) {
    const provider = getProvider(id)
    if (!provider || provider.retired) continue
    // Keylose Provider haben genau einen synthetischen Slot; `keyCount` liefert
    // fuer sie 1 (providerKeys: ['']). Der Filter unten trifft deshalb nur
    // Provider, denen ein echter Key fehlt.
    const keys = keyCount(id)
    const primary = id === active
    // Ein Provider ohne Key ist nur als explizit aktives Fallback-Ziel erlaubt;
    // dort erzeugt chat() den nachvollziehbaren no_key-/Fallback-Trace.
    if (keys === 0 && !primary) continue
    const limit = rpmLimitFor(id, Number(config.rpmLimit || 0))
    const capacity = providerCapacity(id, limit)
    // providerCapacity() rechnet laufende Jobs bereits providerweit. Nur die
    // lokalen Reservierungen dieses Prozesses fehlen dort noch; sie werden
    // providerweit abgezogen, damit mehrere Modelle den Pool nicht ueberziehen.
    let reserved = 0
    for (const [key, value] of assigned) {
      if (key === id || key.startsWith(`${id}:`)) reserved += Number(value) || 0
    }
    const freeSlots = Math.max(0, (Number(capacity.freeSlots) || 0) - reserved)
    // Ein volles TPM-Fenster ist ein harter Filter; der aktive Primaerprovider
    // bleibt sichtbar, damit sein Fehler/Trace nicht verschluckt wird.
    if (!primary && capacity.tpmSaturated) continue
    // Alle Pool-Modelle eines Providers sind Kandidaten; im pinned-Modus bleibt
    // genau das gewuenschte Modell uebrig. Nur die vom Nutzer ausgewaehlten
    // Modelle (pool=true, auch Templates nur nach Auswahl) mit Gewicht > 0
    // und ohne stale werden geroutet. Ein per /models gefundener Kandidat ist noch
    // keine Routing-Entscheidung. Ein explizit gepinntes Modell bleibt ein Pin,
    // muss aber ebenfalls im Pool liegen.
    // Auch ein expliziter Pin muss im Pool liegen. Sonst waere "pool ist die
    // Routing-Wahrheit" nur eine Behauptung fuer den Spread-Modus.
    const pinnedModel = wantedModel ? providerModel(provider, wantedModel, undefined, id === envActive) : null
    const modelIds = wantedModel
      ? (pinnedModel?.valid === true && isRoutableModel(pinnedModel) ? [pinnedModel.id] : [])
      : [...new Set(routableModels(provider).filter((m) => m && m.id).map((m) => m.id))]
    for (const modelId of modelIds) {
      // Der Provider-Load filtert bereits; diese Tuer bleibt trotzdem zu,
      // damit ein direkter Katalog-/Pin-Pfad nie eine Non-Flash-Agnes-ID routet.
      if (id === 'agnes' && !isAgnesFlashModel(modelId)) continue
      const selected = providerModel(provider, modelId, undefined, id === envActive)
      if (!selected.id) continue
      if (visionOnly && !isVisionModel(selected)) continue
      // Capability-Registry statt einer zweiten Kontextformel: der Kandidat
      // muss den Input nach Abzug der Output-Reservierung wirklich aufnehmen
      // koennen. Ein unbekannter/abgelaufener Wert ist konservativ, nie Infinity.
      // Das Budget traegt Systemprompt + Aufgabe: wer nur die Aufgabe zaehlt,
      // routet 4k-Modelle sicher in den Kontext-Overflow (Delegationslauf:
      // Aufgabe 100 Byte, System 6,4 KB, Limit 6144).
      const capability = selected.capability
      const inputBytes = capability
        ? capabilityInputBytes(capability)
        : Number(selected.contextWindow || 0) * 4
      if (!primary && contextBytes + 16384 > inputBytes) continue
      const routeKey = `${id}:${selected.id}`
      assignedNow[routeKey] = Math.max(running[routeKey] || 0, agentLoad[routeKey] || 0) + (assigned.get(routeKey) || 0)
      candidates.push({
        providerId: id,
        providerName: provider.name,
        model: selected,
        limit,
        keyCount: capacity.keyCount || keys,
        freeSlots,
        utilization: capacity.utilization,
        contextBytes,
        preferred: Boolean(
          (preferredProvider || preferredProviderEnv) === id &&
          (preferredModel || preferredModelEnv) &&
          selected.id === (preferredModel || preferredModelEnv),
        ),
      })
    }
  }

  const ranked = rankCandidates(candidates, { scope, scores, assigned: assignedNow, weights: weightsFor(scope), health: modelHealthMap(now), now })
  if (!ranked.length) return null
  // Fremdpruefung: wer prueft, darf nicht derselbe sein, der eingereicht hat.
  // Die Zuweisung ist eine Runtime-Entscheidung; der Prompt bittet nicht darum
  // und der Rollentext behauptet sie nicht. Ohne unabhaengige Route laeuft der
  // Job weiter — mit Vermerk, nicht mit stillem Durchlauf und nicht mit Abbruch.
  const submission = isReviewRole(role) ? reviewSubmission(jobId) : []
  const assignment = pickIndependentRoute(ranked, submission)
  const winner = assignment.route
  let release = null
  if (reserve) {
    const routeKey = `${winner.providerId}:${winner.model.id}`
    assigned.set(routeKey, (assigned.get(routeKey) || 0) + 1)
    release = () => {
      const next = Math.max(0, (assigned.get(routeKey) || 0) - 1)
      if (next) assigned.set(routeKey, next)
      else assigned.delete(routeKey)
    }
  }
  return {
    ...winner,
    scope,
    // S1: Die vollstaendige Rangfolge ist das Ergebnis, nicht nur der Sieger.
    // Der Executor konsumiert genau diese Liste und sortiert nicht nach. Bei
    // einer Pruefung enthaelt sie nur unabhaengige Kandidaten; sonst faellt der
    // Job im Fehlerfall still auf das Modell der Einreichung zurueck.
    routes: assignment.routes.map((candidate) => ({
      providerId: candidate.providerId,
      model: candidate.model,
      score: candidate.score,
    })),
    alternatives: ranked.filter((candidate) => candidate !== winner).slice(0, 4).map((candidate) => ({
      providerId: candidate.providerId,
      model: candidate.model.id,
      score: candidate.score,
    })),
    independence: { independent: assignment.independent, reason: assignment.reason },
    release,
    at: now,
  }
}

// Der Router liest die Einreichung ueber dieselbe DB-Fassade wie alle anderen.
// Die Regel selbst bleibt in `review-independence.mjs` ohne DB.
export function reviewSubmission(jobId) {
  return submissionRoutesFor(jobId, { get, all })
}

export function releaseRoute(selection) {
  try {
    selection?.release?.()
  // Aufraeumen: die Freigabe eines Routen-Kandidaten ist best-effort; der Aufruf ist schon entschieden.
  } catch {}
}

// Der Pool ist keine Zeile, sondern die Summe der Katalogzeilen mit pool=1
// ueber ALLE Provider. Diese Ansicht macht ihn zum ersten Mal als Ganzes
// lesbar: vorher zeigte jede Ansicht nur den aktiven Provider, und
// "provideruebergreifend verteilt" war eine Behauptung ohne Zahl.
// Gezaehlt wird getrennt: `enabled` ist, was der Router wirklich sieht;
// `pool` schliesst pausierte (Gewicht 0) und stale Modelle mit ein.
export function poolView() {
  const models = []
  for (const provider of providers().filter((entry) => !entry.retired)) {
    for (const model of provider.models || []) {
      if (model.pool !== true) continue
      if (provider.id === 'agnes' && !isAgnesFlashModel(model.id)) continue
      models.push({
        provider: provider.id,
        providerName: provider.name,
        model: model.id,
        family: modelFamily(model.id),
        weight: Number(model.weight ?? 1),
        free: Boolean(model.free),
        pool: true,
        stale: model.stale === true,
        enabled: isRoutableModel(model),
      })
    }
  }
  models.sort((a, b) => a.provider.localeCompare(b.provider) || a.model.localeCompare(b.model))
  const byProvider = new Map()
  for (const entry of models) {
    const row = byProvider.get(entry.provider) || { provider: entry.provider, providerName: entry.providerName, models: 0, enabled: 0, free: 0 }
    row.models += 1
    if (entry.enabled) row.enabled += 1
    if (entry.free) row.free += 1
    byProvider.set(entry.provider, row)
  }
  const perProvider = [...byProvider.values()]
  // Familie ist auch hier nur eine Gruppierung der Lesesicht: kein Feld in
  // `provider_models`, kein Kandidat, kein Score. Zwei Modelle teilen sie,
  // weil ihre IDs denselben ersten Namensteil tragen.
  const byFamily = new Map()
  for (const entry of models) {
    const row = byFamily.get(entry.family) || { family: entry.family, models: 0, enabled: 0, providers: new Set() }
    row.models += 1
    if (entry.enabled) row.enabled += 1
    row.providers.add(entry.provider)
    byFamily.set(entry.family, row)
  }
  const families = [...byFamily.values()]
    .map((row) => ({ family: row.family, models: row.models, enabled: row.enabled, providers: row.providers.size }))
    .sort((a, b) => a.family.localeCompare(b.family))
  return {
    models,
    providers: perProvider,
    families,
    totals: {
      models: models.length,
      enabled: models.filter((entry) => entry.enabled).length,
      free: models.filter((entry) => entry.free).length,
      stale: models.filter((entry) => entry.stale).length,
      providers: perProvider.length,
      families: families.length,
      strategy: String(effectiveEnv().FACTORY_ROUTE_STRATEGY || storeConfig.routeStrategy || 'spread'),
    },
  }
}

// Die oeffentliche Flaeche bleibt an dieser Datei haengen, damit kein Aufrufer
// seinen Import aendern muss.
export { loadScores, learnedVectorFor, recordJobOutcome, refreshModelScore, rebuildModelScores, modelScores } from './scoring/ledger.mjs'
export { weightsFor } from './scoring/weights.mjs'
export { classifyTask, scoreKey }
