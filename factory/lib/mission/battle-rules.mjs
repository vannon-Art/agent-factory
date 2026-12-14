// Die Regeln des verbindlichen Battles. Reine Funktionen: keine DB, kein Netz,
// keine Uhr, kein Modell. Genau deshalb ist die Entscheidung ohne Daemon
// pruefbar.
//
// Der Unterschied zum alten optionalen Team-Meeting ist die Richtung:
// frueher entschied ein Mensch, ob es weitergeht, und ohne Klick stand der
// Lauf. Jetzt entscheidet die Abstimmung selbst. Ein Veto ist der neue Block:
// es stoppt den Kauf, nicht den Lauf — der Lauf eskaliert.
//
// Zwei Namen, die vorher gefehlt haben:
//
// 1. Veto = Einstimmigkeit der Veto-Sitze. `VETO_THRESHOLD` ist genau die
//    Zahl der Sitze mit Veto-Recht (`TEAM_LEAD_ROLES` in `battle-panel.mjs`,
//    heute zwei: `team-lead` und `department-manager`). Ein einzelner
//    Lead-Reject ist deshalb nur eine Nein-Stimme; erst wenn beide
//    Veto-Sitze rejecten, ist der Kauf gestoppt. "Unabhaengig" heisst im Code
//    nur "zwei verschiedene Rollen" — die Vetos werden aus den
//    Reject-Stimmen dieser Sitze abgeleitet (`teamLeadVetoesFromBallots`),
//    es gibt keine zweite, unabhaengige Pruefung.
//
// 2. Zustimmung = Mehrheit der abgegebenen Ja/Nein-Stimmen UND mindestens
//    die Mehrheit der Sitze (`approvalFloor`: bei 7 Sitzen also 4 Ja). Ein
//    `abstain` ist eine gueltige Stimme: es zaehlt fuers Quorum, aber nicht
//    als Zustimmung. Ohne diese zweite Bedingung hat 1 Ja mit 6 Enthaltungen
//    den Kauf freigegeben, weil nur `approve > reject` gezaehlt wurde. Wird
//    die Mindestzahl verfehlt, ist die Runde `revote`, nicht `approved`.

/**
 * Veto-Schwelle = Zahl der Veto-Sitze. Zwei Vetos bei zwei Veto-Sitzen heisst
 * Einstimmigkeit, nicht "zwei unabhaengige Pruefungen".
 */
export const VETO_THRESHOLD = 2

/**
 * Mindestzahl an Zustimmungen: die Mehrheit der Sitze, bei 7 Sitzen also 4.
 * `abstain` zaehlt hier nicht mit — eine Enthaltung ist keine Zustimmung.
 * Ohne bekannte Sitzzahl (`of` fehlt) gibt es keine Sitzmehrheit zu benennen;
 * dann gilt 1, und die Regel bleibt die reine Mehrheit der Stimmen. Der echte
 * Pfad (`battle-floor.mjs`) reicht immer `of: PANEL_SIZE` ein.
 */
export function approvalFloor(of = null) {
  const seats = Math.trunc(Number(of))
  if (!Number.isFinite(seats) || seats <= 0) return 1
  return Math.floor(seats / 2) + 1
}

/** Die drei Ausgaenge einer Runde. Mehr gibt es nicht. */
export const ROUND_OUTCOMES = Object.freeze(['approved', 'vetoed', 'revote'])

/** Ein Veto braucht Rolle und Begruendung. Namenlos ist es keine Stimme. */
export function normalizeVetoes(vetoes = []) {
  const list = Array.isArray(vetoes) ? vetoes : []
  const seen = new Set()
  const out = []
  for (const entry of list) {
    const role = String(entry?.role || entry?.by || '').trim()
    const reason = String(entry?.reason || entry?.note || '').trim()
    if (!role) continue
    if (seen.has(role)) continue
    seen.add(role)
    out.push({ role, reason: reason.slice(0, 500), blocksPurchase: entry?.blocksPurchase !== false })
  }
  return out
}

/**
 * Stimmen auszaehlen. Kein Wurf bei unvollstaendiger Runde: eine fehlende
 * Stimme ist eine Enthaltung, kein Abbruch. Der alte `tallyVotes` warf bei
 * weniger als fuenf Stimmen — damit hat ein einzelner Netzfehler die ganze
 * Runde gekillt statt sie zu wiederholen.
 */
/**
 * Team-Lead-Vetos aus einer Runde. Ein Team Lead legt sein Veto unabhaengig
 * ein; die Quelle ist seine Ablehnung, nicht die Mehrheit. Rollen, die keinen
 * Bereich fuehren, sind keine Team Leads und zaehlen nicht.
 */
// Die Rollen mit Veto-Recht stehen in der Besetzung, nicht hier: zwei Listen
// waeren zwei Wahrheiten. `team-lead` und `department-manager` sitzen selbst im
// Panel und stimmen wie jeder Sitz — ihre Ablehnung ist ein Veto.
export { TEAM_LEAD_ROLES } from './battle-panel.mjs'

import { TEAM_LEAD_ROLES as SEAT_VETO_ROLES } from './battle-panel.mjs'

export function teamLeadVetoesFromBallots({ ballots = [], teamLeads = SEAT_VETO_ROLES } = {}) {
  const leads = new Set((Array.isArray(teamLeads) ? teamLeads : SEAT_VETO_ROLES).map((role) => String(role)))
  return (Array.isArray(ballots) ? ballots : [])
    .filter((ballot) => leads.has(String(ballot?.role || '')) && String(ballot?.vote || '').toLowerCase() === 'reject')
    .map((ballot) => ({
      role: String(ballot.role),
      reason: String(ballot.reason || 'ohne Begruendung').slice(0, 500),
      blocksPurchase: true,
    }))
}

export function tallyBallots(ballots = []) {
  const list = Array.isArray(ballots) ? ballots : []
  let approve = 0
  let reject = 0
  let abstain = 0
  for (const ballot of list) {
    const vote = String(ballot?.vote || '').toLowerCase()
    if (vote === 'approve') approve += 1
    else if (vote === 'reject') reject += 1
    else abstain += 1
  }
  const total = approve + reject + abstain
  const outcome = approve > reject ? 'approved' : reject > approve ? 'rejected' : 'tie'
  return { approve, reject, abstain, total, outcome }
}

/**
 * Der Schiedsspruch einer Runde. Reihenfolge ist bindend:
 * 1. Eine unvollstaendige Runde ist keine Entscheidung (Quorum).
 * 2. Einstimmigkeit der Veto-Sitze stoppt den Kauf. Das Veto schlaegt die
 *    Mehrheit — sonst waere es nur eine weitere Stimme.
 * 3. Sonst braucht `approved` die Mehrheit der Ja/Nein-Stimmen UND die
 *    Mindestzahl an Zustimmungen (`approvalFloor`). Enthaltungen helfen nur
 *    beim Quorum, nie bei der Zustimmung.
 * 4. Alles andere ist eine neue Runde, kein Ergebnis.
 */
export function adjudicateRound({ ballots = [], vetoes = [], of = null } = {}) {
  const votes = tallyBallots(ballots)
  const valid = normalizeVetoes(vetoes)
  const blocking = valid.filter((entry) => entry.blocksPurchase)
  // Eine unvollstaendige Runde ist keine Entscheidung. Wer nicht geantwortet
  // hat, ist nicht stillschweigend zustimmend. Das ist kein Abbruch: es ist
  // eine neue Runde.
  const quorum = Number.isFinite(Number(of)) && Number(of) > 0 ? Number(of) : null
  const floor = approvalFloor(quorum)
  const incomplete = quorum !== null && votes.total < quorum
  if (incomplete && blocking.length < VETO_THRESHOLD) {
    return {
      outcome: 'revote',
      votes,
      vetoes: valid,
      vetoCount: blocking.length,
      floor,
      reason: `unvollstaendige Runde (${votes.total}/${quorum}); naechste Runde`,
    }
  }
  if (blocking.length >= VETO_THRESHOLD) {
    return {
      outcome: 'vetoed',
      votes,
      vetoes: valid,
      vetoCount: blocking.length,
      floor,
      reason: `${blocking.length} Veto(s) erreichen die Schwelle ${VETO_THRESHOLD} = Zahl der Veto-Sitze (Einstimmigkeit); der Kauf ist gestoppt und der Battle eskaliert`,
    }
  }
  if (votes.approve > votes.reject) {
    if (votes.approve < floor) {
      return {
        outcome: 'revote',
        votes,
        vetoes: valid,
        vetoCount: blocking.length,
        floor,
        reason: `Mehrheit ${votes.approve}:${votes.reject}, aber nur ${votes.approve} von ${floor} noetigen Zustimmungen (${votes.abstain} Enthaltung(en) zaehlen nicht als Zustimmung); naechste Runde`,
      }
    }
    return {
      outcome: 'approved',
      votes,
      vetoes: valid,
      vetoCount: blocking.length,
      floor,
      reason: `Mehrheit ${votes.approve}:${votes.reject} bei ${blocking.length} Veto(s) unter der Schwelle und ${votes.approve}/${floor} Zustimmungen`,
    }
  }
  return {
    outcome: 'revote',
    votes,
    vetoes: valid,
    vetoCount: blocking.length,
    floor,
    reason: `keine Mehrheit (${votes.approve}:${votes.reject}:${votes.abstain}); naechste Runde`,
  }
}

/**
 * Haertung nach jeder Runde. Jeder Einwand wird eine Anweisung fuer die
 * naechste Runde. Nichts wird stillschweigend verworfen: ein Veto ohne
 * Haertung waere eine Runde ohne Lernen.
 */
export function hardenDirectives({ vetoes = [], ballots = [], differences = [], round = 1 } = {}) {
  const directives = []
  for (const veto of normalizeVetoes(vetoes)) {
    directives.push({
      id: `veto:${veto.role}`,
      source: veto.role,
      round,
      text: `Veto von ${veto.role}: ${veto.reason || 'ohne Begruendung'}. Behebe genau diesen Punkt und belege die Behebung.`,
    })
  }
  for (const ballot of Array.isArray(ballots) ? ballots : []) {
    if (String(ballot?.vote || '').toLowerCase() !== 'reject') continue
    const reason = String(ballot?.reason || '').trim()
    if (!reason) continue
    directives.push({
      id: `reject:${ballot.role}`,
      source: String(ballot.role || ''),
      round,
      text: `Ablehnung von ${ballot.role}: ${reason.slice(0, 400)}. Nimm Stellung mit Beleg, nicht mit Zustimmung.`,
    })
  }
  for (const difference of Array.isArray(differences) ? differences : []) {
    const key = String(difference?.key || '').trim()
    if (!key) continue
    directives.push({
      id: `difference:${key}`,
      source: 'protocol',
      round,
      text: `Offene Differenz bei ${key} (${Number(difference.n) || 0}/${Number(difference.of) || 0}). Entscheide sie mit Evidenz.`,
    })
  }
  return directives
}

/**
 * Signatur einer Runde. Sie erkennt Stillstand, ohne einen Zaehler als
 * Abbruchgrund zu erfinden: gleiche Stimmen, gleiche Vetos, gleiche Ausrede
 * sind keine neue Information.
 */
export function roundSignature({ ballots = [], vetoes = [] } = {}) {
  const votes = (Array.isArray(ballots) ? ballots : [])
    .map((ballot) => `${String(ballot?.role || '')}=${String(ballot?.vote || '')}`)
    .sort()
    .join(',')
  const vetos = normalizeVetoes(vetoes).map((entry) => entry.role).sort().join(',')
  return `${votes}|${vetos}`
}

/**
 * Eskalationsstufe nach einem Veto. Eine Eskalation ist kein Zaehler bis zum
 * Abbruch, sondern ein Wechsel der Pruefer: neue Pins, neue Sicht. Erst wenn
 * auch die letzte Besetzung nichts Neues liefert, geht gar nichts mehr.
 */
export function escalationPlan({ level = 0, panelSize = 5 } = {}) {
  const next = Math.max(0, Math.trunc(Number(level) || 0)) + 1
  const size = Math.max(1, Math.trunc(Number(panelSize) || 1))
  return { level: next, exhausted: next > size, reason: next > size ? 'keine neue Besetzung mehr verfuegbar' : 'neue Besetzung' }
}

/**
 * Die eine Entscheidung der Schleife. Kein `maxRounds`, kein Token-Cap: die
 * Runde endet mit einem Ergebnis oder sie laeuft weiter. Stillstand eskaliert,
 * er bricht nicht ab.
 */
export function nextRoundDecision({ outcome, signature, seenSignatures = [], escalation = 0, panelSize = 5 } = {}) {
  if (!ROUND_OUTCOMES.includes(outcome)) {
    throw Object.assign(new Error(`Rundenausgang unbekannt: ${outcome || 'leer'}`), { code: 'battle_round_invalid' })
  }
  if (outcome === 'approved') return { done: true, status: 'approved', escalate: false, reason: 'Ergebnis steht' }
  // Ein Veto stoppt den Kauf und eskaliert den Battle. Der Lauf selbst geht weiter.
  const repeats = seenSignatures.includes(signature)
  const plan = repeats ? escalationPlan({ level: escalation, panelSize }) : { level: escalation, exhausted: false, reason: 'Fortschritt' }
  if (plan.exhausted) {
    return { done: true, status: 'exhausted', escalate: false, reason: 'keine neue Besetzung und kein neuer Beleg — mehr geht nicht' }
  }
  return {
    done: false,
    status: outcome === 'vetoed' ? 'escalated' : 'revote',
    escalate: outcome === 'vetoed' || repeats,
    escalation: plan.level,
    reason: outcome === 'vetoed' ? 'Veto eskaliert den Battle' : 'keine Mehrheit, naechste Runde',
  }
}

/** Kurzfassung fuer Contract und Trace. Keine Rohdaten. */
export function floorSummary({ rounds = 0, outcome = '', vetoCount = 0, escalations = 0, brake = null } = {}) {
  const base = `${rounds} Runde(n), Ausgang ${outcome || 'offen'}, ${vetoCount} gueltige(s) Veto(s), ${escalations} Eskalation(en)`
  // Eine Notbremse steht mit Grund, Zeitstempel und Rundenzahl in der
  // Kurzfassung, weil sie der Grund ist, warum ein Mensch nachsehen muss.
  if (!brake) return base
  return `${base}; Notbremse ${brake.kind}: ${brake.reason} (Runde ${brake.round}, ${brake.at})`
}
