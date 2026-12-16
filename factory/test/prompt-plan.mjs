// Beweist die Verdrahtung von promptPlan() in den Rollenaufbau: ohne Budget
// derselbe Byte-Stand wie vor dem Umbau (Baseline-Hash), mit Budget faellt P3
// zuerst, P2 als naechstes, P0 nie.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { listRoles, loadRole, contractReminder, normalizeEol } from '../lib/roles.mjs'
import { planSystemPrompt, selectPromptParts, weightCoverage } from '../lib/weighting.mjs'

// Vor dem Umbau gemessen (orchestrator.mjs, `roleText + '\n' + contractReminder`),
// ueber alle 28 Rollen mit festem Auftragstext. Aendert sich diese Zahl, hat
// sich der Systemprompt geaendert — dann ist der Umbau nicht byte-gleich.
// 2026-12-07 nachgezogen: die Rollentexte wurden in B8.4a absichtlich
// geaendert (doppelte Contract-Belehrung in roles/orchestrator.txt entfernt),
// der alte Hash war seither stale. Der Mechanik-Beweis bleibt scharf:
// planned.text === legacyPrompt (unbudgeted_identical) fuer jede Rolle.
// 2026-12-09 nachgezogen: elf Rollen sind seit dem letzten Hash dazugekommen
// (art-director, main, fuenf git-*, fuenf legacy-*), deshalb 28 -> 39 Rollen und
// ein neuer Hash. Geaendert hat sich der Rollenumfang, nicht die Mechanik: der
// Beweis `planned.text === legacyPrompt` bleibt fuer jede Rolle scharf.
// 2026-12-09 nachgezogen: die fuenf Review-Rollen (gate, crosscheck, red-team,
// evil-twin, static-analyst) nennen jetzt in der ersten Zeile nach dem
// Skillinhalt den Bewertungsmassstab `0-REVIEW-VECTOR-MATRIX.md`. Geaendert hat
// sich der Rollentext, nicht die Mechanik: `prompt.unbudgeted_identical` bleibt
// fuer jede Rolle scharf.
// 2026-12-10 nachgezogen (Integration 0.0.15): `evil-twin` heisst in der Gilde
// „Die Gegenprobe“ mit Domaene `gegenprobe`, die Rolle `crosscheck` traegt ihren
// neuen Text aus der Fremdpruefung. Geaendert hat sich der Rollentext, nicht die
// Mechanik: `prompt.unbudgeted_identical` bleibt fuer jede Rolle scharf und ist
// im selben Lauf gruen.
// 10.12.2026, Merge des Messquellen-Zweigs: dessen Sollwert
// `d6e41f65…` gehoerte zu einem Branch-Stand mit anderem Rollentext. Am
// zusammengefuehrten Baum ist der gemessene Hash `38761ba9…` — der Wert aus der
// Integrationsreihe, nicht der des Zweigs. Die Suite liegt jetzt im Gate,
// deshalb faellt ein veralteter Sollwert sofort auf.

// 10.12.2026: Anzahl und Hash standen hier als Handwert und wurden bei jeder
// neuen Rolle nachgetragen. Jetzt liegt der Sollwert als Tabelle je Rolle in
// `prompt-baseline.json`; berechnet wird sie von
// `factory/tools/prompt-baseline.mjs` (`npm run prompt:baseline -- --grund …`).
// Ein Fehlschlag nennt die Rolle, nicht nur eine Zahl.
import { BASELINE_TASK, readBaseline } from '../tools/prompt-baseline.mjs'
const TASK = BASELINE_TASK

const ROOT = '/tmp/ws'

let failed = 0
let checks = 0
const ok = (name, condition, detail = '') => {
  checks += 1
  if (condition) {
    console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
    return
  }
  failed += 1
  console.error(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
}
const sha = (value) => createHash('sha256').update(value).digest('hex')

// Der Vorher-Stand, wortgleich: Ersetzung auf def.text, dann Contract hinten dran.
const legacyPrompt = (def, role) => `${def.text
  .replaceAll('{{frage}}', TASK)
  .replaceAll('{{auftrag}}', TASK)
  .replaceAll('{{aufgabe}}', TASK)
  .replaceAll('{{befehl}}', TASK)
  .replaceAll('{{muster}}', TASK)
  .replaceAll('{{gate}}', TASK)
  .replaceAll('{{verzeichnis}}', ROOT)
  .replaceAll('{{hinweis}}', '')}\n${contractReminder(role)}`

const roles = await listRoles()
const baselineRoles = readBaseline().roles || {}
const baselineNames = Object.keys(baselineRoles)
ok('prompt.baseline_scope',
  roles.length === baselineNames.length && roles.every((role) => Boolean(baselineRoles[role])),
  `${roles.length} Rollen, Sollwert ${baselineNames.length}`)

const rows = []
const changed = []
const crlfRoles = []
for (const role of roles) {
  const def = await loadRole(role, 'normal', {})
  const contractText = contractReminder(role)
  const planned = planSystemPrompt({
    render: def.render,
    skillText: def.skillText,
    contractText,
    taskText: TASK,
    workspaceRoot: ROOT,
  })
  const legacy = legacyPrompt(def, role)
  const bytes = Buffer.byteLength(planned.text, 'utf8')
  const digest = sha(planned.text)
  rows.push(`${role}\u0000${bytes}\u0000${digest}`)
  if (planned.text.includes(String.fromCharCode(13))) crlfRoles.push(role)
  const entry = baselineRoles[role]
  if (!entry || entry.bytes !== bytes || entry.sha256 !== digest) {
    changed.push(`${role} (${bytes} B statt ${entry?.bytes ?? '—'} B)`)
  }
  if (planned.text !== legacy) {
    ok(`prompt.unbudgeted_identical[${role}]`, false, `${bytes} B statt ${Buffer.byteLength(legacy, 'utf8')} B`)
  }
}
ok('prompt.unbudgeted_identical', rows.length === roles.length, `${rows.length} Rollen verglichen`)
ok('prompt.baseline_sha256', changed.length === 0,
  changed.length ? `geaendert: ${changed.join(', ')}` : `${rows.length} Rollen byte-gleich zum Sollwert`)

// Zeilenenden sind kein Prompt-Inhalt. Auf einem Windows-Checkout liefert
// `skill/*.md` CRLF; ohne Normalisierung waechst jeder Prompt um ein Byte je
// Zeile und der LF-Sollwert wird rot, obwohl sich kein Wort geaendert hat.
// Diese Pruefung ist ohne den Fix auf einem CRLF-Baum rot und mit ihm auf
// beiden Plattformen gruen.
const CR = String.fromCharCode(13)
const LF = String.fromCharCode(10)
ok('prompt.no_crlf_in_prompt', crlfRoles.length === 0,
  crlfRoles.length ? 'CRLF in: ' + crlfRoles.join(', ') : roles.length + ' Rollen ohne CR')
ok('prompt.normalize_eol',
  normalizeEol('a' + CR + LF + 'b' + CR + 'c') === 'a' + LF + 'b' + 'c' &&
  normalizeEol('a' + LF + 'b') === 'a' + LF + 'b',
  'CRLF und einzelnes CR werden zu LF, LF bleibt LF')

// Tier-Reihenfolge: 400 Tokens Budget, vier Bloecke mit je 100 Tokens.
// P0 (30 %) und P1 (30 %) passen, P2 (25 %) passt auf 100, P3 (15 % = 60) nicht.
const synthetic = [
  { id: 'contract', tier: 'P0', text: 'C'.repeat(400) },
  { id: 'role', tier: 'P1', text: 'R'.repeat(400) },
  { id: 'skills', tier: 'P2', text: 'S'.repeat(400) },
  { id: 'context', tier: 'P3', text: 'K'.repeat(400) },
]
const choice = selectPromptParts(synthetic, 400)
ok('prompt.budget_p3_dropped_first', JSON.stringify(choice.dropped.map((d) => d.id)) === '["context"]', `verworfen: ${choice.dropped.map((d) => d.id).join(',') || 'nichts'}`)
ok('prompt.budget_p0_kept', choice.kept.has('contract'))
ok('prompt.budget_counts', choice.budget === 400 && choice.plan.used === 300, `${choice.plan.used}/${choice.budget} Tokens`)

const noBudget = selectPromptParts(synthetic, 0)
ok('prompt.budget_unset_is_unlimited', noBudget.budget === Infinity && noBudget.dropped.length === 0, 'Budget 0 prueft nichts weg')

// P0 wird erzwungen, auch wenn sein Tier-Anteil nicht reicht. Dann muss der
// Contract in `used` stehen; sonst meldet der Report ein Budget, das nie galt.
const forced = selectPromptParts(synthetic, 120)
ok('prompt.budget_forced_contract_counted',
  forced.kept.has('contract') && forced.forcedContractTokens === 100 && forced.used === 100,
  `used=${forced.used} forced=${forced.forcedContractTokens} budget=${forced.budget}`)

// Echter Rollenaufbau mit Budget: Skills fallen zuerst, P0 und P1 bleiben.
const role = roles.includes('basher') ? 'basher' : roles[0]
const def = await loadRole(role, 'normal', {})
const contractText = contractReminder(role)
const bare = def.render({ taskText: TASK, workspaceRoot: ROOT, includeSkills: false })
let dropped = null
// 10er-Schritte: Die Kante zwischen Rolle und Skills liegt bei diesem
// Rollentext zwischen 520 und 543 Tokens. Ein 100er-Raster trifft sie nie und
// meldet dann "kein Budget", obwohl der Planer richtig entscheidet.
for (let budget = 200; budget <= 24000; budget += 10) {
  const planned = planSystemPrompt({
    render: def.render,
    skillText: def.skillText,
    contractText,
    taskText: TASK,
    workspaceRoot: ROOT,
    budgetTokens: budget,
  })
  if (!planned.kept.has('skills') && planned.kept.has('role')) {
    dropped = { budget, planned }
    break
  }
}
ok('prompt.skills_drop_first', Boolean(dropped), dropped ? `Budget ${dropped.budget} Tokens` : 'kein Budget gefunden')
ok('prompt.budget_keeps_role_and_contract', dropped
  ? dropped.planned.text === `${bare}\n${contractText}`
  : false, dropped ? `${Buffer.byteLength(dropped.planned.text, 'utf8')} B ohne Skills` : '—')

// Die Coverage-Aussage zu prompt.budget muss aus dem Code folgen, nicht aus
// dem Wunsch: verdrahtet ist der Plan, wenn der Orchestrator ihn aufruft;
// vollstaendig ueber den Digest-Budgetpfad (P3 existiert bewusst nicht mehr).
// Seit dem Schnitt vom 11.12.2026 baut `turn/context.mjs` den Systemprompt;
// die Fassade enthaelt keine Prompt-Logik mehr.
const orchestratorSource = readFileSync(new URL('../lib/orchestrator/turn/context.mjs', import.meta.url), 'utf8')
const weightingSource = readFileSync(new URL('../lib/weighting.mjs', import.meta.url), 'utf8')
const planningBody = weightingSource.slice(weightingSource.indexOf('export function planSystemPrompt'))
const budgetSpot = weightCoverage().find((spot) => spot.id === 'prompt.budget')
const plannerWired = /planSystemPrompt\(\{/.test(orchestratorSource)
const contextWired = /tier:\s*'P3'/.test(planningBody)
// Seit B5.3 ist P3 bewusst gestrichen: Board-/Session-Kontext wird in Bytes
// ueber sessionDigest()/capabilityInputBytes begrenzt, nicht als Prompt-Tier.
// "connected" ist also nur wahr, wenn der Plan verdrahtet ist, es keine
// P3-Tier mehr gibt und der Digest-Pfad existiert.
const digestBudgeted = /sessionDigest\(/.test(orchestratorSource)
const expectedState = plannerWired && digestBudgeted && !contextWired ? 'connected' : 'partial'
ok('prompt.coverage_claim',
  budgetSpot.state === expectedState && (expectedState === 'connected' || /P3/.test(budgetSpot.gap || '')),
  `${budgetSpot.state} (Code sagt ${expectedState}: plan=${plannerWired}, digest=${digestBudgeted}, P3=${contextWired})`)

console.log(failed === 0 ? `\nPASS  prompt-plan (${checks} Pruefungen, 0 Fehler)` : `\nFAIL  prompt-plan (${failed} Fehler)`)
process.exit(failed === 0 ? 0 : 1)
