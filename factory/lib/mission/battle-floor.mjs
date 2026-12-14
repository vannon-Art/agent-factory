// Die verbindliche Kampf-Ebene. Sie ersetzt das optionale Team-Meeting durch
// einen Ablauf, der ohne Menschen zu einem Ergebnis kommt.
//
// Ablauf: Runde mit Antworten und Stimmen -> Schiedsspruch -> Haertung -> neue
// Runde. Kein `maxRounds`, kein Token-Cap. Ein Veto stoppt den Kauf und
// eskaliert die Besetzung; erst wenn auch die letzte Besetzung keinen neuen
// Beleg liefert, ist der Lauf am Ende (das ist der einzige verbliebene Block).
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

/**
 * Standard-Runde: echte Antworten und Stimmen ueber `runBattle`. Nach einem
 * Veto werden die Pins neu geplant (neue Besetzung); sonst bleiben sie stehen,
 * damit der Vergleich zwischen den Runden gilt.
 */
function modelRound({ missionId, pins, deps }) {
  return async ({ catalog, round, directives, escalation }) => {
    const cat = hardenedCatalog(catalog, { round, directives, escalation })
    const planBattlePinsFn = deps.planBattlePins || planBattlePins
    const planned = pins && !escalation
      ? { pins }
      : await planBattlePinsFn({ catalog: cat, config: deps.config, deps })
    // `deps.runBattle` ersetzt den Modellaufruf einer Runde. Die Abstimmung
    // selbst bleibt hier und ist nicht abschaltbar.
    const runBattleFn = deps.runBattle || runBattle
    const result = await runBattleFn({ catalog: cat, pins: planned.pins, missionId, deps })
    // Ein Veto ist eine Ablehnung eines Team Leads, keine Mehrheitsfrage. Wo
    // die Besetzung Team Leads enthaelt, entsteht es hier ohne zweiten Pfad.
    const ballots = result?.battle?.vote?.ballots || result?.ballots || []
    return {
      ...result,
      vetoes: result?.vetoes || teamLeadVetoesFromBallots({ ballots, teamLeads: deps.teamLeads }),
    }
  }
}

function closeBattle(battle, { round, decision, outcome, escalations, directives }) {
  const at = nowIso()
  const floor = {
    version: 1,
    rounds: round,
    outcome,
    vetoCount: decision.vetoCount,
    escalations,
    directives,
    reason: decision.reason,
    at,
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
} = {}) {
  if (!catalog) throw Object.assign(new Error('Battle ohne Katalog'), { code: 'battle_no_catalog' })
  const resolveRound = resolve || modelRound({ missionId, pins, deps })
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
