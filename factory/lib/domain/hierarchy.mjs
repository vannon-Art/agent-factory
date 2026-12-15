// Eine Wahrheit fuer Delegation und Werkzeug-Grenzen. Diese Datei ist bewusst
// frei von DB-/HTTP-Importen: der Daemon, die Werkzeug-Guards und der optionale
// IDE-Adapter lesen dieselbe Tabelle, ohne eine Datenbank zu oeffnen.
// Der Graph benutzt die Rollen, die auf Platte liegen. Vorher waren 21 von 28
// Rollen unerreichbar: eine Mission konnte "adversarial pruefen" verlangen,
// ohne dass eine Pruefrolle erreichbar war. Die Ebenen bleiben hart, aber jede
// Ebene bekommt die Spezialisten, fuer die sie gebaut ist.
//
// Bewusst NICHT im Baum: gate/preflight/post-commit/publish. Diese Rollen sagen
// in ihrem Profil "kein Ausfuehrungswerkzeug"; sie brauchen ein externes
// Protokoll als Eingabe und wuerden im Baum per Definition blocked
// zurueckgeben. Sie stehen mit Grund in `EXTERNAL_ROLES`.
//
// Jede andere Rollendatei hat einen Auftraggeber. Vorher waren 21 von 39 Rollen
// unerreichbar — darunter alle fuenf Legacy-Charaktere, `main` und
// `art-director`, also Figuren mit Portraet ohne Manager. Der Drift-Test
// (`factory/test/catalog-drift.mjs`) haelt diese Zusage fest.
// `evil-twin` ist der Falsifizierer (Lillith). Bis Phase 3 stand er in keiner
// Liste: eine Mission konnte "adversarial pruefen" verlangen, aber kein Manager
// durfte ihn beauftragen. Er haengt an beiden Ebenen, weil der Plan-Review auf
// Abteilungs- und auf Teamleiterebene stattfinden kann.
export const HIERARCHY = {
  orchestrator: ['department-manager', 'thinker', 'atomizer', 'main', 'art-director'],
  // Planer sind auch unterhalb des Orchestrators erreichbar: in Stufe `plan`
  // sind genau `thinker` und `atomizer` zugelassen, waehrend Manager als
  // Zwischenebene erlaubt sind. Ohne diesen Pfad lief jede Kette
  // Orchestrator -> Abteilungsmanager -> Teamlead in eine Sackgasse, weil der
  // Teamlead keine zulaessige Arbeitsrolle hatte.
  'department-manager': ['team-lead', 'thinker', 'atomizer', 'red-team', 'static-analyst', 'evil-twin',
    'legacy-shinon', 'legacy-vannon', 'legacy-lhytaria', 'legacy-lillith', 'legacy-jenova'],
  'team-lead': ['thinker', 'atomizer', 'code-researcher', 'code-searcher', 'editor', 'crosscheck',
    'test-agent', 'static-analyst', 'compress', 'evil-twin',
    'git-scout', 'git-rebaser', 'git-conflict-thinker', 'git-integrator',
    'basher', 'harden', 'distill', 'harvest', 'kontext', 'reason',
    'synthesize', 'file-picker', 'export-mapper', 'function-mapper',
    // Reserveplatz: ein einzelner Auftrag, wenn keine Fachrolle passt. Die
    // Rolle stand vorher nur als Portraet-Reserve in der UI (`cast.js`) und
    // hatte weder Datei noch Manager; damit war sie ein Name in einer Liste.
    'runner'],
  // Lillith schickt gefundene Punkte zurueck. Sie ist eine eigene Ebene, weil
  // sie delegieren muss und `MANAGER_ROLES` genau das steuert: Werkzeugmenge,
  // Dispatch-Pruefung und Handoff lesen dieselbe Menge. Kinder sind bewusst
  // nur lesende und pruefende Rollen — ein Falsifizierer, der selbst editiert,
  // prueft sich selbst.
  'evil-twin': ['code-researcher', 'code-searcher', 'static-analyst'],
}

export const MANAGER_ROLES = new Set(Object.keys(HIERARCHY))

// Rollen mit Rollendatei, aber ohne Auftraggeber im Baum. Sie brauchen ein
// externes Protokoll als Eingabe (Freigabe, CI, Publish) und wuerden im Baum
// per Definition `blocked` zurueckgeben. Sie sind hier ausdruecklich benannt,
// damit der Drift-Test sie von einer vergessenen Rolle unterscheiden kann:
// jede Rollendatei ist entweder erreichbar oder steht mit Grund in dieser
// Liste. Kein Sitz, kein Portraet, kein Manager.
export const EXTERNAL_ROLES = Object.freeze({
  gate: 'Endabnahme gegen ein externes Gate-Protokoll; kein Ausfuehrungswerkzeug',
  preflight: 'Rechte-Preflight vor Stufe 1; liest ein externes Rechtemodell',
  'post-commit': 'laeuft nach einem Commit, den die Fabrik nicht selbst erzeugt',
  publish: 'Veroeffentlichung nur mit ausdruecklicher Freigabe und Remote',
})

// Schreiben ist keine allgemeine Modellfaehigkeit. Der optionale IDE-Adapter
// (Mensch) laeuft separat und ist hier bewusst nicht enthalten.
export const WRITE_ROLES = new Set(['editor'])

// Freigabe-Scopes sind eine Sicherheitsgrenze, keine UI-Auswahl.
// 'edit' ist die Schreibfreigabe fuer den Editor-Job: sie wird explizit
// erteilt, im Trace protokolliert und im Board-Kontext zugestellt. Sie
// ersetzt keine Rollenpruefung — Schreiben haengt weiter an Rolle und
// workspaceReadOnly (`hooks.mjs`), 'edit' macht die Freigabe nur erteilbar
// und damit pruefbar.
export const RELEASE_SCOPES = new Set(['test', 'test-exec', 'edit'])

// Ein abgebrochener Job ist kein Ergebnis. Er blockiert die Stufe wie ein
// Fehlschlag, statt als "irgendwie terminal" durchgewinkt zu werden.
const FAILED_STATES = new Set(['failed', 'blocked', 'retired', 'complete_with_errors', 'cancelled'])

// Ein Fakt, eine Stelle. Vorher stand diese Liste in vier Dateien, jeweils
// leicht anders — genau daraus entstehen dann Zustaende, die niemand mehr
// als terminal erkennt.
//
// Die Menge enthaelt genau die Zustaende, die `jobs.state` annehmen kann und
// die kein Ergebnis mehr liefern. `invalid_contract` steht bewusst nicht darin:
// das ist ein `jobs.status`, kein Zustand. `outcomeFor()` schreibt fuer einen
// abgelehnten Contract `state = 'complete_with_errors'` und
// `status = 'invalid_contract'` (`orchestrator/turn/finish.mjs:154`). Ein
// Eintrag `invalid_contract` in einer Zustandsliste waere toter Bestand — und
// er stand in `job-ledger.mjs` bis zu diesem Schnitt.
//
// `job-ledger.mjs`, `release/common.mjs` und `domain/transitions.mjs` lesen
// diese eine Menge. `cancelled` ist darin enthalten: ein abgebrochener Job wird
// nie fertig, er darf weder eine Stufe noch ein Release blockieren.
export const TERMINAL_STATES = new Set(['complete', 'failed', 'blocked', 'cancelled', 'complete_with_errors', 'retired'])
export const isTerminalState = (state) => TERMINAL_STATES.has(String(state || ''))

// Exit 96 hat zwei Gesichter, AGENTS.md nennt beide: "blocked/partial".
//   partial        der Job hat geliefert und wartet auf einen Eingang
//                  (`outcomeFor`: state complete_with_errors) — offen, NICHT
//                  gescheitert. Frueher blockte so ein wartendes Blatt den
//                  ganzen Stamm.
//   blocked        der Job hat nicht geliefert (state blocked) — ein Fehlschlag.
// Nur das Warten ist offen. Die Zahl steht hier, damit `isFailedJob` den
// Exit-Zweig nicht blind ueber 96 laufen laesst.
export const OPEN_EXIT = 96
export function isOpenJob(row = {}) {
  if (row.exit === null || row.exit === undefined || Number(row.exit) !== OPEN_EXIT) return false
  return String(row.state || '') !== 'blocked'
}

export function isFailedJob(row = {}) {
  if (isOpenJob(row)) return false
  return FAILED_STATES.has(row.state) ||
    (row.exit !== null && row.exit !== undefined && Number(row.exit) !== 0)
}
