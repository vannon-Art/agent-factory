// Substanzprüfung für Berichte: eine Kompression ist Buchhaltung, kein Bericht.
//
// Die Verdichtung bleibt unverändert (kleineres Fenster, Digest im Kontext).
// Aber nur wenn im Verdichteten etwas liegt, das eine Entscheidung, einen neuen
// Befund, ein Hindernis, eine gekippte Prüfung oder eine Abnahme trägt, wird
// daraus ein Zwischenbericht – und nur dann öffnet sich ein Fenster.
//
// Kein Bericht bei: Rundenwechsel, Modellwechsel zur Verdichtung allein,
// „Kontext gesichert", Byte-Bilanz, reine Zähler. Diese Zahlen stehen weiter
// in `context_compressions` und im Trace – sie sind Beleg, nicht Erzählung.
//
// Die Prüfung läuft im Code, nicht als Prompt-Bitte. Eingaben sind die
// belegten Zeilen des Digests (`evidence` plus Digest-Zeilen) und der laufende
// Job/dessen Contract, soweit vorhanden. Rückgabe: { ok, reasons[], voiceRole }.
// `voiceRole` ist die canonical Rolle des Jobs; die fünf Stimmen sind in
// `factory/ui/cast.js` (CORE) und `factory/ui/job-report.js` gebunden – hier
// wird keine zweite Wahrheit erfunden, nur ausgelöst oder geschwiegen.

const DECISION = /\b(entscheidung|entschieden|beschlossen|freigegeben|abgenommen|abnahme|akzeptiert|gate|freigabe)\b/i
const FINDING = /\b(neuer befund|befund|ursache gefunden|wurzelursache|root cause|belegt:|nachgewiesen)\b/i
const HINDER = /\b(blockiert|blocker|hindernis|can'?t|cannot|nicht moeglich|kein weg|deadlock|festgefahren)\b/i
const FAILED_CHECK = /\b(permission denied|unauthorized|401|403|404|422|500|502|503|fehlercode|exit [^0]|fehlgeschlagen|failed|fehler|error)\b/i
const ACCEPTANCE = /\b(abnahme|akzeptiert|fertig gemeldet|complete|abgeschlossen)\b.*\b(beleg|evidence|geprueft|bestanden)\b|\b(bestanden|test.*gruen|pruefung.*bestanden|alle tests)\b/i

// Reine Verdichtungs-Zeilen dürfen nie allein einen Bericht auslösen.
const BOOKKEEPING_ONLY = /KONTEXT VERDICHTET|aeltere Nachricht\(en\)|zusammengefasst\s*\(|Tool-Ergebnis\(se\)|Assistant-Antwort\(en\)|vollstaendigen Daten bleiben|nächste Runde zusammengeführt|Kontext wurden auf .* verdichtet/i

function textOf(value) {
  if (value == null) return ''
  return String(value)
}

function linesFrom(messages = []) {
  const out = []
  for (const m of Array.isArray(messages) ? messages : []) {
    const t = textOf(m?.content)
    for (const raw of t.split(/\r?\n/)) {
      const line = raw.replace(/^\s*-\s*/, '').trim()
      if (line.length >= 4) out.push(line)
    }
  }
  return out
}

function classifyLine(line) {
  const hits = []
  if (DECISION.test(line)) hits.push('decision')
  if (FINDING.test(line)) hits.push('finding')
  if (HINDER.test(line)) hits.push('hindrance')
  if (FAILED_CHECK.test(line)) hits.push('failed_check')
  if (ACCEPTANCE.test(line)) hits.push('acceptance')
  return hits
}

// Reine Funktion. Kein DB-Zugriff, kein Netz.
export function assessCompressionSubstance({ evidence = [], digest = '', messages = [], job = null, contract = null } = {}) {
  const candidates = [
    ...(Array.isArray(evidence) ? evidence : []),
    ...String(digest || '').split(/\r?\n/).map((l) => l.replace(/^\s*-\s*/, '').trim()).filter(Boolean),
    ...linesFrom(messages),
  ]
  const reasons = new Set()
  const hits = []
  for (const line of candidates) {
    const text = textOf(line)
    if (!text || BOOKKEEPING_ONLY.test(text)) continue
    const kinds = classifyLine(text)
    if (kinds.length) {
      hits.push({ line: text.slice(0, 260), kinds })
      for (const k of kinds) reasons.add(k)
    }
  }

  // Contract/Job-Zustand zählt als Substanz, wenn er belegt ist.
  const c = contract && typeof contract === 'object' ? contract : null
  const status = String(c?.status || job?.state || job?.status || '').toLowerCase()
  if (c?.acceptance && String(c.acceptance).trim()) reasons.add('acceptance')
  if (['failed', 'blocked', 'error', 'invalid_contract'].includes(status)) reasons.add('failed_check')
  if (status === 'complete' && (Array.isArray(c?.evidence) && c.evidence.length)) reasons.add('acceptance')
  if (Array.isArray(c?.board?.knownIssues) && c.board.knownIssues.length) reasons.add('hindrance')
  if (Array.isArray(c?.board?.openTasks) && c.board.openTasks.length && status === 'blocked') reasons.add('hindrance')

  const ok = reasons.size > 0
  return {
    ok,
    reasons: [...reasons],
    // Belegte Zeilen für den Bericht (ohne Buchhaltung). Begrenzt wie bisher.
    lines: hits.slice(0, 8).map((h) => h.line),
    hits: hits.slice(0, 8),
  }
}

// `compressionHasSubstance` stand hier "für Server-Route und Store" und hatte
// weder Route noch Store als Leser. Die Prüfung ist `assessCompressionSubstance`;
// eine Hülle, die niemand ruft, macht daraus keine zweite Tür.
