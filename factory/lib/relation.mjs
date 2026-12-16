// Relation Combo: belegte Agent-zu-Agent-Erfahrung, Maker/Ticker/Marker,
// Fokus-Eskalation und persistenter Kontext je Persona.
//
// Keine zweite Wahrheit: XP bleibt im `progression_ledger`, Modell-Routing in
// `model_scores`, Skill-Besitz in `agent_skills`. Dieses Modul speichert nur,
// was dort nicht steht — wer hat wem welchen Fehler belegt, wie sicher ist die
// Beobachtung, und was muss der Pruefer beim naechsten Mal zuerst ansehen.
//
// Die Relation Combo ist bewusst KEIN Slot-Skill: sie wird dynamisch aus
// Messwerten gebaut, liegt ausserhalb des 4er-Pools und wird nicht in
// `agent_skills` geschrieben. Der normale Skill-Matcher bleibt unveraendert.
import { DEFAULT_THRESHOLD, REVIEW_ROLES, clamp, hashRatio, parseJson } from './relation/base.mjs'
import { relationStatsFor } from './relation/evidence.mjs'
import { ensureContextState, escalationForFocus, requestedChecksFor } from './relation/focus.mjs'
import { rivalryFor } from './relation/rivalry.mjs'

// Die Namen bleiben hier; die Koerper liegen in ./relation/*. Kein Aufrufer aendert sich.
export { REVIEW_ROLES, MAKER_ROLES, ERROR_CLASSES, classifyFindingError, severityOf, actorRole, actorName, resolveMakerActor } from './relation/base.mjs'
export { recordRelationEvidence, relationStatsFor } from './relation/evidence.mjs'
export { ensureContextState, updateAgentContextState, computeFocus, escalationForFocus, requestedChecksFor, contextDirective, refreshObserverFocus, poolBaseline, learnedThreshold, FOCUS_SHRINK_K } from './relation/focus.mjs'
export { refreshRivalry, refreshEditorRivalry, refreshRivalries, selfVoteBlocked, rivalryActorForPin, rivalryBiasFor, setRivalryBias, rivalryFor, rivalryDirective } from './relation/rivalry.mjs'
export { finalizeTurn } from './relation/turn.mjs'

/**
 * Rollenabhaengige Relation Combo. Rueckgabe null heisst: kein Beleg und keine
 * Auffaelligkeit — dann wird auch nichts injiziert. Ueber Fokus 1 wird die
 * Combo immer geladen (nicht gewuerfelt), darunter entscheidet die gemessene
 * Wahrscheinlichkeit deterministisch aus der Job-ID.
 */
export function relationComboForAgent({ actorId, role = '', jobId = '' } = {}) {
  const id = String(actorId || '').trim()
  if (!id) return null
  const state = ensureContextState(id, role)
  if (!state) return null
  const focus = Number(state.focus) || 0
  const threshold = Number(state.threshold) || DEFAULT_THRESHOLD
  const probability = clamp(0.15 + focus * 0.3, 0.05, 0.95)
  const engage = focus >= 1 || hashRatio(`${jobId}:${id}:${role}`) < probability
  if (!engage) return null

  const asReviewer = REVIEW_ROLES.has(role)
  const ownEvidence = relationStatsFor(id, { asObserver: true, limit: 5 })
  const againstSelf = relationStatsFor(id, { asObserver: false, limit: 4 })
  const rows = asReviewer ? ownEvidence : againstSelf
  if (!rows.length && focus < 1) return null
  if (!rows.length && !asReviewer && !againstSelf.length) return null

  const escalation = escalationForFocus(focus)
  const level = 1 + escalation
  const targets = rows.map((row) => ({
    name: row.name,
    errorClass: row.errorClass,
    errorLabel: row.errorLabel,
    reported: row.reported,
    confirmed: row.confirmed,
    rate: row.rate,
    severityAvg: Number(row.severityAvg.toFixed(2)),
  }))
  const parts = []
  if (asReviewer && targets.length) {
    const lead = targets[0]
    const extra = targets.slice(1, 3)
      .map((target) => `${target.name}: ${target.confirmed}/${target.reported} ${target.errorLabel}`)
    parts.push(
      `Relation Combo Lv.${level} (gemessene Quote, keine Behauptung): ${lead.name} hat ${lead.confirmed} von ${lead.reported} gemeldeten Fällen als ${lead.errorLabel} bestätigt (Quote ${Math.round(lead.rate * 100)}%, Schwelle ${Math.round(threshold * 100)}%).`,
    )
    if (extra.length) parts.push(`Weitere Marker: ${extra.join(' · ')}.`)
  } else if (targets.length) {
    const lead = targets[0]
    parts.push(
      `Relation Combo Lv.${level} (Fremdbefund): ${lead.name} hat bei dir ${lead.confirmed} bestätigte ${lead.errorLabel} gefunden. Vor der Abgabe gegenprüfen, nicht bestreiten.`,
    )
  } else {
    parts.push(`Relation Combo Lv.${level}: Fokus ${focus.toFixed(1)} bei Schwelle ${Math.round(threshold * 100)}% — Prüftiefe erhöht, Beleg fehlt noch.`)
  }
  if (escalation >= 1) {
    parts.push('Export-Gegenprobe: jede importierte und jede exportierte Variable einzeln gegen die Quelle prüfen.')
  }
  if (escalation >= 2) {
    parts.push('Statische Code-Analyse für die Export-Recherche anfordern: Rolle static-analyst/export-mapper mit Pfad und Exportliste beauftragen.')
  }
  if (escalation >= 3) {
    parts.push('Zwei Researcher (export-mapper und function-mapper) plus Crosschecker für die Exporte anfordern; erst nach Gegencheck abgeben.')
  }

  const directive = parts.join(' ')
  return {
    skill: {
      id: null,
      skillId: null,
      skillKey: 'relation:combo',
      skillName: 'Relation Combo',
      level,
      icon: 'knot',
      domain: 'relation',
      domainLabel: 'Beziehung',
      isSecretPower: true,
      isRelation: true,
      focus,
      threshold,
      probability: Number(probability.toFixed(3)),
      escalation,
      requestedChecks: requestedChecksFor(escalation),
      targets,
      matchReason: `Fokus ${focus.toFixed(1)} · Schwelle ${Math.round(threshold * 100)}% · ${targets.length} belegte Relation(en)`,
      directive,
    },
    focus,
    threshold,
    probability,
    escalation,
    requestedChecks: requestedChecksFor(escalation),
    targets,
    directive,
  }
}

export function relationSnapshot(actorId) {
  const state = ensureContextState(actorId)
  return {
    actorId: String(actorId || ''),
    state: state ? {
      role: state.role,
      summary: state.summary,
      lessons: parseJson(state.lessons, []),
      focus: Number(state.focus) || 0,
      threshold: Number(state.threshold) || DEFAULT_THRESHOLD,
      escalation: escalationForFocus(state.focus),
      requestedChecks: requestedChecksFor(escalationForFocus(state.focus)),
      markers: Number(state.markers) || 0,
      makerTicks: Number(state.maker_ticks) || 0,
      tickerTicks: Number(state.ticker_ticks) || 0,
      turns: Number(state.turns) || 0,
      updatedAt: state.updated_at,
    } : null,
    asReviewer: relationStatsFor(actorId, { asObserver: true }),
    asMaker: relationStatsFor(actorId, { asObserver: false }),
    rivalry: rivalryFor(actorId),
  }
}
