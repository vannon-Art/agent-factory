# Vertragswahrheit (D2/D3) — Review-Loop und Nachbesserung

**Stand:** 20.12.2026
**Art:** Bau-Slice-Auswertung
**Bezug:** `sammel` @ `3b7b58f` (Vertragswahrheit) plus Nachbesserung aus dem Review-Loop (LEAD, A, B); `origin/sammel` stand noch bei `4faaff7`.
**Belege:** Pflichttests `tests/runtime/contract-truth.test.mjs`, `tests/runtime/roles.test.mjs`, `tests/runtime/orchestrator.test.mjs`; Mutanten `tests/mutation/gaps.json`; Codeanker `factory/roles/gate.txt`, `factory/roles/test-agent.txt`, `factory/runtime/evidence.mjs`, `factory/runtime/turn.mjs`, `factory/delivery/report.mjs`.
**Status:** erledigt — Nachbesserung committet; die Schlusspruefung durch A vor dem Push steht aus.

## 1. Befunde aus dem Loop

1.1 (P1) **Whitelist driftet:** `DEFAULT_CHECK_WHITELIST` in `factory/runtime/evidence.mjs`
ist die Quelle; der Orchestrator-Brief leitete daraus ab, `factory/roles/gate.txt`
und `factory/roles/test-agent.txt` schrieben die fuenf Pfade aber woertlich, und
`tests/runtime/roles.test.mjs` pruefte gegen ein Literal-Array. Kein Test
verglich Prompt und Konstante. In `gate.txt` stand zusaetzlich das Zahlenwort
„fuenf“, das bei jeder Listenänderung veraltet.

1.2 (P2) **Unbenannter `passed`-Eintrag:** `turn.mjs` verwirft leere Namen in
`invalidTests` per `.filter(Boolean)`. Ein `passed` ohne Namen zaehlt dort
nicht als ungueltig; die Luecke war nur durch `testProblems` in
`factory/delivery/report.mjs` geschlossen (der Lauf endet `failed` mit
`delivery_failed`, Exit 99), und kein Pflichtfall pinnte das.

1.3 (P1) **Belegzahlen ohne Auswertung:** Der Commit-Rumpf von `3b7b58f`
nannte „80/80 gezielte Faelle“ und „7/7 Mutanten“. Eine datierte Auswertung
gab es nicht.

1.4 (P1) **Drift-Test ohne toetenden Mutanten:** Ohne Mutant auf eine
Whitelist-Zeile im Prompt ist der Drift-Test nur gruen, nie bewiesen rot.

1.5 (P2) **Erwarteter Ausgang des Leernamen-Falls:** Ein Test, der nur „nicht
complete“ prueft, liesse einen Wechsel auf `partial` durch; gepinnt werden
muss `state: failed`, Exit 99, `code: delivery_failed`, keine Lieferung.

## 2. Nachbesserung (ein Batch)

2.1 `factory/roles/gate.txt` sagt „Diese Pfade“ statt „fuenf Pfade“;
die Listen selbst bleiben Text (die Runtime setzt keine Platzhalter in Rollen).
2.2 `tests/runtime/roles.test.mjs` importiert `DEFAULT_CHECK_WHITELIST` und
prueft in `runtime.roles.whitelist_matches_evidence_constant`, dass die im
Prompt genannten `tests/…`-Pfade genau der Konstante entsprechen und kein
Zahlenwort im Prompt steht; `runtime.roles.no_invented_tests` und
`tests/runtime/orchestrator.test.mjs` schleifen ueber die Konstante statt
ueber ein Literal.
2.3 Neuer Pflichtfall `runtime.truth.nameless_passed_claim_fails` in
`tests/runtime/contract-truth.test.mjs`: `passed` ohne Namen endet `failed`,
Exit 99, `code: delivery_failed`, ohne abgelegte Lieferung.
2.4 Drei neue Mutanten in `tests/mutation/gaps.json`:
`gaps.test_agent_prompt_drops_whitelist_path`,
`gaps.gate_prompt_drops_whitelist_path`, `gaps.report_nameless_test_allowed`.

## 3. Messwerte vom 20.12.2026

- Gezielt: drei Testdateien (`runtime/contract-truth.test.mjs`,
  `runtime/roles.test.mjs`, `runtime/orchestrator.test.mjs`), 27 Faelle,
  27 bestanden.
- Breit: `runtime`, `delivery`, `core` zusammen 55 Dateien, 477 Faelle,
  477 bestanden. Zwei Workspace-Dateien liefen im 30-s-Default in den Timeout
  und im isolierten Nachlauf mit 120 s gruen (20 Faelle); das ist die bekannte
  Windows-Last, kein Befund dieses Slices.
- Mutation: die drei neuen Mutanten getoetet; die sieben Mutanten aus
  `3b7b58f` erneut einzeln geprueft, 7/7 getoetet.
- Die „80/80“ aus dem Rumpf von `3b7b58f` sind nicht reproduzierbar
  dokumentiert (welche Scopes gemeint waren, steht nicht dabei); die
  Nachmessung oben deckt die betroffenen Scopes ab und widerspricht ihnen
  nicht.

## 4. Offen

- D4 (`REVIEW-UNABHAENGIGKEIT.md`, M3) bleibt ungebaut.
- Die Rollen-Prompts tragen die Whitelist weiter als Text; ein Generator
  waere ein eigener Slice.
