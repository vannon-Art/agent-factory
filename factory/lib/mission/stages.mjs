// Stufendefinitionen einer Mission und ihre Ableitungen. Daten plus zwei
// Leser aus der DB; kein Lock, kein Missionszustand. Dieses Modul importiert
// mission.mjs NICHT, damit der Lebenszyklus es ohne Zyklus benutzen kann.
import { all } from '../db.mjs'
import { shapeGuide } from '../intake/classify.mjs'
import { splitMechanical } from '../atomizer.mjs'
import { BATTLE_STAGE } from './battle.mjs'
import { preflightBlock } from './preflight.mjs'
import { baselineNote } from './baseline-note.mjs'

export { BATTLE_STAGE } from './battle.mjs'

export const MISSION_STAGES = [
  {
    id: 'plan',
    title: 'Planung',
    instruction: 'Zerlege das Ziel zuerst mechanisch mit der Runtime (`atomizer.mjs`): explizite Listen, Dateien und belegte Sätze. Dein erster Zug delegiert die Planung an einen Abteilungsmanager — nur Delegation, noch kein Plan-Contract. Den maschinenlesbaren Plan liest die Runtime danach aus dem Kind-Ergebnis (oder aus dem mechanischen Split); dein Abschluss-Contract nach der Rückkehr des Kindes darf ihn als `plan.steps[]` spiegeln (id mit Stufen-Präfix, z.B. `implement:api`, title, purpose, depends_on[], expected_result, acceptance), muss es aber nicht. Kein Code, kein Edit. Ohne Kind gibt es keinen Plan: ohne Delegation endet die Stufe als Fehlversuch.',
  },
  {
    id: 'plan-review',
    title: 'Falsifizierung des Plans (Lillith)',
    // Die Quelle steht unten im Prompt: der Plan aus dem Contract der
    // Planstufe. Vorher bekam der Pruefer nur den gekuerzten Verlaufstext,
    // also genau das, was er falsifizieren sollte, nicht.
    instruction: 'Bevor der Plan angenommen wird, falsifiziert `evil-twin` ihn gegen die Vision: Welche Annahme ist unbelegt? Welcher Schritt hat keine pruefbare Abnahme? Welcher Punkt ist nicht konkret genug, um ihn zu delegieren? Delegiere an einen Abteilungsmanager und dieser an `evil-twin`; red-team und static-analyst pruefen zusaetzlich. Der maschinenlesbare Plan (`plan.steps[]`) steht unten im Prompt, gelesen aus dem persistierten Plan der Planstufe — er ist die Quelle, nicht der Verlaufstext. Das Urteil gehoert in den Contract als `verdict` mit `findings` (severity, problem, required_correction). `verdict: block` haelt den Plan auf: die offenen Punkte gehen als neue Planungsrunde zurueck. Kein Code in dieser Stufe. Fehlt der Plan im Prompt, meldest du das als `finding` mit `verdict: pass_with_notes`: ein fehlender Plan ist ein Befund, kein Block und kein Stufenfehler — dann traegt die feste Stufenfolge den Lauf allein. Verdict `block` ist genau fuer Falsifikationen da, nicht fuer eine fehlende Quelle.',
  },
  {
    id: 'implement',
    title: 'Implementierung',
    instruction: 'Lass die Arbeitspakete implementieren. Delegiere an einen Abteilungsmanager; Teamleads führen Entwickler/QA. Du editierst nicht selbst.',
  },
  {
    id: 'adversarial-review',
    title: 'Adversarialer Review',
    instruction: 'Lass Implementierung und Tests adversarial prüfen. Delegiere an einen Abteilungsmanager; kein eigener Edit.',
  },
  {
    id: 'harden',
    title: 'Härtung',
    instruction: 'Lass die gefundenen Schwachstellen und offenen Risiken härten und erneut prüfen. Delegiere an einen Abteilungsmanager.',
  },
  {
    id: 'final-gate',
    title: 'Endabnahme',
    instruction: 'Lass die Endabnahme mit Evidenz, Tests und offenen Grenzen durchführen. Delegiere an einen Abteilungsmanager. Melde complete nur mit belegter Abnahme.',
  },
  {
    // Gate-Stufe, kein Modelljob: `advance.mjs` reicht hier nur einen
    // Release-Intent weiter. Ein Prompt waere eine Anweisung an niemanden.
    id: 'push',
    title: 'Push',
    gate: true,
  },
]

// Eine Stelle beantwortet "kennt die Runtime diese Stufe". Pflichtstufen
// behalten ihren Index; der Vorlauf (Team-Meeting) ist bekannt, steht aber vor
// Index 0 und meldet `prelude: true` mit `index: -1`. Vorher lasen drei Stellen
// ihre eigene Wahrheit: `missions.stage` traegt 'team-meeting', `MISSION_STAGES`
// kennt die ID nicht, und `stageIndexOf` lieferte -1 — aus einem Zustand, den
// `startMission` selbst schreibt, wurde "Stufe unbekannt" und ein 400.
export function stageDefinition(stageId) {
  const id = String(stageId || '')
  const index = MISSION_STAGES.findIndex((entry) => entry.id === id)
  if (index >= 0) return { ...MISSION_STAGES[index], index, prelude: false }
  if (id === BATTLE_STAGE.id) return { ...BATTLE_STAGE, index: -1, prelude: true }
  return null
}

// Der Push ist ein Release-Gate mit konfiguriertem Remote, kein Modellschritt.
// Diese Zeile ist der Text, den die Stufe als Gate traegt.
export const PUSH_GATE_TEXT = 'Release-Gate: Push nur mit konfiguriertem Git-Remote und ausdruecklicher Freigabe. Kein Modelljob.'

// Das Team-Meeting ist ein optionaler Vorlauf, kein achter Pflichtschritt.
// Die sieben Stufen und ihre Indizes bleiben stabil. Ein Aufrufer, der den
// Battle will, startet ihn ueber `startMission({ battle: true })` in
// `mission.mjs` — dort stehen Katalog-Guard, Pin-Plan und das Einordnen des
// Team-Meeting-Jobs. `promptFor` bleibt fuer die Pflichtstufen zustaendig.
// Frueher stand hier eine Funktion `missionStartStage`, die genau das
// versprach, aber keinen Aufrufer hatte; geloescht statt verdrahtet, weil
// `startMission` die Entscheidung schon traegt.

// Welche Spezialisten eine Stufe tatsaechlich braucht. Vorher war das nur ein
// Satz Prosa ("adversarial pruefen") bei identischer Rollenmenge fuer alle
// Stufen; jetzt steht die Rollenabsicht im Prompt und der Graph kann sie tragen.
// Die Stufe nennt ihre Rollen im Prompt. Damit sie auch als Pruefung gilt,
// liest sie der Dispatch-Guard; sonst bleibt "kein Code" eine Bitte.
export const STAGE_ROLES = {
  'team-meeting': BATTLE_STAGE.panel,
  plan: ['thinker', 'atomizer'],
  'plan-review': ['evil-twin', 'red-team', 'static-analyst'],
  implement: ['code-researcher', 'code-searcher', 'editor', 'crosscheck', 'test-agent'],
  'adversarial-review': ['red-team', 'static-analyst', 'crosscheck'],
  harden: ['editor', 'test-agent', 'static-analyst'],
  'final-gate': ['crosscheck', 'static-analyst'],
  push: [],
}

// Jede Kuerzung traegt ihren Grund und ihre Groesse. Ein Auszug ohne Marker
// ist eine Luege ueber die Vollstaendigkeit.
export function cutMarked(text, limit) {
  if (text.length <= limit) return text
  return `${text.slice(0, limit)}\n[… ${text.length - limit} Zeichen gekuerzt; vollstaendig in jobs.result]`
}

// Der Pruefer braucht die Quelle, nicht ihren Auszug. Deshalb steht der Plan
// als JSON im Prompt: jeder Schritt, jedes Feld, ungekuerzt in der Struktur.
// Gekuerzt wird nur ein einzelnes Feld, und jede Kuerzung traegt ihren Marker
// mit der Herkunft (Contract des Plan-Jobs), nicht mit einem anderen Ort.
const PLAN_FIELD_LIMIT = 600
const markPlanField = (value) => {
  const text = String(value ?? '')
  if (text.length <= PLAN_FIELD_LIMIT) return text
  return `${text.slice(0, PLAN_FIELD_LIMIT)} [… ${text.length - PLAN_FIELD_LIMIT} Zeichen gekuerzt; vollstaendig im Contract des Plan-Jobs]`
}

export function renderPlanBlock(plan, { revision = null } = {}) {
  const steps = Array.isArray(plan?.steps) ? plan.steps : []
  if (!steps.length) {
    return [
      'MASCHINENLESBARER PLAN: keiner im Contract der Planstufe.',
      'Das ist ein Befund (`findings`), kein Block und kein Stufenfehler: melde es mit `verdict: pass_with_notes`, dann traegt die feste Stufenfolge den Lauf.',
    ].join('\n')
  }
  const data = {
    revision,
    steps: steps.map((step) => ({
      id: markPlanField(step?.id),
      title: markPlanField(step?.title),
      purpose: markPlanField(step?.purpose),
      depends_on: Array.isArray(step?.depends_on) ? step.depends_on.map((dep) => markPlanField(dep)) : [],
      expected_result: markPlanField(step?.expected_result),
      acceptance: markPlanField(step?.acceptance),
    })),
  }
  return [
    `MASCHINENLESBARER PLAN (Revision ${revision ?? '?'}, ${steps.length} Schritte, Struktur vollstaendig):`,
    JSON.stringify(data, null, 2),
  ].join('\n')
}

// `step` ist der Plandatensatz dieser Stufe (mission_steps). Bis Phase 2 wurde
// er nach dem Plan geschrieben und nie gelesen: `expected_result` und
// `acceptance` standen 18/18 in der Tabelle und in keinem Prompt. Der Schritt
// gewinnt gegen die Mission — er ist die konkrete Abnahme dieser Stufe; die
// Mission ist der Fallback, wenn der Plan keinen Schritt nennt.
// `plan` ist die Quelle der Pruefstufe: der maschinenlesbare Plan aus dem
// Contract des Plan-Jobs. `undefined` heisst "kein Plan erwartet", `null`
// heisst "erwartet, aber keiner da" — der Unterschied steht im Prompt.
export function promptFor(mission, index, previous = [], step = null, { plan = undefined } = {}) {
  const stage = MISSION_STAGES[index]
  // Eine Gate-Stufe ist kein Modelljob. Wer sie hier einordnet, bekommt die
  // Wahrheit statt einer Anweisung an niemanden.
  if (stage.gate) {
    return [
      `AUTONOME MISSION ${mission.id} · GATE-STUFE: ${stage.title}`,
      '',
      PUSH_GATE_TEXT,
      'Diese Stufe wird von der Runtime geprueft; es gibt keinen Modellprompt.',
    ].join('\n')
  }
  const roles = STAGE_ROLES[stage.id] || []
  const shape = mission.work_shape || mission.workShape || 'standard'
  const acceptance = String(step?.acceptance || mission.acceptance || '').trim()
  const history = previous.length
    ? previous.map((p) => `- ${p.stage}: ${cutMarked(String(p.result || ''), 4000)}`).join('\n')
    : '- keine Vorphase'
  // Die Plan-Stufe bekommt den mechanischen Split der Runtime als Startpunkt.
  // Das ist kein Modellaufruf; die semantische Ergaenzung bleibt dem Atomizer
  // mit Budget vorbehalten.
  const mechanical = stage.id === 'plan'
    ? splitMechanical(mission.goal, { context: mission.scope })
    : null
  const splitLines = !mechanical ? [] : mechanical.ok ? [
    '',
    'MECHANISCHER SPLIT DER RUNTIME (deterministisch, ohne Modell):',
    ...mechanical.steps.map((step) => `- ${step.id}: ${step.title}${step.depends_on.length ? ` (nach ${step.depends_on.join(', ')})` : ''}`),
    `Herkunft: ${mechanical.confidence}. Nutze diesen Split, wenn er das Ziel abdeckt.`,
    '',
  ] : [
    '',
    `MECHANISCHER SPLIT: keine belastbare Zerlegung (${mechanical.reason}).`,
    'Die Zerlegung bleibt offen; delegiere die Planung an den Abteilungsmanager.',
    '',
  ]
  // Rechte stehen als Zustand direkt nach dem Ziel: bevor der Agent ueber
  // Aufgaben nachdenkt, weiss er, womit er arbeiten darf. Fehlt der Preflight
  // (Altbestand), bleibt der Prompt wie vorher — keine erfundene Erlaubnis.
  const rights = preflightBlock(mission.rights)
  // Die gepruefte Basis steht im Prompt. Ohne diesen Satz arbeitet das Modell
  // auf einem Stand, den niemand genannt hat.
  const baseline = baselineNote(mission.id)
  return [
    `AUTONOME MISSION ${mission.id} · STUFE ${index + 1}/${MISSION_STAGES.length}: ${stage.title}`,
    '',
    `CEO-ZIEL: ${mission.goal}`,
    `ARBEITSFORM: ${shape} — ${shapeGuide(shape)}`,
    ...(rights ? ['', rights] : []),
    ...(baseline ? ['', baseline] : []),
    '',
    ...(mission.scope ? [`SCOPE (Revision ${mission.revision || 1}): ${mission.scope}`] : []),
    ...(step?.title ? [`PLAN-SCHRITT: ${step.title}`] : []),
    ...(step?.purpose ? [`ZWECK: ${step.purpose}`] : []),
    ...(step?.expected_result ? [`ERWARTETES ERGEBNIS: ${step.expected_result}`] : []),
    ...(acceptance ? [`ABNAHME: ${acceptance}`] : []),
    '',
    `AUFTRAG DIESER STUFE: ${stage.instruction}`,
    '',
    ...(plan === undefined ? [] : [renderPlanBlock(plan, { revision: Number(mission.revision) || 1 }), '']),
    ...splitLines,
    'Du bist der Lead Developer und Projektmanager. Du löst nichts selbst: du delegierst per dispatch_job (einzeln) oder dispatch_jobs (1–12 Jobs atomar) an einen Abteilungsmanager; dieser delegiert an Teamleads; Teamleads an Entwickler/QA.',
    `Rollen fuer diese Stufe (ueber die Ebenen): ${roles.length ? roles.join(', ') : 'keine (Gate-Stufe)'}.`,
    'Pflicht: scope und acceptance im Contract. Die Stufe ist erst fertig, wenn der komplette delegierte Job-Baum terminal und fehlerfrei ist.',
    'Pflicht: mindestens EIN Zwischenbericht pro Stufe per report_progress — sobald der erste Kind-Job terminal ist oder ein Blocker auftaucht. Ein Bericht ohne Delegation zaehlt nicht.',
    'Der Nutzer kann dir jederzeit eine NACHRICHT schicken; sie kommt als User-Message. Behandle sie als verbindliche Scope-Korrektur: passe die Delegation an, statt den alten Auftrag zu wiederholen. Aenderst du den Scope dadurch, gehoert das in den Contract.',
    'Was nicht in dein Prompt-Budget passt, wird als ausgelassen markiert. Lies es per read_job_result (Jobs deines Auftragsbaums), statt es zu erfinden.',
    'Kein Push in dieser Stufe. Keine erfundenen Testergebnisse.',
    '',
    'BISHERIGE STUFEN:',
    history,
  ].join('\n')
}

export function stageRows(missionId) {
  // Das Ergebnis der Vorstufe steht am Job, nicht an der Stufe: ohne den
  // Join las der Prompt-Verlauf `p.result` aus einer Spalte, die es nie gab
  // — die Vorstufen-Ergebnisse fehlten still in jedem Folge-Prompt.
  return all(
    `SELECT ms.*, j.result AS result FROM mission_stages ms
     LEFT JOIN jobs j ON j.id = ms.job_id
     WHERE ms.mission_id = ? ORDER BY ms.rowid ASC`,
    missionId,
  )
}

export function stageOutputs(jobId) {
  const rows = all(
    `WITH RECURSIVE tree(id) AS (
       SELECT id FROM jobs WHERE id = ?
       UNION ALL
       SELECT j.id FROM jobs j JOIN tree t ON j.parent_id = t.id
     )
     SELECT id, role, state, result_preview FROM jobs WHERE id IN (SELECT id FROM tree) AND result_preview <> ''
     ORDER BY rowid ASC`,
    jobId,
  )
  const budget = 8000
  const markerReserve = 700
  let total = 0
  const parts = []
  const omitted = []
  for (const row of rows) {
    const text = cutMarked(String(row.result_preview || ''), 1600)
    if (!text) continue
    const line = `[${row.role}] ${text}`
    // Frueher: break. Ab dem sechsten Ergebnis fiel der Rest still raus, und
    // die naechste Stufe hielt den Auszug fuer den ganzen Baum.
    if (total + line.length > budget - markerReserve) {
      omitted.push(`${row.role}:${row.id}/${row.state}`)
      continue
    }
    parts.push(line)
    total += line.length
  }
  if (omitted.length) {
    parts.push(`[${omitted.length} ERGEBNISSE AUSGELASSEN: ${omitted.join(', ')} — vollstaendig in jobs.result des jeweiligen Jobs. Als offen behandeln, nicht als erledigt.]`)
  }
  return parts.join('\n')
}
