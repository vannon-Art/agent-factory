// Die Skills sind keine Texte mehr: jedes Markdown-Skill hat ein Skript, das
// die Ausgabe gegen denselben Vertrag prueft. Dieser Lauf belegt drei Dinge:
// alle 19 sind da, ein guter Beleg geht durch, ein schlechter wird mit einem
// benannten Verstoss abgelehnt.
//
// Eigenstaendig: `node factory/test/skill-scripts.mjs`.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  SKILL_IDS, SKILL_SCRIPTS, hasSkill, runSkill, runSkillSet, scriptsForRole, skillIdFromRef,
} from '../lib/skills/runtime/index.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(here, '..', '..')

const results = []
const check = (name, faults = [], detail = '') => results.push({ name, ok: faults.length === 0, faults, detail })

const EXPECTED = [
  'acceptance-contract', 'adversarial-review', 'context-compression', 'context-map',
  'cross-source-synthesis', 'evidence-report', 'execution-evidence', 'export-inventory',
  'factory-daemon', 'function-graph', 'git-branch-inventory', 'git-conflict-resolution',
  'git-integration-order', 'git-rebase-safety', 'output-contract', 'paths-only',
  'search-hits', 'task-dossier', 'unified-diff',
]

const codes = (output) => (Array.isArray(output?.violations) ? output.violations : []).map((entry) => entry.code)

// ---------------------------------------------------------------- Katalog
{
  const faults = []
  if (SKILL_IDS.length !== 19) faults.push(`${SKILL_IDS.length} statt 19 Skripte`)
  for (const id of EXPECTED) if (!SKILL_SCRIPTS[id]) faults.push(`fehlt: ${id}`)
  for (const id of SKILL_IDS) {
    const script = SKILL_SCRIPTS[id]
    if (!script?.meta) { faults.push(`${id}: meta fehlt`); continue }
    if (script.meta.id !== id) faults.push(`${id}: meta.id = ${script.meta.id}`)
    if (!script.meta.purpose) faults.push(`${id}: purpose fehlt`)
    if (!Array.isArray(script.meta.roles)) faults.push(`${id}: roles fehlt`)
    if (typeof script.run !== 'function') faults.push(`${id}: run() fehlt`)
    if (!script.meta.file || !fs.existsSync(path.join(ROOT, script.meta.file))) {
      faults.push(`${id}: Datei ${script.meta.file} existiert nicht`)
    }
  }
  check('registry', faults, `${SKILL_IDS.length} Skripte`)
}

// ---------------------------------------------------------------- Zuordnung
{
  const cases = [
    ['skill/paths-only.md', 'paths-only'],
    ['factory/skill/output-contract.md', 'output-contract'],
    ['paths-only', 'paths-only'],
    ['unified-diff.md', 'unified-diff'],
    ['skill/factory-daemon/SKILL.md', 'factory-daemon'],
    ['skill/unknown.md', null],
    ['', null],
  ]
  const faults = []
  for (const [ref, expected] of cases) {
    const actual = skillIdFromRef(ref)
    if (actual !== expected) faults.push(`${ref || '(leer)'} -> ${actual} statt ${expected}`)
  }
  if (!hasSkill('skill/search-hits.md')) faults.push('hasSkill false')
  check('ref_mapping', faults, `${cases.length} Refs`)
}

// ---------------------------------------------------------------- Gute Belege
const GOOD = {
  'paths-only': {
    text: JSON.stringify({ status: 'complete', paths: ['factory/lib/loop.mjs'], truncated: false, warnings: [] }),
    input: { exists: () => true, isDir: () => false },
  },
  'search-hits': {
    text: JSON.stringify({
      status: 'complete',
      query: 'wakeParent',
      hits: [{ path: 'factory/lib/loop.mjs', line_start: 12, line_end: 14, match: 'wakeParent', context: 'export function wakeParent(' }],
      truncated: false,
      warnings: [],
    }),
  },
  'output-contract': {
    text: [
      'Der Job ist fertig.',
      'CONTRACT:',
      '```json',
      JSON.stringify({
        role: 'editor',
        status: 'complete',
        summary: 'Gate ersetzt und belegt.',
        evidence: [{ path: 'factory/lib/loop.mjs', line: 12, note: 'zeigt den Pfad' }],
        board: {
          state: 'done', summary: 'Gate ist weg', openTasks: [], knownIssues: [],
          checked: ['evil-twin'], handoff: 'Nichts offen.',
        },
      }),
      '```',
    ].join('\n'),
    input: { role: 'editor', checkedRoles: ['evil-twin'], evidenceRequired: true },
  },
  'adversarial-review': {
    text: JSON.stringify({
      status: 'complete',
      verdict: 'pass_with_notes',
      review_scope: 'Battle-Gate in factory/lib/mission/battle.mjs',
      findings: [{
        id: 'F-001', severity: 'medium', confidence: 'high', blocking: false,
        claim_or_location: 'factory/lib/mission/battle.mjs:776',
        problem: 'Das Gate verlangt einen Menschen.',
        evidence: ['factory/lib/mission/battle.mjs:776'],
        impact: 'Der Lauf bleibt stehen.',
        required_correction: 'Gate auf Vote-Ergebnis umstellen.',
        targeted_recheck: 'node factory/test/battle-path.mjs',
      }],
      unreviewed: [],
      limitations: [],
    }),
  },
  'execution-evidence': {
    text: [
      '## Status', '`complete`', '',
      '## Geprüft', '| Quelle | Kommando | Exit-Code | Status |', '|---|---|---:|---|',
      '| eigener Lauf | `node factory/test/x.mjs` | 0 | completed |', '',
      '## Beleg', '- 12/12 PASS', '',
      '## Urteil', '`passed`', '',
      '## Einschränkungen', '- keine', '',
      '## Vollständiges Protokoll', 'factory/test/.x.log',
    ].join('\n'),
  },
  'unified-diff': {
    text: [
      '## Ergebnis', '`diff_proposed`', '',
      '## Unified Diff', '```diff',
      '--- a/factory/lib/loop.mjs', '+++ b/factory/lib/loop.mjs',
      '@@ -1,2 +1,2 @@', '-const a = 1', '+const a = 2', '```', '',
      '## Hunk-Begründungen', '- loop.mjs — Konstante korrigiert', '',
      '## Verifikation nach Anwendung', '- `node factory/test/loop.mjs` — exit 0', '',
      '## Blocker / Annahmen', '- keine',
    ].join('\n'),
  },
  'acceptance-contract': {
    text: [
      '## Abnahmestatus', '`drafted` – Ausführung noch nicht erfolgt.', '',
      '## Abnahmeumfang', 'Nur das Battle-Gate, nicht die UI.', '',
      '## Kriterien',
      '| ID | Priorität | Kriterium | Verifikation | Erwarteter Nachweis | Pass-Regel |',
      '|---|---|---|---|---|---|',
      '| AC-01 | required | Unklare Lösung startet ein Battle | `node factory/test/battle.mjs` | Log zeigt Battle | Exit 0 und Log-Zeile |', '',
      '## Voraussetzungen', '- Node 24', '',
      '## Nicht abgedeckt', '- UI', '',
      '## Abnahmeurteil', '`not_run` – bis tatsächliche Ergebnisse vorliegen.',
    ].join('\n'),
  },
  'evidence-report': {
    text: [
      '## Status', '`complete`', '',
      '## Antwort', 'Der Router waehlt ein Modell.', '',
      '## Belegt',
      '- **Aussage:** Der Router liest die Route.',
      '  - **Quelle:** `factory/lib/router.mjs:12`',
      '  - **Belegart:** Quelltext', '',
      '## Schlussfolgerungen',
      '- **Schlussfolgerung:** Der Pfad ist belegt.',
      '  - **Grundlage:** router.mjs:12',
      '  - **Sicherheit:** hoch', '',
      '## Widersprüche', 'Keine festgestellt.', '',
      '## Nicht geprüft / Lücken', 'Keine bekannten Lücken im angefragten Umfang.',
    ].join('\n'),
  },
  'context-compression': {
    text: [
      '## Verdichteter Kontext', 'Der Lauf startet ein Battle.', '',
      '## Harte Randbedingungen', '- kein maxRounds', '',
      '## Entscheidungen und Begründungen', '- Vote entscheidet — battle.mjs:1', '',
      '## Kritische Abhängigkeiten', '- mission.mjs', '',
      '## Risiken und Widersprüche', '- keins', '',
      '## Offene Fragen', '- keine', '',
      '## Evidence-Index', '- EV-1 — Gate — battle.mjs:776', '',
      '## Bewusst ausgelassene Details', '- Lange Logs — redundant', '',
      '## Status', '`complete`',
    ].join('\n'),
  },
  'task-dossier': {
    text: [
      '# Arbeitspaket: Battle verdrahten', '',
      '## Status', '`ready`', '',
      '## Auftrag', '- Ziel: Battle startet automatisch.', '- Warum: Der Lauf blockt sonst.',
      '- Gewünschtes Ergebnis: Ein Vote entscheidet.', '',
      '## Verifizierter Ausgangszustand', '- `factory/lib/mission/battle.mjs:776` zeigt das Gate.', '',
      '## Betroffener Umfang', '- Dateien: battle.mjs', '',
      '## Umsetzung', '1. Gate ersetzen.', '2. Test schreiben.', '',
      '## Harte Randbedingungen', '- Kein maxRounds.', '',
      '## Nicht-Ziele', '- Kein UI.', '',
      '## Abnahme', '- [ ] Gate clear ohne Mensch — `node factory/test/battle.mjs` — exit 0', '',
      '## Risiken und offene Entscheidungen', '- keine', '',
      '## Quellen und Evidence', '- battle.mjs', '',
      '## Erste Handlung für den Main Agent', 'Gate in battle.mjs ersetzen.',
    ].join('\n'),
  },
  'context-map': {
    text: [
      '## Status', '`complete`', '',
      '## Aufgabenbezug', 'Das Battle-Gate.', '',
      '## Dateikarte', '| Datei | Zweck | Relevanz | Geprüft |', '|---|---|---|---|',
      '| `factory/lib/mission/battle.mjs` | Gate | direkt | vollständig |', '',
      '## Bindende Verträge und Fakten', '- Gate verlangt Freigabe — `factory/lib/mission/battle.mjs:776`', '',
      '## Abhängigkeiten und Datenfluss', '- mission.mjs → battle.mjs', '',
      '## Tests und vorhandene Verifikation', '- battle-path.mjs — deckt das Gate', '',
      '## Risiken und Kopplungen', '- keine', '',
      '## Nicht geprüft / offene Lücken', '- UI',
    ].join('\n'),
  },
  'cross-source-synthesis': {
    text: [
      '## Status', '`complete`', '',
      '## Gemeinsames Ergebnis', 'Das Gate blockt.', '',
      '## Zusammengeführte Erkenntnisse', '- Gate blockt — S-1, S-2', '',
      '## Widersprüche', '| Thema | Quelle A | Quelle B | Bewertung | Noch nötige Klärung |',
      '|---|---|---|---|---|', '| Gate | S-1 | S-2 | gleiche Aussage | keine |', '',
      '## Scope- und Zeitunterschiede', '- keine', '',
      '## Unsicherheiten', '- keine', '',
      '## Nicht aufgelöste Fragen', '- keine', '',
      '## Quellenregister', '- S-1 — Kompromiss A — battle.mjs — :776', '- S-2 — Kompromiss B — mission.mjs — :471',
    ].join('\n'),
  },
  'export-inventory': {
    text: JSON.stringify({
      status: 'complete',
      modules: [{
        path: 'factory/lib/mission/battle.mjs',
        exports: [{
          name: 'assertBattleCleared', kind: 'function', export_type: 'named',
          signature: 'assertBattleCleared(battle)', defined_at: { path: 'factory/lib/mission/battle.mjs', line: 776 },
        }],
      }],
      unresolved: [], warnings: [],
    }),
  },
  'function-graph': {
    text: JSON.stringify({
      status: 'complete', scope: 'factory/lib/loop.mjs', evidence_mode: 'static', max_depth: 3,
      truncated: false,
      nodes: [{ id: 'loop::decideLoop', symbol: 'decideLoop', kind: 'function', path: 'factory/lib/loop.mjs', line: 63 }],
      edges: [{
        from: 'loop::decideLoop', to: 'loop::decideLoop', relation: 'direct_call',
        source: { path: 'factory/lib/loop.mjs', line: 66 },
      }],
      unresolved_edges: [], frontier: [], warnings: [],
    }),
  },
  'git-branch-inventory': {
    input: {
      branches: [{
        name: 'feature/x', base: 'main', ahead: 1, behind: 0, changed: ['a.mjs'], deleted: [],
        last_commit: 'abc123', conflict: false, mergeTreeExit: 0,
      }],
      claims: ['feature/x ist einen Commit vor main'],
    },
  },
  'git-conflict-resolution': {
    input: {
      conflicts: [{
        path: 'a.mjs', ours: 'guard', theirs: 'flag', base: 'alt', kind: 'semantic',
        resolution: 'Guard behalten, Flag zusaetzlich lesen', test: 'node factory/test/a.mjs',
        escalationLevel: 2,
      }],
    },
  },
  'git-integration-order': {
    input: {
      waves: [{ branches: [{ name: 'a', conflict: false }, { name: 'b', conflict: false }] }],
      level: 2,
    },
  },
  'git-rebase-safety': {
    input: {
      action: 'rebase', branch: 'feature/x', worktree: '/tmp/wt-x', worktreeBranch: 'factory/wt-x',
      checkedOutBranch: 'feature/x-user', base: 'origin/main', pushRef: 'factory/integration/feature-x',
      forceWithLease: true,
    },
  },
  'factory-daemon': {
    input: { health: { ok: true, port: 7717 }, exitCodes: [0, 95, 96], payload: { note: 'ok' } },
  },
}

{
  const faults = []
  for (const id of EXPECTED) {
    const sample = GOOD[id]
    if (!sample) { faults.push(`${id}: kein guter Beleg im Test`); continue }
    const output = runSkill(id, { ...(sample.input || {}), text: sample.text ?? sample.input?.text ?? '' })
    if (output.ok !== true) faults.push(`${id}: ${codes(output).join(', ') || 'ohne Verstoss abgelehnt'}`)
  }
  check('good_samples', faults, `${Object.keys(GOOD).length} Skills`)
}

// ---------------------------------------------------------------- Schlechte Belege
const BAD = [
  ['paths-only', { text: JSON.stringify({ status: 'complete', paths: ['/abs/x.mjs', 'factory/TODO'], truncated: false }) }, ['absolute_path', 'placeholder']],
  ['search-hits', { text: JSON.stringify({ status: 'complete', query: 'x', hits: [{ path: 'a.mjs', line_start: 0, match: 'x', context: 'x' }] }) }, ['line_start']],
  ['output-contract', { text: 'CONTRACT:\n```json\n{"role":"editor","status":"complete","summary":"ok","evidence":[]}\n```' }, ['board']],
  ['unified-diff', {
    text: '## Ergebnis\n`diff_proposed`\n\n## Unified Diff\n```diff\n--- a/x.mjs\n+++ b/x.mjs\n```\n\n## Hunk-Begründungen\n- keine\n\n## Verifikation nach Anwendung\n- keine\n',
  }, ['hunk_header']],
  ['adversarial-review', {
    text: JSON.stringify({ status: 'complete', verdict: 'block', review_scope: 'x', findings: [], unreviewed: [], limitations: [] }),
  }, ['block_without_finding']],
  ['acceptance-contract', {
    text: '## Abnahmestatus\n`drafted`\n\n## Abnahmeumfang\nx\n\n## Kriterien\n| ID | Priorität | Kriterium | Verifikation | Erwarteter Nachweis | Pass-Regel |\n|---|---|---|---|---|---|\n| AC-01 | required | funktioniert richtig | test | log | exit 0 |\n\n## Abnahmeurteil\n`not_run`\n',
  }, ['vague']],
  ['execution-evidence', {
    text: '## Status\n`complete`\n\n## Geprüft\n| Quelle | Kommando | Exit-Code | Status |\n|---|---|---:|---|\n\n## Beleg\n- ok\n\n## Urteil\n`passed`\n\n## Einschränkungen\n- keine\n\n## Vollständiges Protokoll\n- log\n',
  }, ['passed_without_run']],
  ['git-rebase-safety', { input: { action: 'none', pushRef: 'main' } }, ['push_ref', 'push_main']],
  ['factory-daemon', { input: {} }, ['not_started']],
  ['task-dossier', { text: 'nichts' }, ['title']],
]

{
  const faults = []
  for (const [id, sample, expected] of BAD) {
    const output = runSkill(id, sample.input || sample)
    if (output.ok !== false) { faults.push(`${id}: schlechter Beleg wurde angenommen`); continue }
    const found = codes(output)
    const missing = expected.filter((code) => !found.includes(code))
    if (missing.length) faults.push(`${id}: ${missing.join(', ')} fehlt (hat ${found.join(', ')})`)
  }
  check('bad_samples', faults, `${BAD.length} Skills`)
}

// ---------------------------------------------------------------- Satz und Unbekanntes
{
  const faults = []
  const set = runSkillSet(['skill/paths-only.md', 'skill/output-contract.md'], {
    text: JSON.stringify({ status: 'complete', paths: ['/abs'], truncated: false }),
  })
  if (set.ok !== false) faults.push('runSkillSet meldet ok trotz Verstoss')
  if (set.results.length !== 2) faults.push(`${set.results.length} Ergebnisse statt 2`)
  if (!set.violations.some((entry) => entry.skill === 'paths-only' && entry.code === 'absolute_path')) {
    faults.push('Verstoss ist keinem Skill zugeordnet')
  }
  const clean = runSkillSet(['paths-only'], {
    text: JSON.stringify({ status: 'complete', paths: ['a.mjs'], truncated: false }),
    exists: () => true,
  })
  if (clean.ok !== true) faults.push(`sauberer Satz: ${codes(clean).join(', ')}`)
  const unknown = runSkill('skill/gibt-es-nicht.md', {})
  if (unknown.ok !== false) faults.push('unbekannter Skill wurde angenommen')
  if (!codes(unknown).includes('unknown_skill')) faults.push('unknown_skill fehlt')
  const scripts = scriptsForRole(['skill/paths-only.md', 'skill/gibt-es-nicht.md'])
  if (scripts.length !== 1 || scripts[0].id !== 'paths-only') faults.push('scriptsForRole filtert nicht')
  check('skill_set', faults)
}

// ---------------------------------------------------------------- Bericht
const failed = results.filter((entry) => !entry.ok)
for (const entry of results) {
  console.log(`${entry.ok ? 'PASS' : 'FAIL'}  skills.${entry.name}${entry.detail ? ` — ${entry.detail}` : ''}`)
  if (!entry.ok) for (const fault of entry.faults) console.log(`      ${fault}`)
}
console.log(`\nSkill-Skripte: ${results.length - failed.length}/${results.length} PASS`)
process.exit(failed.length ? 1 : 0)
