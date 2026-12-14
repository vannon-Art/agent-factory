// Der Kern von Teil B als Test: eine nicht einordenbare Loesung fuehrt zum
// Battle, Runden laufen ohne Cap, das Ergebnis steht, und ein Veto eskaliert.
//
// Reine Regeln und der Rundenlauf mit injiziertem `resolve`. Kein Modell, kein
// Netz, keine Datenbank — genau so ist die Entscheidung nachpruefbar.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  VETO_THRESHOLD,
  adjudicateRound,
  approvalFloor,
  escalationPlan,
  teamLeadVetoesFromBallots,
  hardenDirectives,
  nextRoundDecision,
  normalizeVetoes,
  roundSignature,
  tallyBallots,
} from '../lib/mission/battle-rules.mjs'
import {
  BATTLE_PANEL, BATTLE_OF, TEAM_LEAD_ROLES, buildBattle, hasVetoRight, planBattlePins,
} from '../lib/mission/battle.mjs'
import { BATTLE_LIMITS, disputeCatalog, runBattleFloor, wallClockBrake } from '../lib/mission/battle-floor.mjs'
import { assertBattleCleared } from '../lib/mission/battle.mjs'
import { buildQuestionCatalog, validateCatalog } from '../lib/intake/question-catalog.mjs'

let failed = 0
let passed = 0
const ok = (name, condition, detail = '') => {
  if (condition) { passed += 1; console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`) }
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

// ---------------------------------------------------------------- Regeln
ok('rules.veto_threshold_is_two', VETO_THRESHOLD === 2, String(VETO_THRESHOLD))

const oneVeto = adjudicateRound({
  ballots: [{ role: 'thinker', vote: 'approve' }, { role: 'evil-twin', vote: 'approve' }],
  vetoes: [{ role: 'team-lead:runtime', reason: 'Beleg fehlt' }],
})
ok('rules.one_veto_does_not_stop_the_purchase', oneVeto.outcome === 'approved', oneVeto.outcome)
ok('rules.one_veto_is_counted', oneVeto.vetoCount === 1, String(oneVeto.vetoCount))

const twoVetoes = adjudicateRound({
  ballots: [{ role: 'thinker', vote: 'approve' }, { role: 'evil-twin', vote: 'approve' }],
  vetoes: [
    { role: 'team-lead:runtime', reason: 'Beleg fehlt' },
    { role: 'team-lead:ui', reason: 'Abnahme nicht pruefbar' },
  ],
})
ok('rules.two_vetoes_stop_the_purchase', twoVetoes.outcome === 'vetoed', twoVetoes.outcome)
ok('rules.two_vetoes_counted', twoVetoes.vetoCount === 2, String(twoVetoes.vetoCount))

// Zwei Vetos derselben Rolle sind ein Veto, nicht zwei. Sonst hebt eine Rolle
// die Schwelle allein auf.
const duplicateVeto = normalizeVetoes([
  { role: 'team-lead:runtime', reason: 'a' },
  { role: 'team-lead:runtime', reason: 'b' },
])
ok('rules.duplicate_role_counts_once', duplicateVeto.length === 1, String(duplicateVeto.length))

// Team Leads legen ihr Veto unabhaengig ein: zwei Ablehnungen von Leads sind
// zwei Vetos, eine Ablehnung eines Nicht-Leads ist keins.
const leadVetoes = teamLeadVetoesFromBallots({
  ballots: [
    { role: 'team-lead', vote: 'reject', reason: 'Abnahme fehlt' },
    { role: 'department-manager', vote: 'reject', reason: 'Beleg fehlt' },
    { role: 'crosscheck', vote: 'reject', reason: 'nur eine Stimme' },
    { role: 'thinker', vote: 'approve' },
  ],
})
ok('rules.two_team_lead_rejects_are_two_vetoes', leadVetoes.length === 2, JSON.stringify(leadVetoes.map((v) => v.role)))
ok('rules.non_lead_reject_is_no_veto', !leadVetoes.some((entry) => entry.role === 'crosscheck'))
const leadVetoDecision = adjudicateRound({
  ballots: [{ role: 'thinker', vote: 'approve' }],
  vetoes: teamLeadVetoesFromBallots({ ballots: leadVetoes.map((v) => ({ ...v, vote: 'reject' })) }),
  of: 5,
})
ok('rules.team_lead_vetoes_stop_the_purchase', leadVetoDecision.outcome === 'vetoed', leadVetoDecision.outcome)

const tie = adjudicateRound({ ballots: [{ role: 'a', vote: 'approve' }, { role: 'b', vote: 'reject' }] })
ok('rules.tie_is_a_new_round', tie.outcome === 'revote', tie.outcome)
ok('rules.tie_counts', tie.votes.approve === 1 && tie.votes.reject === 1)

const abstain = tallyBallots([{ vote: 'approve' }, { vote: 'abstain' }, {}])
ok('rules.incomplete_round_is_abstention_not_crash', abstain.abstain === 2, JSON.stringify(abstain))
const noQuorum = adjudicateRound({ ballots: [{ vote: 'approve' }, { vote: 'abstain' }], of: 5 })
ok('rules.silence_is_not_approval', noQuorum.outcome === 'revote', noQuorum.outcome)

// Die Luecke dieses Fixes: 1 Ja und 6 Enthaltungen bei vollem Quorum war
// `approved`, weil nur `approve > reject` gezaehlt wurde. Eine Enthaltung ist
// eine gueltige Stimme, aber keine Zustimmung.
const seatBallots = (votes) => BATTLE_PANEL.map((panel, i) => ({ role: panel.role, vote: votes[i] }))
const loneYes = adjudicateRound({
  ballots: seatBallots(['approve', 'abstain', 'abstain', 'abstain', 'abstain', 'abstain', 'abstain']),
  of: BATTLE_OF,
})
ok('rules.single_yes_with_six_abstentions_is_revote', loneYes.outcome === 'revote', loneYes.outcome)
ok('rules.abstain_is_no_approval',
  loneYes.votes.approve === 1 && loneYes.votes.abstain === 6 && loneYes.votes.total === BATTLE_OF,
  JSON.stringify(loneYes.votes))

// Grenze: die Mehrheit der Sitze. Bei sieben Sitzen sind vier Ja die Schwelle.
const fourYes = adjudicateRound({
  ballots: seatBallots(['approve', 'approve', 'approve', 'approve', 'abstain', 'abstain', 'abstain']),
  of: BATTLE_OF,
})
ok('rules.approval_floor_is_seat_majority', approvalFloor(BATTLE_OF) === 4 && fourYes.floor === 4,
  `${approvalFloor(BATTLE_OF)}/${fourYes.floor}`)
ok('rules.four_approvals_with_abstentions_approve', fourYes.outcome === 'approved', fourYes.outcome)

// Unter der Schwelle: die Enthaltungen erfuellen das Quorum, aber die Runde
// ist keine Zustimmung. Der Grund nennt die fehlenden Stimmen, nicht das
// Quorum.
const threeYes = adjudicateRound({
  ballots: seatBallots(['approve', 'approve', 'approve', 'abstain', 'abstain', 'abstain', 'abstain']),
  of: BATTLE_OF,
})
ok('rules.abstentions_fill_quorum_not_approval',
  threeYes.outcome === 'revote' && threeYes.votes.total === BATTLE_OF && /Zustimmung/.test(threeYes.reason),
  `${threeYes.outcome}/${threeYes.reason}`)

// Ein einzelner Lead-Reject ist keine Blockade, sechs Ja tragen die Runde.
const oneLeadNo = adjudicateRound({
  ballots: seatBallots(['approve', 'approve', 'approve', 'approve', 'approve', 'reject', 'approve']),
  vetoes: teamLeadVetoesFromBallots({
    ballots: seatBallots(['approve', 'approve', 'approve', 'approve', 'approve', 'reject', 'approve']),
  }),
  of: BATTLE_OF,
})
ok('rules.single_lead_reject_is_no_block',
  oneLeadNo.vetoCount === 1 && oneLeadNo.outcome === 'approved', `${oneLeadNo.outcome}/${oneLeadNo.vetoCount}`)

// Beide Veto-Sitze rejecten bei 5:2: Einstimmigkeit der Veto-Sitze stoppt den
// Kauf, auch wenn die Mehrheit der Stimmen dafuer waere.
const bothLeadsNo = teamLeadVetoesFromBallots({
  ballots: seatBallots(['approve', 'approve', 'approve', 'approve', 'approve', 'reject', 'reject']),
})
const vetoedFiveTwo = adjudicateRound({
  ballots: seatBallots(['approve', 'approve', 'approve', 'approve', 'approve', 'reject', 'reject']),
  vetoes: bothLeadsNo,
  of: BATTLE_OF,
})
ok('rules.both_lead_rejects_veto_five_two', vetoedFiveTwo.outcome === 'vetoed', vetoedFiveTwo.outcome)
ok('rules.veto_is_unanimity_of_veto_seats',
  VETO_THRESHOLD === TEAM_LEAD_ROLES.length && TEAM_LEAD_ROLES.length === 2, `${VETO_THRESHOLD}/${TEAM_LEAD_ROLES.length}`)

// Zwei Stimmen bei fuenf Sitzen bleiben, was sie heute sind: Quorum verfehlt,
// neue Runde. Der Fix aendert diesen Fall nicht.
const twoOfFive = adjudicateRound({
  ballots: [{ role: 'a', vote: 'approve' }, { role: 'b', vote: 'reject' }],
  of: 5,
})
ok('rules.two_ballots_of_five_stays_a_new_round',
  twoOfFive.outcome === 'revote' && /unvollstaendige Runde/.test(twoOfFive.reason),
  `${twoOfFive.outcome}/${twoOfFive.reason}`)

// Haertung: jeder Einwand wird eine Anweisung. Kein stilles Verwerfen.
const directives = hardenDirectives({
  vetoes: [{ role: 'team-lead:runtime', reason: 'Test fehlt' }],
  ballots: [{ role: 'red-team', vote: 'reject', reason: 'Risiko unbenannt' }],
  differences: [{ key: 'frage:ziel', n: 3, of: 5 }],
  round: 2,
})
ok('rules.hardening_covers_veto_reject_difference', directives.length === 3, String(directives.length))
ok('rules.hardening_names_the_veto', directives.some((entry) => /Test fehlt/.test(entry.text)))

// Kein Cap: die Entscheidung kennt keine Rundenzahl als Abbruch.
const noCap = nextRoundDecision({ outcome: 'revote', signature: 's1', seenSignatures: [], escalation: 0 })
ok('rules.no_round_cap_in_decision', noCap.done === false && !('maxRounds' in noCap))

// Stillstand eskaliert, er bricht nicht ab.
const repeat = nextRoundDecision({ outcome: 'vetoed', signature: 'same', seenSignatures: ['same'], escalation: 0, panelSize: 5 })
ok('rules.repeat_escalates_instead_of_stopping', repeat.done === false && repeat.escalate === true, JSON.stringify(repeat))
ok('rules.escalation_level_rises', repeat.escalation === 1, String(repeat.escalation))

// Erst wenn die letzte Besetzung nichts Neues bringt, ist Schluss.
const exhausted = escalationPlan({ level: 5, panelSize: 5 })
ok('rules.exhaustion_only_after_last_panel', exhausted.exhausted === true, JSON.stringify(exhausted))
const notYet = escalationPlan({ level: 2, panelSize: 5 })
ok('rules.exhaustion_not_before_last_panel', notYet.exhausted === false)

ok('rules.signature_is_stable', roundSignature({ ballots: [{ role: 'a', vote: 'approve' }], vetoes: [] })
  === roundSignature({ ballots: [{ role: 'a', vote: 'approve' }], vetoes: [] }))

// ------------------------------------------------------- Streitfall-Katalog
const catalog = disputeCatalog({
  problem: 'Plan-Abhaengigkeit nicht aufloesbar: kein Schritt der naechsten Stufe ist bereit',
  findings: ['implement:api', 'exit 96'],
  missionId: 'mission-test',
})
ok('dispute.catalog_is_valid', validateCatalog(catalog).ok === true, JSON.stringify(validateCatalog(catalog).errors || []))
ok('dispute.catalog_is_approved_without_human', catalog.status === 'approved' && catalog.approvedBy === 'orchestrator')
ok('dispute.catalog_has_questions', catalog.questions.length >= 1, String(catalog.questions.length))
ok('dispute.catalog_keeps_the_problem', /nicht aufloesbar/.test(catalog.dispute?.problem || ''))
ok('dispute.no_problem_throws', (() => {
  try { disputeCatalog({ problem: '' }); return false } catch { return true }
})())

// ------------------------------------------------------------ Rundenlauf
const { pins } = await planBattlePins({
  catalog,
  deps: {
    chooseRoute: ({ role }) => ({
      scope: 'battle',
      routes: [
        { providerId: 'p1', model: { id: `m-${role}`, capability: { contextWindow: 8000, declared: true } } },
        { providerId: 'p2', model: { id: `m2-${role}`, capability: { contextWindow: 8000, declared: true } } },
      ],
    }),
    learnedVectorFor: () => ({ scope: 'battle', vector: {}, attempts: 0, valid: 0, failures: 0, score: 0 }),
  },
})
ok('floor.pins_match_the_panel', pins.length === BATTLE_OF, String(pins.length))

function answersFor(optionIndex = 0) {
  return BATTLE_PANEL.map((panel, i) => ({
    role: panel.role,
    lens: panel.lens,
    selections: catalog.questions.map((question) => ({
      questionKey: question.key,
      optionId: question.options[Math.min(optionIndex, question.options.length - 1)].id,
    })),
    note: '', evidence: [], confidence: 1,
    model: pins[i].model, provider: pins[i].provider, fingerprint: pins[i].fingerprint,
  }))
}
function ballotsFor(vote = 'approve') {
  return BATTLE_PANEL.map((panel, i) => ({
    role: panel.role, lens: panel.lens, vote, reason: 'ok',
    model: pins[i].model, provider: pins[i].provider, fingerprint: pins[i].fingerprint,
  }))
}
const makeRound = (missionId) => buildBattle({
  catalog, answers: answersFor(), ballots: ballotsFor('approve'), pins, missionId,
})

// Eine klare Mehrheit steht in Runde 1. Kein Mensch wird gefragt.
const clean = await runBattleFloor({
  catalog, missionId: 'mission-clean', pins,
  resolve: async ({ missionId }) => ({ battle: makeRound(missionId) }),
})
ok('floor.clean_majority_approves_in_round_one', clean.outcome === 'approved' && clean.rounds === 1, `${clean.outcome}/${clean.rounds}`)
ok('floor.approval_comes_from_the_vote_not_a_human', clean.battle.approval?.by === 'battle', String(clean.battle.approval?.by))
ok('floor.gate_opens_without_human', (() => {
  try { assertBattleCleared(clean.battle); return true } catch (error) { return error.message }
})() === true)
ok('floor.summary_is_readable', /1 Runde/.test(clean.summary), clean.summary)

// Nicht einordenbar: Runde 1 ohne Mehrheit, Runde 2 mit Haertung, dann steht
// das Ergebnis. Kein Abbruch nach einer Runde.
const seenRounds = []
const unclear = await runBattleFloor({
  catalog, missionId: 'mission-unclear', pins,
  resolve: async ({ missionId, round, directives }) => {
    seenRounds.push({ round, directives: directives.length })
    const battle = makeRound(missionId)
    if (round === 1) {
      return {
        battle: {
          ...battle,
          vote: {
            ...battle.vote,
            ballots: BATTLE_PANEL.map((panel, i) => ({
              role: panel.role, vote: i < 2 ? 'approve' : 'reject', reason: 'unklar',
              model: pins[i].model, provider: pins[i].provider, fingerprint: pins[i].fingerprint,
            })),
            outcome: 'tie',
          },
        },
      }
    }
    return { battle: makeRound(missionId) }
  },
})
ok('floor.unclear_solution_runs_rounds', unclear.rounds === 2, String(unclear.rounds))
ok('floor.round_two_gets_hardened', seenRounds[1]?.directives >= 1, JSON.stringify(seenRounds))
ok('floor.unclear_solution_still_approves', unclear.outcome === 'approved', unclear.outcome)

// Kein Cap: sieben Runden ohne Mehrheit laufen weiter und enden mit einem
// Ergebnis. Ein maxRounds von 3 haette hier abgebrochen.
let calls = 0
const many = await runBattleFloor({
  catalog, missionId: 'mission-many', pins,
  resolve: async ({ missionId, round }) => {
    calls += 1
    if (calls <= 7) {
      const battle = makeRound(missionId)
      // Jede Runde eine andere Verteilung: neue Information, kein Stillstand.
      // Nur so beweist der Lauf, dass die Rundenzahl allein nicht abbricht.
      // 1 Enthaltung, 2 dafuer, 2 dagegen: Gleichstand, jede Runde mit einer
      // anderen Sitzverteilung. Damit ist jede Runde neue Information.
      const abstainer = (round - 1) % BATTLE_PANEL.length
      return {
        battle: {
          ...battle,
          vote: {
            ...battle.vote,
            ballots: BATTLE_PANEL.map((panel, i) => ({
              role: panel.role,
              vote: i === abstainer ? 'abstain' : (i - abstainer + BATTLE_PANEL.length) % BATTLE_PANEL.length <= 2 ? 'approve' : 'reject',
              reason: `runde ${round}`,
              model: pins[i].model, provider: pins[i].provider, fingerprint: pins[i].fingerprint,
            })),
            outcome: 'tie',
          },
        },
      }
    }
    return { battle: makeRound(missionId) }
  },
})
ok('floor.no_round_cap', many.rounds === 8, `${many.rounds} Runden, ${calls} Aufrufe`)
ok('floor.long_run_still_approves', many.outcome === 'approved', many.outcome)

// Veto, das den Kauf stoppt: der Battle eskaliert und laeuft weiter. Der
// Ausgang ist ein Ergebnis, kein Stillstand.
const vetoRounds = []
const vetoed = await runBattleFloor({
  catalog, missionId: 'mission-veto', pins,
  resolve: async ({ missionId, round }) => {
    vetoRounds.push(round)
    const battle = makeRound(missionId)
    if (round === 1) {
      return {
        battle,
        vetoes: [
          { role: 'team-lead:runtime', reason: 'Beleg fehlt' },
          { role: 'team-lead:ui', reason: 'Abnahme nicht pruefbar' },
        ],
      }
    }
    return { battle }
  },
})
ok('floor.veto_escalates_and_continues', vetoed.rounds === 2 && vetoed.escalations === 1, `${vetoed.rounds}/${vetoed.escalations}`)
ok('floor.veto_is_counted_in_the_result', vetoed.vetoCount === 2, String(vetoed.vetoCount))
ok('floor.vetoed_round_does_not_stop_the_run', vetoed.outcome === 'approved', vetoed.outcome)

// ------------------------------------------------- Besetzung und Veto-Recht
const panelRoles = BATTLE_PANEL.map((entry) => entry.role)
ok('panel.seven_seats', BATTLE_OF === 7 && panelRoles.length === 7, `${BATTLE_OF}/${panelRoles.length}`)
ok('panel.team_lead_sits_in_the_panel', panelRoles.includes('team-lead') && panelRoles.includes('department-manager'))
ok('panel.two_veto_seats', TEAM_LEAD_ROLES.length === 2, TEAM_LEAD_ROLES.join(','))
ok('panel.veto_right_only_for_leads', hasVetoRight('team-lead') && hasVetoRight('department-manager') && !hasVetoRight('thinker'))

// Der Beweis, der zaehlt: die Vetos entstehen aus den Stimmen der Sitze, nicht
// aus einem eingesetzten `vetoes`-Feld. Deshalb geht der Lauf durch den echten
// Rundenpfad (`deps.runBattle`), und der Stub liefert nur Stimmen des Panels.
const panelVetoFirstRound = []
const panelVeto = await runBattleFloor({
  catalog,
  missionId: 'mission-panel-veto',
  pins,
  deps: {
    planBattlePins: async () => ({ pins }),
    runBattle: async ({ missionId, catalog: roundCatalog }) => {
      const battle = buildBattle({
        catalog: roundCatalog, answers: answersFor(), ballots: ballotsFor('approve'), pins, missionId,
      })
      const firstRound = panelVetoFirstRound.length === 0
      const ballots = battle.vote.ballots.map((ballot) => ({
        ...ballot,
        // Runde 1: die beiden Sitze mit Veto-Recht lehnen ab. Danach stimmen
        // alle zu. Kein `vetoes` im Ergebnis — die Regel muss es selbst lesen.
        vote: firstRound && hasVetoRight(ballot.role) ? 'reject' : 'approve',
        reason: firstRound ? 'Beleg fuer den Kauf fehlt' : 'nachgeholt',
      }))
      if (firstRound) panelVetoFirstRound.push(ballots)
      return { battle: { ...battle, vote: { ...battle.vote, ballots } } }
    },
  },
})
ok('panel.veto_comes_from_panel_votes',
  panelVetoFirstRound[0]?.filter((ballot) => ballot.vote === 'reject').length === 2,
  String(panelVetoFirstRound[0]?.length || 0))
ok('panel.two_seat_rejects_stop_the_purchase', panelVeto.vetoCount === 2, String(panelVeto.vetoCount))
ok('panel.veto_escalates_the_round', panelVeto.rounds === 2 && panelVeto.escalations === 1, `${panelVeto.rounds}/${panelVeto.escalations}`)
ok('panel.battle_still_reaches_a_result', panelVeto.outcome === 'approved', panelVeto.outcome)

// Erschoepfung: gleiche Stimmen, gleiche Vetos, auch mit letzter Besetzung.
// Nur hier ist der Block erlaubt.
const stuck = await runBattleFloor({
  catalog, missionId: 'mission-stuck', pins,
  resolve: async ({ missionId }) => ({
    battle: makeRound(missionId),
    vetoes: [
      { role: 'team-lead:runtime', reason: 'immer derselbe Einwand' },
      { role: 'team-lead:ui', reason: 'immer derselbe Einwand' },
    ],
  }),
})
ok('floor.exhaustion_is_the_only_block', stuck.outcome === 'exhausted', `${stuck.outcome} nach ${stuck.rounds}`)
ok('floor.exhausted_battle_waits_for_a_human', stuck.battle.status === 'awaiting_approval')
ok('floor.exhausted_gate_stays_closed', (() => {
  try { assertBattleCleared(stuck.battle); return false } catch { return true }
})())

// ------------------------------------------------------------- Notbremse
// Die Runden laufen ohne `maxRounds` weiter (Nutzerentscheidung). Die
// Notbremse ist die Versicherung: sie bricht nicht ab, sie eskaliert.
ok('floor.brake_defaults_are_documented',
  BATTLE_LIMITS.wallClockMs === 20 * 60 * 1000 && BATTLE_LIMITS.roundsWithoutResult === 16,
  JSON.stringify(BATTLE_LIMITS))
// Der Default darf die gemessene Erschoepfung nach 8 identischen Runden nicht
// vorwegnehmen, sonst waere `exhausted` faktisch abgeschafft.
ok('floor.brake_default_leaves_exhaustion_alone', BATTLE_LIMITS.roundsWithoutResult > 8, String(BATTLE_LIMITS.roundsWithoutResult))

const brakeRule = wallClockBrake({ startedAt: 0, at: 120_000, round: 4, limits: { wallClockMs: 60_000, roundsWithoutResult: 100 } })
ok('rules.wall_clock_brake_trips_after_limit', brakeRule.tripped === true && brakeRule.kind === 'wall_clock', JSON.stringify(brakeRule))
ok('rules.wall_clock_brake_is_quiet_before_limit',
  wallClockBrake({ startedAt: 0, at: 1_000, round: 1, limits: { wallClockMs: 60_000 } }).tripped === false)
ok('rules.round_brake_trips_at_limit',
  wallClockBrake({ startedAt: 0, at: 0, round: 3, limits: { wallClockMs: 0, roundsWithoutResult: 3 } }).kind === 'rounds')

// Eine Runde ohne Ergebnis, bei der die Uhr ueber die Grenze springt. Der Lauf
// muss nach dieser Runde stehen — nicht endlos weiterlaufen, nicht werfen.
const sameRoundVotes = (round, battle) => {
  const abstainer = (round - 1) % BATTLE_PANEL.length
  return {
    ...battle,
    vote: {
      ...battle.vote,
      ballots: BATTLE_PANEL.map((panel, i) => ({
        role: panel.role,
        vote: i === abstainer
          ? 'abstain'
          : (i - abstainer + BATTLE_PANEL.length) % BATTLE_PANEL.length <= 2 ? 'approve' : 'reject',
        reason: `runde ${round}`,
        model: pins[i].model, provider: pins[i].provider, fingerprint: pins[i].fingerprint,
      })),
      outcome: 'tie',
    },
  }
}

let clockTicks = 0
const clockStart = 1_000_000
const slowRounds = []
const slow = await runBattleFloor({
  catalog, missionId: 'mission-slow', pins,
  clock: () => { clockTicks += 1; return clockStart + (clockTicks - 1) * 600 },
  limits: { wallClockMs: 1000, roundsWithoutResult: 100 },
  resolve: async ({ missionId, round }) => {
    slowRounds.push(round)
    return { battle: sameRoundVotes(round, makeRound(missionId)) }
  },
})
ok('floor.wall_clock_brake_escalates', slow.outcome === 'escalated' && slow.rounds === 2, `${slow.outcome}/${slow.rounds}`)
ok('floor.wall_clock_brake_stops_running', slowRounds.length === 2, `${slowRounds.length} Aufrufe`)
ok('floor.wall_clock_brake_reason_has_time_and_round',
  slow.escalated?.kind === 'wall_clock'
    && /Runde 2/.test(slow.battle.floor.reason || '')
    && /^\d{4}-\d{2}-\d{2}T/.test(slow.battle.floor.brake?.at || '')
    && slow.battle.floor.rounds === 2,
  JSON.stringify(slow.escalated))
ok('floor.wall_clock_brake_waits_for_human', slow.battle.status === 'awaiting_approval' && (() => {
  try { assertBattleCleared(slow.battle); return false } catch { return true }
})())
ok('floor.brake_is_in_the_summary', /Notbremse wall_clock/.test(slow.summary) && /Runde 2/.test(slow.summary), slow.summary)

// Runden-Notbremse: jede Runde neue Information (keine Erschoepfung), aber
// keine Freigabe. Nach der Grenze ist Schluss.
const cappedRounds = []
const capped = await runBattleFloor({
  catalog, missionId: 'mission-capped', pins,
  limits: { wallClockMs: 0, roundsWithoutResult: 3 },
  resolve: async ({ missionId, round }) => {
    cappedRounds.push(round)
    return { battle: sameRoundVotes(round, makeRound(missionId)) }
  },
})
ok('floor.round_brake_escalates', capped.outcome === 'escalated' && capped.rounds === 3, `${capped.outcome}/${capped.rounds}`)
ok('floor.round_brake_reason_names_the_limit',
  capped.escalated?.kind === 'rounds' && /Grenze 3/.test(capped.battle.floor.reason || ''),
  capped.battle.floor.reason)
ok('floor.round_brake_stops_running', cappedRounds.length === 3, `${cappedRounds.length} Aufrufe`)

// Normale Runde unveraendert: Grenzen gesetzt, nicht erreicht, Ergebnis steht.
const normal = await runBattleFloor({
  catalog, missionId: 'mission-normal', pins,
  limits: { wallClockMs: 20 * 60 * 1000, roundsWithoutResult: 16 },
  resolve: async ({ missionId }) => ({ battle: makeRound(missionId) }),
})
ok('floor.normal_round_unchanged_with_limits',
  normal.outcome === 'approved' && normal.rounds === 1 && !normal.escalated && !normal.battle.floor.brake,
  `${normal.outcome}/${normal.rounds}`)

// Ohne Streitfall kein Battle: der Aufruf ist laut, nicht still.
await assert.rejects(() => runBattleFloor({ catalog: null }), /ohne Katalog/)

ok('catalog.sane_default_is_valid', validateCatalog(buildQuestionCatalog({ task: 'Refactor der Tests', mode: 'mission' })).ok === true)

// Der Pfad ist verdrahtet, nicht nur vorhanden: die Stellen, an denen die
// Mission frueher blockte, rufen jetzt die Eskalation. Eine reine Regeltabelle
// ohne Aufrufer waere genau der Fehler, den der Umbau beheben soll.
const advanceSource = readFileSync(new URL('../lib/mission/advance.mjs', import.meta.url), 'utf8')
ok('wired.advance_escalates_instead_of_blocking',
  /escalateOrBlock\(/.test(advanceSource) && !/nicht aufloesbar[\s\S]{0,200}blockMission/.test(advanceSource))
ok('wired.unresolvable_plan_goes_to_battle', /Plan-Abhaengigkeit nicht aufloesbar/.test(advanceSource))
const finishSource = readFileSync(new URL('../lib/orchestrator/turn/finish.mjs', import.meta.url), 'utf8')
ok('wired.manager_round_limit_escalates', /escalateForJob\(turn/.test(finishSource))
const storeSource = readFileSync(new URL('../lib/mission/battle-store.mjs', import.meta.url), 'utf8')
ok('wired.team_meeting_runs_the_floor', /runBattleFloor/.test(storeSource) && /releaseApproved\(/.test(storeSource))
const rulesSource = readFileSync(new URL('../lib/mission/battle-rules.mjs', import.meta.url), 'utf8')
ok('wired.no_budget_abort_in_rules', !/maxRounds\s*[:=]\s*\d/.test(rulesSource) && !/tokenCap|token_cap/.test(rulesSource))

console.log(`\n${passed} PASS, ${failed} FAIL`)
if (failed) process.exit(1)
