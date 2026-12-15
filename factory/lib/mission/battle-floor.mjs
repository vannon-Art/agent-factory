// Die verbindliche Kampf-Ebene. Sie ersetzt das optionale Team-Meeting durch
// einen Ablauf, der ohne Menschen zu einem Ergebnis kommt.
//
// Ablauf: Runde mit Antworten und Stimmen -> Schiedsspruch -> Haertung -> neue
// Runde. Kein `maxRounds`, kein Token-Cap. Ein Veto stoppt den Kauf und
// eskaliert die Besetzung; erst wenn auch die letzte Besetzung keinen neuen
// Beleg liefert, ist der Lauf am Ende (das ist der einzige verbliebene Block).
//
// Die Notbremse bricht nicht ab, sie eskaliert: nach `BATTLE_LIMITS.wallClockMs`
// Wanduhr (Default 20 Minuten) oder `BATTLE_LIMITS.roundsWithoutResult` Runden
// ohne Freigabe (Default 16) endet die laufende Runde sauber mit dem Ausgang
// `escalated`. Grund, Zeitstempel und Rundenzahl stehen in `floor` und in der
// Kurzfassung; der Battle bleibt `awaiting_approval` und wartet auf einen
// Menschen. Beide Grenzen sind ueber `limits` (runBattleFloor) einstellbar;
// `wallClockMs: 0` bzw. `roundsWithoutResult: 0` schaltet die jeweilige Grenze ab.
//
// Dieses Modul haelt keine DB und keinen Prompt. `resolve` ist injizierbar:
// im Betrieb ruft es `runBattle`, im Test ein Skript.
import { buildQuestionCatalog } from '../intake/question-catalog.mjs'
import { nowIso } from '../store.mjs'
import { trace } from '../trace.mjs'
import {
  BATTLE_OF, BATTLE_PANEL, planBattlePins, runBattle,
} from './battle.mjs'
import {
  adjudicateRound, floorSummary, hardenDirectives, nextRoundDecision, roundSignature,
  teamLeadVetoesFromBallots,
} from './battle-rules.mjs'

const PANEL_SIZE = BATTLE_PANEL.length || BATTLE_OF

// Default der Notbremse. 16 Runden liegen ueber der gemessenen Erschoepfung
// nach 8 identischen Runden; der Default veraendert diesen Ausgang also nicht.
export const BATTLE_LIMITS = Object.freeze({
  wallClockMs: 20 * 60 * 1000,
  roundsWithoutResult: 16,
})

/**
 * Die Notbremse als reine Rechnung, damit sie ohne Wartezeit pruefbar ist.
 * Sie liefert `tripped` und den Grund; sie kennt keinen Abbruch.
 */
export function wallClockBrake({ startedAt = 0, at = 0, round = 0, limits = {} } = {}) {
  const wallClockMs = Number(limits.wallClockMs ?? BATTLE_LIMITS.wallClockMs)
  const roundsWithoutResult = Number(limits.roundsWithoutResult ?? BATTLE_LIMITS.roundsWithoutResult)
  const elapsedMs = Math.max(0, Number(at) - Number(startedAt))
  if (Number.isFinite(wallClockMs) && wallClockMs > 0 && elapsedMs >= wallClockMs) {
    return {
      tripped: true,
      kind: 'wall_clock',
      limitMs: wallClockMs,
      elapsedMs,
      round,
      reason: `Wall-Clock-Notbremse: ${Math.round(elapsedMs / 1000)} s von ${Math.round(wallClockMs / 1000)} s in Runde ${round} erreicht`,
    }
  }
  if (Number.isFinite(roundsWithoutResult) && roundsWithoutResult > 0 && round >= roundsWithoutResult) {
    return {
      tripped: true,
      kind: 'rounds',
      limitRounds: roundsWithoutResult,
      elapsedMs,
      round,
      reason: `Runden-Notbremse: ${round} Runden ohne Freigabe (Grenze ${roundsWithoutResult})`,
    }
  }
  return { tripped: false, kind: null, elapsedMs, round }
}

/**
 * Ein Streit braucht eine Frage, ueber die abgestimmt werden kann. Der
 * Katalog wird aus dem Streitfall gebaut und vom Orchestrator freigegeben —
 * nicht von einem Menschen. Genau das ist der Unterschied zu `intake.mjs`, wo
 * ein Entwurf auf eine menschliche Freigabe wartet.
 */
export function disputeCatalog({ problem, findings = [], missionId = null, now = null } = {}) {
  const text = String(problem || '').trim()
  if (!text) {
    throw Object.assign(new Error('Battle ohne Streitfall'), { code: 'battle_no_dispute', feld: 'problem' })
  }
  const evidence = (Array.isArray(findings) ? findings : [])
    .map((entry) => (typeof entry === 'string' ? entry : entry?.problem || entry?.message || ''))
    .filter(Boolean)
    .slice(0, 20)
  const at = now || nowIso()
  const catalog = buildQuestionCatalog({
    task: `Entscheide den Streitfall: ${text}`,
    context: evidence.join('\n'),
    mode: 'mission',
  }, { now: at })
  if (!Array.isArray(catalog.questions) || !catalog.questions.length) {
    throw Object.assign(new Error(`Streitfall ergab keine Frage: ${text.slice(0, 120)}`), {
      code: 'battle_no_question', feld: 'problem',
    })
  }
  // Der Orchestrator gibt frei, weil er nicht fragen darf. `approvedBy` macht
  // die Quelle sichtbar; ein Mensch kann das Battle danach weiterhin per
  // `vetoBattleForMission` stoppen.
  catalog.status = 'approved'
  catalog.approvedBy = 'orchestrator'
  catalog.approvedAt = at
  catalog.dispute = { missionId: missionId || null, problem: text.slice(0, 1000), findings: evidence, at }
  return catalog
}

// Eine gehaertete Runde sieht dieselbe Frage mit den Einwaenden der letzten
// Runde. Der Katalog bleibt sonst unveraendert: keine neue Frage, keine
// erfundene Option.
function hardenedCatalog(catalog, { round, directives = [], escalation = 0 }) {
  if (!directives.length && !escalation) return catalog
  const lines = directives.map((entry) => `- ${entry.text}`)
  if (escalation) lines.push(`Eskalation Stufe ${escalation}: neue Besetzung, gleiche Frage. Alte Antworten zaehlen nicht als Beleg.`)
  return {
    ...catalog,
    id: `${catalog.id}-r${round}${escalation ? `-e${escalation}` : ''}`,
    normalized: `${catalog.normalized || catalog.input || ''}\n\nHaertung Runde ${round}:\n${lines.join('\n')}`,
  }
}

// Ein Providerfehler ist kein Urteil ueber die Frage. Der Router parkt ein
// Modell nach zwei 5xx selbst, aber die laufende Battle-Runde plante ihre Pins
// nicht neu und riss damit die ganze Mission in den Block. Bei einem
// voruebergehenden 500 (live bei agnes-2.0-flash) bekommt die Runde deshalb
// eine frische Besetzung, bevor sie scheitert.
const RETRYABLE_ROUND_CODES = new Set(['provider_unavailable', 'keys_busy'])
const ROUND_PROVIDER_RETRIES = 3

function retryableRoundError(error) {
  const code = String(error?.code || '')
  if (RETRYABLE_ROUND_CODES.has(code)) return true
  return Number(error?.status) >= 500
}

/**
 * Standard-Runde: echte Antworten und Stimmen ueber `runBattle`. Nach einem
 * Veto werden die Pins neu geplant (neue Besetzung); sonst bleiben sie stehen,
 * damit der Vergleich zwischen den Runden gilt. Scheitert die Runde an einem
 * Providerfehler, wird sie mit frisch geplanter Besetzung wiederholt, statt
 * den Team-Meeting-Job sofort in den Block zu schicken.
 */
function modelRound({ missionId, pins, deps }) {
  return async ({ catalog, round, directives, escalation }) => {
    const cat = hardenedCatalog(catalog, { round, directives, escalation })
    const planBattlePinsFn = deps.planBattlePins || planBattlePins
    // `deps.runBattle` ersetzt den Modellaufruf einer Runde. Die Abstimmung
    // selbst bleibt hier und ist nicht abschaltbar.
    const runBattleFn = deps.runBattle || runBattle
    let plannedPins = pins && !escalation ? pins : null
    let result = null
    let lastError = null
    for (let attempt = 1; attempt <= ROUND_PROVIDER_RETRIES; attempt += 1) {
      const planned = plannedPins
        ? { pins: plannedPins }
        : await planBattlePinsFn({ catalog: cat, config: deps.config, deps })
      try {
        result = await runBattleFn({ catalog: cat, pins: planned.pins, missionId, deps })
        break
      } catch (error) {
        lastError = error
        if (!retryableRoundError(error) || attempt >= ROUND_PROVIDER_RETRIES) throw error
        await trace('battle.floor.pin_retry', {
          missionId: missionId || null,
          round,
          versuch: attempt,
          code: error.code || null,
          fehler: String(error.message || '').slice(0, 200),
        })
        // Frische Besetzung: die geparkten Modelle stehen jetzt in der
        // Modell-Gesundheit und werden beim naechsten Planen nach unten
        // sortiert. Die alte Pin-Liste ist nach einem Providerfehler wertlos.
        plannedPins = null
      }
    }
    if (!result) throw lastError
    // Ein Veto ist eine Ablehnung eines Team Leads, keine Mehrheitsfrage. Wo
    // die Besetzung Team Leads enthaelt, entsteht es hier ohne zweiten Pfad.
    const ballots = result?.battle?.vote?.ballots || result?.ballots || []
    return {
      ...result,
      vetoes: result?.vetoes || teamLeadVetoesFromBallots({ ballots, teamLeads: deps.teamLeads }),
    }
  }
}

function closeBattle(battle, { round, decision, outcome, escalations, directives, brake = null }) {
  const at = nowIso()
  const floor = {
    version: 1,
    rounds: round,
    outcome,
    vetoCount: decision.vetoCount,
    escalations,
    directives,
    reason: brake?.reason || decision.reason,
    at,
  }
  if (brake) {
    // Grund, Zeitstempel und Rundenzahl bleiben am Ergebnis haengen, damit ein
    // Leser den Fall ohne Log rekonstruieren kann.
    floor.brake = {
      kind: brake.kind,
      at,
      round,
      reason: brake.reason,
      elapsedMs: brake.elapsedMs,
      limitMs: brake.limitMs ?? null,
      limitRounds: brake.limitRounds ?? null,
    }
  }
  if (outcome === 'approved') {
    return {
      ...battle,
      status: 'approved',
      // Die Quelle ist die Abstimmung, nicht ein Klick. `by: 'battle'` ist
      // absichtlich kein Nutzer: das Gate liest `decision`, der Trace liest `by`.
      approval: { decision: 'approve', by: 'battle', at, note: decision.reason, override: false },
      floor,
    }
  }
  return { ...battle, status: 'awaiting_approval', approval: null, floor }
}

/**
 * Fuehrt Runden, bis ein Ergebnis steht. Gibt `{ battle, rounds, outcome }`
 * zurueck. `outcome` ist `approved` oder `exhausted`; `exhausted` ist der
 * einzige Fall, in dem der Aufrufer noch blocken darf.
 */
export async function runBattleFloor({
  catalog, missionId = null, pins = null, deps = {}, resolve = null, now = null,
  limits = {}, clock = null,
} = {}) {
  if (!catalog) throw Object.assign(new Error('Battle ohne Katalog'), { code: 'battle_no_catalog' })
  const resolveRound = resolve || modelRound({ missionId, pins, deps })
  // Die Uhr ist injizierbar, damit die Notbremse ohne echtes Warten pruefbar ist.
  const nowMs = typeof clock === 'function' ? clock : () => Date.now()
  const startedAt = nowMs()
  const seen = []
  const directives = []
  let round = 0
  let escalation = 0
  let escalations = 0
  let vetoCount = 0
  let battle = null

  while (true) {
    round += 1
    const result = await resolveRound({ catalog, round, directives, escalation, missionId })
    battle = result?.battle || result
    if (!battle || typeof battle !== 'object') {
      throw Object.assign(new Error(`Runde ${round} lieferte kein Battle`), { code: 'battle_round_invalid', round })
    }
    const ballots = battle?.vote?.ballots || result?.ballots || battle?.ballots || []
    const vetoes = result?.vetoes || battle?.vetoes || []
    const decision = adjudicateRound({ ballots, vetoes, of: PANEL_SIZE })
    vetoCount = Math.max(vetoCount, decision.vetoCount)
    const signature = roundSignature({ ballots, vetoes })
    const step = nextRoundDecision({
      outcome: decision.outcome, signature, seenSignatures: seen, escalation, panelSize: PANEL_SIZE,
    })
    await trace('battle.floor.round', {
      missionId: missionId || null,
      round,
      outcome: decision.outcome,
      approve: decision.votes.approve,
      reject: decision.votes.reject,
      vetoes: decision.vetoCount,
      escalation,
      next: step.done ? step.status : step.status,
    })
    if (step.done) {
      const closed = closeBattle(battle, {
        round, decision, outcome: step.status, escalations, directives: directives.map((entry) => entry.id),
      })
      return {
        battle: closed,
        rounds: round,
        outcome: step.status,
        vetoCount,
        escalations,
        directives,
        summary: floorSummary({ rounds: round, outcome: step.status, vetoCount, escalations }),
      }
    }
    // Notbremse nach der Entscheidung: eine Runde mit Ergebnis gewinnt immer.
    // Sonst endet die Runde sauber als `escalated` — kein Abbruch, keine
    // Ausnahme, und der Battle wartet sichtbar auf einen Menschen.
    const brake = wallClockBrake({ startedAt, at: nowMs(), round, limits })
    if (brake.tripped) {
      await trace('battle.floor.brake', {
        missionId: missionId || null,
        round,
        kind: brake.kind,
        reason: brake.reason,
        elapsedMs: brake.elapsedMs,
      })
      const closed = closeBattle(battle, {
        round, decision, outcome: 'escalated', escalations, directives: directives.map((entry) => entry.id), brake,
      })
      return {
        battle: closed,
        rounds: round,
        outcome: 'escalated',
        vetoCount,
        escalations,
        directives,
        escalated: closed.floor.brake,
        summary: floorSummary({ rounds: round, outcome: 'escalated', vetoCount, escalations, brake: closed.floor.brake }),
      }
    }
    seen.push(signature)
    directives.push(...hardenDirectives({
      vetoes, ballots, differences: battle?.protocol?.differences || [], round,
    }))
    if (step.escalate) {
      escalation = Math.max(escalation, Number(step.escalation) || 0)
      escalations += 1
    }
  }
}

/**
 * Ein abgestimmtes Battle traegt seine Freigabe selbst. Diese Funktion sagt,
 * ob der Lauf weitergehen darf, ohne einen Menschen zu fragen.
 */
export function floorCleared(floorResult) {
  return String(floorResult?.outcome || '') === 'approved'
}
