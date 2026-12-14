// Der Retry sagt, was fehlt. Vorher hoerte das Modell nur "Block korrigieren"
// und wiederholte denselben Befund. Diese Datei haelt beides: den Auftrag fuer
// die naechste Runde und die Entscheidung, ob ein Fehler ein benanntes Feld ist
// und damit eine gezielte Reparaturrunde verdient.

// Ein benanntes Feld ist reparierbar: `Feld: board.checked`,
// `findings[0].problem fehlt`, ein fehlender CONTRACT-Block. Ein fehlendes
// Feld ist kein Grund, einen Teilbaum zu toeten.
export function repairableField(problem) {
  const text = String(problem || '')
  if (!text) return null
  if (/keinen Kind-Job/.test(text)) return 'delegation'
  const named = text.match(/Feld: ([A-Za-z_$][\w$.[\]]*)/)
  if (named) return named[1]
  if (/CONTRACT-Block fehlt/.test(text)) return 'CONTRACT'
  return null
}

const CONTRACT_SHAPE = 'Pflicht: role, status (complete|complete_with_warnings|partial|blocked|invalid_input|invalid_output), summary, evidence (Array), board {state, summary, openTasks, knownIssues, checked, handoff}.'

export function correctionFor(problem) {
  const text = String(problem || '')
  const field = repairableField(text)
  if (/keinen Kind-Job/.test(text)) {
    return `Dein CONTRACT ist ungueltig: ${text}. Delegiere jetzt per dispatch_job oder dispatch_jobs mindestens einen Kind-Job und liefere erst danach einen Contract. Ein Report ohne Delegation zaehlt nicht.`
  }
  if (/missing_input|ohne Eingang/.test(text)) {
    return `Dein CONTRACT ist ungueltig: ${text}. Fehlt dir ein Eingang, nenne ihn maschinell als missing_input {kind: secret|permission|decision|artifact, id, check: env:NAME|file:PATH|permission:ID|decision:ID}. Fehlt dir nichts, liefere ein Ergebnis statt einer Frage.`
  }
  if (/Erkundung ohne|Schreibrolle ohne/.test(text)) {
    return `Dein CONTRACT ist ungueltig: ${text}. Ein Befund braucht pruefbare Evidenz als datei:zeile (Datei und Zeile muessen existieren) oder eine Messung {value, unit, source}. Erfinde keinen Beleg.`
  }
  if (/board\.checked nennt unbekannte Rolle/.test(text)) {
    const known = String(text).match(/bekannt: (.*)\)$/)?.[1] || ''
    return `Dein CONTRACT ist ungueltig im Feld board.checked: ${text}. Nenne in board.checked nur Rollen aus dieser Liste: ${known}. Ein Name ausserhalb der Liste ist erfunden und wird abgelehnt; die uebrigen Felder bleiben unveraendert.`
  }
  if (/^CONTRACT/.test(field)) {
    return `Deine Antwort enthielt keinen lesbaren CONTRACT-Block (${text}). Setze ans Ende deiner Antwort genau eine Zeile \`CONTRACT:\` und darunter genau einen JSON-Block. ${CONTRACT_SHAPE}`
  }
  if (field) {
    return `Dein CONTRACT ist ungueltig im Feld ${field}: ${text}. Liefere denselben Report erneut und ergaenze genau dieses Feld (${field}) mit einem nichtleeren Wert. Aendere sonst nichts.`
  }
  return `Dein CONTRACT-Block ist ungueltig: ${text}. Liefere denselben Report erneut, nur mit korrigiertem CONTRACT-Block.`
}
