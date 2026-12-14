// Gate-Haertung: Evidenz ist ein Beleg, keine Laengenpruefung; Warnungen
// schlagen ab den Abnahme-Stufen nach oben durch; wer delegiert, muss Scope
// und Abnahme definieren. Reine Funktionen plus ein Temp-DB-Baum, kein Daemon.
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, symlinkSync } from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { removeTree } from './lib/tmp-cleanup.mjs'

const dir = mkdtempSync(path.join(os.tmpdir(), 'factory-gate-'))
process.env.FACTORY_DB = path.join(dir, 'gate.db')
process.env.FACTORY_WORKERS = '0'

const { evidenceProblem, validateContract, extractContractResult } = await import('../lib/domain/contract.mjs')
const { jobSucceeded } = await import('../lib/job-ledger.mjs')
const { stageGate, treeState } = await import('../lib/mission.mjs')
const { run, get, closeDb } = await import('../lib/db.mjs')

const results = []
const ok = (name, condition, detail = '') => {
  results.push({ name, ok: Boolean(condition) })
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`)
}

// Ein gescheitertes Kind ist kein ungueltiger Vertrag. Die Unterscheidung
// entscheidet, wo jemand den Fehler sucht: beim Kind (Exit 96, blocked) oder
// beim Modell (Exit 95, invalid_contract).
const { outcomeFor } = await import('../lib/orchestrator/turn/finish.mjs')
const childOutcome = outcomeFor({ contractError: null, childFailure: 'team-lead:job-x/complete_with_errors', contractStatus: 'complete' })
ok('outcome.child_failure_blocks', childOutcome.status === 'blocked' && childOutcome.exit === 96 && childOutcome.jobState === 'blocked', JSON.stringify(childOutcome))
ok('outcome.child_failure_keeps_reason', childOutcome.error === 'team-lead:job-x/complete_with_errors', String(childOutcome.error))
ok('outcome.contract_error_is_invalid', outcomeFor({ contractError: 'board.checked nennt unbekannte Rolle', contractStatus: 'complete' }).exit === 95)
ok('outcome.delegation_limit_blocks', outcomeFor({ contractError: 'Manager hat das Delegationslimit von 3 Runden erreicht', contractStatus: 'complete' }).exit === 96)
ok('outcome.cancelled_wins', outcomeFor({ cancelled: true, contractError: 'egal', contractStatus: 'complete' }).status === 'cancelled')
ok('outcome.clean_complete', outcomeFor({ contractStatus: 'complete' }).exit === 0 && outcomeFor({ contractStatus: 'complete' }).error === null)

const workspace = path.join(dir, 'ws')
mkdirSync(workspace, { recursive: true })
writeFileSync(path.join(workspace, 'beleg.txt'), 'eins\nzwei\ndrei\n')
writeFileSync(path.join(dir, 'aussen.txt'), 'ausserhalb\n')
// Ein Beleg im Baum, ein Ausbruch per Symlink, ein Verzeichnis statt Datei.
symlinkSync(path.join(dir, 'aussen.txt'), path.join(workspace, 'link.txt'))
mkdirSync(path.join(workspace, 'ordner'), { recursive: true })

const board = { state: 'idle', summary: 'ok', openTasks: [], knownIssues: [], checked: ['orchestrator'], handoff: 'keine' }
const contract = (extra = {}) => ({
  role: 'orchestrator',
  status: 'complete',
  summary: 'Beleg',
  evidence: ['beleg.txt:1'],
  scope: 'Nur der Gate-Test.',
  acceptance: 'Jede Pruefung hat einen Beleg.',
  board,
  ...extra,
})
const job = (extra = {}) => ({ role: 'orchestrator', contract: JSON.stringify(contract(extra)) })

try {
  ok('evidence.word_rejected', /kein datei:zeile|fehlt/.test(String(evidenceProblem({ evidence: ['x'] }, workspace))), String(evidenceProblem({ evidence: ['x'] }, workspace)))
  ok('evidence.line_accepted', evidenceProblem({ evidence: ['beleg.txt:3'] }, workspace) === null)
  ok('evidence.missing_file_rejected', /Evidenz-Datei fehlt/.test(String(evidenceProblem({ evidence: ['fehlt.txt:1'] }, workspace))), String(evidenceProblem({ evidence: ['fehlt.txt:1'] }, workspace)))
  ok('evidence.object_accepted', evidenceProblem({ evidence: [{ path: 'beleg.txt', line: 2, note: 'Zeile' }] }, workspace) === null)
  // Mit Zeile, damit hier wirklich der Ausbruch geprueft wird und nicht die Form.
  ok('evidence.escape_rejected', /verlaesst den Arbeitsbaum/.test(String(evidenceProblem({ evidence: ['../aussen.txt:1'] }, workspace))), String(evidenceProblem({ evidence: ['../aussen.txt:1'] }, workspace)))
  // Ohne Arbeitsbaum ist eine Datei nicht pruefbar. Frueher passierte hier die
  // reine Form — genau der Weg, auf dem "x" als Beleg durchkam.
  ok('evidence.no_root_rejected', /kein Arbeitsbaum/.test(String(evidenceProblem({ evidence: ['beleg.txt:3'] }, null))), String(evidenceProblem({ evidence: ['beleg.txt:3'] }, null)))
  ok('evidence.line_required', /kein datei:zeile/.test(String(evidenceProblem({ evidence: ['beleg.txt'] }, workspace))), String(evidenceProblem({ evidence: ['beleg.txt'] }, workspace)))
  ok('evidence.object_line_required', /ohne Zeile/.test(String(evidenceProblem({ evidence: [{ path: 'beleg.txt' }] }, workspace))), String(evidenceProblem({ evidence: [{ path: 'beleg.txt' }] }, workspace)))
  ok('evidence.symlink_escape_rejected', /verlaesst den Arbeitsbaum/.test(String(evidenceProblem({ evidence: ['link.txt:1'] }, workspace))), String(evidenceProblem({ evidence: ['link.txt:1'] }, workspace)))
  ok('evidence.directory_rejected', /keine Datei/.test(String(evidenceProblem({ evidence: ['ordner:1'] }, workspace))), String(evidenceProblem({ evidence: ['ordner:1'] }, workspace)))
  // Eine Zeilennummer ist nur dann Evidenz, wenn die Datei sie hat:
  // `mission.mjs:99999` hat vorher jede Pruefung passiert.
  ok('evidence.line_beyond_file_rejected', /ausserhalb/.test(String(evidenceProblem({ evidence: ['beleg.txt:99999'] }, workspace))), String(evidenceProblem({ evidence: ['beleg.txt:99999'] }, workspace)))
  ok('evidence.range_beyond_file_rejected', /ausserhalb/.test(String(evidenceProblem({ evidence: ['beleg.txt:1-99'] }, workspace))), String(evidenceProblem({ evidence: ['beleg.txt:1-99'] }, workspace)))

  const statusSchema = { version: 1, allowedStatus: ['complete', 'blocked'], boardStates: ['done', 'idle'], requiredByRole: {} }
  const badStatus = validateContract(statusSchema, 'orchestrator', contract({ status: 'fertig' }), [])
  ok('contract.status_names_actual_and_allowed', /"fertig"/.test(badStatus) && /complete, blocked/.test(badStatus), badStatus)
  const parse = extractContractResult('CONTRACT:\n```json\n{"role":"orchestrator",\n```\n')
  ok('contract.parse_names_position', parse.contract === null && /Position/.test(parse.problem), String(parse.problem))

  // `minLength` steht in contracts/output.json und wurde nie gelesen. Ein
  // acceptance: "ok" bestand jede Pruefung, weil nur auf Wahrheitswert getestet
  // wurde. Geprueft wird die Zahl, nicht ihr Fehlen.
  const minSchema = {
    version: 1,
    allowedStatus: ['complete', 'blocked'],
    boardStates: ['done', 'idle'],
    requiredByRole: {
      orchestrator: {
        scope: { type: 'string', minLength: 40 },
        acceptance: { type: 'string', minLength: 40 },
      },
    },
  }
  const longScope = 'Nur der Gate-Test, mit Scope, Grenzen und Abnahme in einem Satz.'
  const shortAcceptance = validateContract(minSchema, 'orchestrator', contract({ scope: longScope, acceptance: 'ok' }), [])
  ok('contract.minlength_rejected', /acceptance zu kurz/.test(String(shortAcceptance)) && /mindestens 40/.test(String(shortAcceptance)), String(shortAcceptance))
  ok('contract.minlength_accepts_long_value', validateContract(minSchema, 'orchestrator', contract({ scope: longScope, acceptance: 'Jede Pruefung hat einen Beleg mit Datei und Zeile.' }), []) === null, String(validateContract(minSchema, 'orchestrator', contract({ scope: longScope, acceptance: 'Jede Pruefung hat einen Beleg mit Datei und Zeile.' }), [])))

  ok('stage.evidence_placeholder_rejected', String(stageGate(job({ evidence: ['x'] }), 'implement', workspace)).includes('Evidenz'), String(stageGate(job({ evidence: ['x'] }), 'implement', workspace)))
  ok('stage.evidence_valid_accepted', stageGate(job(), 'implement', workspace) === null)
  ok('stage.final_gate_warning_rejected', stageGate(job({ status: 'complete_with_warnings' }), 'final-gate', workspace) === 'Endabnahme darf keine Warnungen als Pass verkaufen')
  ok('stage.harden_warning_rejected', /keine Abnahme/.test(String(stageGate(job({ status: 'complete_with_warnings' }), 'harden', workspace))), String(stageGate(job({ status: 'complete_with_warnings' }), 'harden', workspace)))
  ok('stage.no_root_blocks_evidence', /kein Arbeitsbaum/.test(String(stageGate(job(), 'implement', null))), String(stageGate(job(), 'implement', null)))
  ok('stage.plan_needs_no_evidence', stageGate(job({ evidence: [] }), 'plan', workspace) === null)

  // Ein `block` ist ein Urteil, kein Status: der Job ist complete, die Abnahme
  // nicht. Vorher las niemand das Feld — 16 blockierende Crosschecks waren
  // folgenlos.
  const blockContract = {
    verdict: 'block',
    findings: [{ id: 'F1', severity: 'high', problem: 'Auftrag ohne Datei', required_correction: 'Scope mit Dateien und Abnahme schreiben' }],
  }
  const stageBlocked = stageGate(job(blockContract), 'final-gate', workspace)
  ok('stage.verdict_block_rejected', /^Verdict block: 1 offener Befund/.test(String(stageBlocked)), String(stageBlocked))
  ok('stage.verdict_pass_not_blocked', stageGate(job({ verdict: 'pass' }), 'final-gate', workspace) === null, String(stageGate(job({ verdict: 'pass' }), 'final-gate', workspace)))
  // Ab der ersten Review-Stufe gilt: ein blockendes Urteil ist keine Abnahme.
  // `status: complete` macht daraus keinen Pass — vorher las nur `plan-review`
  // das Feld, alle spaeteren Stufen hätten den Block durchgewinkt.
  const reviewBlocked = stageGate(job(blockContract), 'adversarial-review', workspace)
  ok('stage.review_block_rejected', /^Verdict block:/.test(String(reviewBlocked)), String(reviewBlocked))
  // Ein einzelner offener Befund ist ab `harden` keine Abnahme mehr, davor
  // schon. Die Regel ist stufenabhaengig, nicht global.
  const notesWithFindings = {
    verdict: 'pass_with_notes',
    findings: [{ id: 'N1', severity: 'medium', problem: 'Kante ungetestet', required_correction: 'Test fuer die Kante schreiben' }],
  }
  const hardenOpen = stageGate(job(notesWithFindings), 'harden', workspace)
  ok('stage.harden_open_findings_rejected', /offener Befund/.test(String(hardenOpen)), String(hardenOpen))
  ok('stage.review_open_findings_allowed', stageGate(job(notesWithFindings), 'adversarial-review', workspace) === null, String(stageGate(job(notesWithFindings), 'adversarial-review', workspace)))
  // Eine Regel, zwei Leser: der Zaehler zaehlte `pass_with_notes`, das Gate nur
  // `complete_with_warnings`. Ein Urteil "mit Hinweisen" ist ohne Hinweis nicht
  // sauberer, sondern widerspruechlich — und ab `harden` keine Abnahme. Der Test
  // hielt vorher die Luecke als Erwartung fest; er haelt jetzt die Regel fest.
  const hardenNotesOnly = stageGate(job({ verdict: 'pass_with_notes' }), 'harden', workspace)
  ok('stage.harden_notes_without_findings_rejected', /keine Abnahme/.test(String(hardenNotesOnly)), String(hardenNotesOnly))
  ok('stage.review_notes_without_findings_allowed', stageGate(job({ verdict: 'pass_with_notes' }), 'adversarial-review', workspace) === null, String(stageGate(job({ verdict: 'pass_with_notes' }), 'adversarial-review', workspace)))

  // Erfolg ist Exit UND Urteil. Vorher lasen Forum, Ledger, Risiko und
  // Rollenmodus nur den Exit und zaehlten einen `verdict: block` als Erfolg.
  ok('contract.job_succeeded_rejects_block', jobSucceeded({ exit: 0, state: 'complete', status: 'complete', contract: JSON.stringify(blockContract) }) === false, 'verdict block bei Exit 0')
  ok('contract.job_succeeded_accepts_clean', jobSucceeded({ exit: 0, state: 'complete', status: 'complete', contract: JSON.stringify(contract()) }) === true, 'Exit 0 und kein Befund')

  const at = new Date().toISOString()
  const insert = (id, role, state, exit, extra = {}) => run(
    `INSERT INTO jobs(id, role, task, state, exit, contract, parent_id, replaces_job_id, created_at)
     VALUES (?, ?, 'Gate-Test', ?, ?, ?, ?, ?, ?)`,
    id, role, state, exit, extra.contract ?? null, extra.parent ?? null, extra.replaces ?? null, at,
  )

  insert('gate-root', 'orchestrator', 'running', null)
  insert('gate-warn-child', 'department-manager', 'complete', 0, {
    parent: 'gate-root',
    contract: JSON.stringify(contract({ role: 'department-manager', status: 'complete_with_warnings' })),
  })
  const strict = treeState('gate-root', 'final-gate', workspace)
  const loose = treeState('gate-root', 'plan')
  ok('tree.warning_blocks_final_gate', strict.gateFailed === 1, `gateFailed=${strict.gateFailed}`)
  insert('gate-ok-root', 'orchestrator', 'running', null)
  insert('gate-ok-child', 'department-manager', 'complete', 0, {
    parent: 'gate-ok-root',
    contract: JSON.stringify(contract({ role: 'department-manager' })),
  })
  ok('tree.child_evidence_valid_accepted', treeState('gate-ok-root', 'implement', workspace).gateFailed === 0, `gateFailed=${treeState('gate-ok-root', 'implement', workspace).gateFailed}`)
  ok('tree.warning_ignored_before_acceptance', loose.gateFailed === 0, `gateFailed=${loose.gateFailed}`)
  // Dieselbe Warnungsregel im Baum: Status `complete`, Urteil `pass_with_notes`,
  // keine Befunde. Vorher stand das Kind in der Warnliste und blockte
  // `final-gate` nicht — zwei Leser, zwei Meinungen.
  insert('gate-verdictwarn-root', 'orchestrator', 'running', null)
  insert('gate-verdictwarn-child', 'department-manager', 'complete', 0, {
    parent: 'gate-verdictwarn-root',
    contract: JSON.stringify({ ...contract({ role: 'department-manager' }), status: 'complete', verdict: 'pass_with_notes', findings: [] }),
  })
  const verdictWarnTree = treeState('gate-verdictwarn-root', 'final-gate', workspace)
  ok('tree.notes_without_findings_block_final_gate', verdictWarnTree.gateFailed === 1 && verdictWarnTree.warned === 1, `gateFailed=${verdictWarnTree.gateFailed} warned=${verdictWarnTree.warned}`)

  insert('gate-leaf-root', 'orchestrator', 'running', null)
  insert('gate-leaf', 'code-researcher', 'complete', 0, {
    parent: 'gate-leaf-root',
    contract: JSON.stringify({ role: 'code-researcher', status: 'complete', summary: 'Datei gelesen.', evidence: [], board }),
  })
  ok('tree.leaf_without_scope_allowed', treeState('gate-leaf-root', 'plan').gateFailed === 0, 'Blatt braucht laut Schema kein scope/acceptance')
  insert('gate-leaf2-root', 'orchestrator', 'running', null)
  insert('gate-leaf2', 'code-researcher', 'complete', 0, {
    parent: 'gate-leaf2-root',
    contract: JSON.stringify({ role: 'code-researcher', status: 'complete', summary: 'Datei gelesen.', evidence: ['beleg.txt:1'], board }),
  })
  ok('tree.leaf_with_evidence_no_scope_accepted', treeState('gate-leaf2-root', 'implement', workspace).gateFailed === 0, 'Blatt mit Beleg, ohne scope/acceptance')
  insert('gate-leaf3-root', 'orchestrator', 'running', null)
  insert('gate-leaf3', 'code-researcher', 'complete', 0, {
    parent: 'gate-leaf3-root',
    contract: JSON.stringify({ role: 'code-researcher', status: 'complete', summary: 'Datei gelesen.', evidence: [], board }),
  })
  ok('tree.leaf_without_evidence_rejected', treeState('gate-leaf3-root', 'implement', workspace).gateFailed === 1, 'Evidence-Pflicht gilt auch für Blätter')

  insert('gate-delegating-root', 'orchestrator', 'running', null)
  insert('gate-manager', 'department-manager', 'complete', 0, {
    parent: 'gate-delegating-root',
    contract: JSON.stringify({ role: 'department-manager', status: 'complete', summary: 'delegiert', evidence: ['beleg.txt:1'], board }),
  })
  insert('gate-manager-child', 'team-lead', 'complete', 0, {
    parent: 'gate-manager',
    contract: JSON.stringify(contract({ role: 'team-lead' })),
  })
  ok('tree.delegating_role_needs_scope', treeState('gate-delegating-root', 'final-gate', workspace).gateFailed === 1, `gateFailed=${treeState('gate-delegating-root', 'final-gate', workspace).gateFailed}`)

  insert('gate-fake-evidence-root', 'orchestrator', 'running', null)
  insert('gate-fake-evidence-child', 'department-manager', 'complete', 0, {
    parent: 'gate-fake-evidence-root',
    contract: JSON.stringify(contract({ role: 'department-manager', evidence: ['x'] })),
  })
  ok('tree.child_fake_evidence_rejected', treeState('gate-fake-evidence-root', 'implement', workspace).gateFailed === 1, `gateFailed=${treeState('gate-fake-evidence-root', 'implement', workspace).gateFailed}`)
  ok('tree.child_fake_evidence_open_at_plan', treeState('gate-fake-evidence-root', 'plan', workspace).gateFailed === 0, 'plan verlangt keine Evidenz')

  insert('gate-repair-root', 'orchestrator', 'running', null)
  insert('gate-old', 'department-manager', 'failed', 1, { parent: 'gate-repair-root' })
  insert('gate-new', 'department-manager', 'complete', 0, {
    parent: 'gate-repair-root',
    replaces: 'gate-old',
    contract: JSON.stringify(contract({ role: 'department-manager' })),
  })
  ok('tree.repair_still_counts_as_done', treeState('gate-repair-root', 'final-gate').failed === 0, 'replaces_job_id bleibt Reparatur')

  // Stufe 2: das Urteil im Baum und im Handoff.
  insert('gate-verdict-root', 'orchestrator', 'running', null)
  insert('gate-verdict-block', 'crosscheck', 'complete', 0, {
    parent: 'gate-verdict-root',
    contract: JSON.stringify(contract({ role: 'crosscheck', ...blockContract })),
  })
  const blockedTree = treeState('gate-verdict-root', 'plan')
  ok('tree.verdict_block_fails', blockedTree.gateFailed === 1, `gateFailed=${blockedTree.gateFailed}`)

  insert('gate-notes-root', 'orchestrator', 'running', null)
  insert('gate-notes-child', 'department-manager', 'complete', 0, {
    parent: 'gate-notes-root',
    contract: JSON.stringify(contract({ role: 'department-manager', verdict: 'pass_with_notes' })),
  })
  const notesTree = treeState('gate-notes-root', 'plan')
  ok('tree.verdict_notes_visible', notesTree.gateFailed === 0 && notesTree.warned === 1, JSON.stringify(notesTree))

  insert('gate-open-root', 'orchestrator', 'running', null)
  insert('gate-open-child', 'crosscheck', 'complete', 0, {
    parent: 'gate-open-root',
    contract: JSON.stringify(contract({ role: 'crosscheck', ...notesWithFindings })),
  })
  const openHarden = treeState('gate-open-root', 'harden', workspace)
  const openReview = treeState('gate-open-root', 'adversarial-review', workspace)
  ok('tree.open_findings_block_harden', openHarden.gateFailed === 1, `gateFailed=${openHarden.gateFailed}`)
  ok('tree.open_findings_open_at_review', openReview.gateFailed === 0, `gateFailed=${openReview.gateFailed}`)

  const { buildHandoff, renderHandoff } = await import('../lib/orchestrator/manager.mjs')
  const bundle = buildHandoff('gate-verdict-root', [{
    id: 'gate-verdict-block',
    role: 'crosscheck',
    state: 'complete',
    status: 'complete',
    exit: 0,
    result_preview: 'Review-Ergebnis',
    contract: JSON.stringify(contract({ role: 'crosscheck', ...blockContract })),
  }])
  const handoffEntry = bundle.entries[0] || {}
  ok('handoff.keeps_verdict', handoffEntry.verdict === 'block' && handoffEntry.blocking === true && handoffEntry.findings?.[0]?.required_correction === 'Scope mit Dateien und Abnahme schreiben', JSON.stringify(handoffEntry).slice(0, 200))
  ok('handoff.renders_verdict', /VERDICT: block/.test(renderHandoff(bundle)), renderHandoff(bundle).slice(0, 160))

  // Der Rueckweg: ein blockierender Befund wird als Reparaturjob eingeordnet,
  // mit `replaces_job_id` auf den blockierten Job. Genau einer pro Block.
  // Weg 2 (Auto-Reparatur) braucht ein Opt-in — sonst entsteht erst eine
  // Freigabe-Anfrage (Weg 1). Der Pending-Fall steht in job-contract.mjs;
  // hier wird der sofortige Reparaturweg ueber config.autoRepair geprueft.
  const { createSession } = await import('../lib/session-repo.mjs')
  const { queueBlockedRepairs } = await import('../lib/self-repair.mjs')
  const { config } = await import('../lib/store.mjs')
  const session = createSession({ name: 'Gate-Repair-Loop' })
  run(
    `INSERT INTO jobs(id, role, task, state, contract, session_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    'gate-loop-root', 'team-lead', 'Gate-Loop', 'waiting', null, session.id, at,
  )
  insert('gate-loop-child', 'crosscheck', 'complete', 0, {
    parent: 'gate-loop-root',
    contract: JSON.stringify(contract({ role: 'crosscheck', ...blockContract })),
  })
  // --- Befund 1: Exit 96 ist "Arbeit offen", nicht "gescheitert" ------------
  // Ein wartendes Blatt (96) und ein echter Fehlschlag (88) unter einem Parent:
  // nur der 88er darf als Fehlschlag zaehlen, der 96er bleibt sichtbar offen.
  const { childFailureReason, openChildReason } = await import('../lib/orchestrator/manager/children.mjs')
  const { isFailedJob, isOpenJob } = await import('../lib/domain/hierarchy.mjs')
  insert('m96-root', 'team-lead', 'waiting', null)
  insert('m96-open', 'code-researcher', 'complete_with_errors', 96, { parent: 'm96-root' })
  insert('m96-fail', 'code-researcher', 'failed', 88, { parent: 'm96-root' })
  ok('children.exit96_is_open', isOpenJob({ state: 'complete_with_errors', exit: 96 }) === true && isFailedJob({ state: 'complete_with_errors', exit: 96 }) === false, '96 partial = offen')
  // 96 hat zwei Gesichter: `blocked` hat nicht geliefert und blockiert weiter.
  ok('children.exit96_blocked_stays_failed', isFailedJob({ state: 'blocked', exit: 96 }) === true && isOpenJob({ state: 'blocked', exit: 96 }) === false, '96 blocked = Fehlschlag')
  ok('children.exit88_stays_failed', isFailedJob({ state: 'failed', exit: 88 }) === true && isOpenJob({ exit: 88 }) === false, '88 = kein Ergebnis')
  const mixedTree = treeState('m96-root', 'plan')
  ok('tree.exit96_is_open_not_failed', mixedTree.failed === 1 && mixedTree.open === 1, JSON.stringify(mixedTree))
  const mixedFailure = childFailureReason('m96-root')
  ok('children.exit96_not_named_failed',
    /^1 Kind-Job\(s\) nicht erfolgreich/.test(String(mixedFailure)) && /m96-fail/.test(String(mixedFailure)) && !/m96-open/.test(String(mixedFailure)),
    String(mixedFailure))
  const mixedOpen = openChildReason('m96-root')
  ok('children.exit96_reported_open', /m96-open/.test(String(mixedOpen)) && /nicht gescheitert/.test(String(mixedOpen)), String(mixedOpen))
  const openOutcome = outcomeFor({ childOpen: mixedOpen, contractStatus: 'complete' })
  ok('outcome.open_child_completes', openOutcome.exit === 0 && openOutcome.status === 'complete_with_warnings' && openOutcome.jobState === 'complete', JSON.stringify(openOutcome))
  const failedOutcome = outcomeFor({ childFailure: mixedFailure, contractStatus: 'complete' })
  ok('outcome.failed_child_still_blocks', failedOutcome.exit === 96 && failedOutcome.status === 'blocked', JSON.stringify(failedOutcome))
  // Nur das offene Kind: der Parent darf nicht mehr mit 96 sterben.
  run("DELETE FROM jobs WHERE id = 'm96-fail'")
  const onlyOpen = outcomeFor({ childFailure: childFailureReason('m96-root'), childOpen: openChildReason('m96-root'), contractStatus: 'complete' })
  ok('outcome.waiting_leaf_does_not_kill_stem', childFailureReason('m96-root') === null && onlyOpen.exit === 0, JSON.stringify(onlyOpen))

  // --- Befund 3: Besetzung, benanntes Feld und gezielte Reparatur ----------
  const { pushRetryPrompt } = await import('../lib/orchestrator/turn/contract-route.mjs')
  const { repairableField } = await import('../lib/orchestrator/turn/repair-prompt.mjs')
  const realSchema = JSON.parse(readFileSync(new URL('../contracts/output.json', import.meta.url), 'utf8'))
  const dmBoard = { state: 'idle', summary: 's', openTasks: [], knownIssues: [], checked: ['editor'], handoff: '-' }
  const dmContract = {
    role: 'department-manager', status: 'complete', summary: 'Bericht', evidence: ['beleg.txt:1'],
    scope: 'Delegation der Stufe 1 fuer den Gate-Test.', acceptance: 'Ein Kind-Job liegt terminal vor.', board: dmBoard,
  }
  const dmStatuses = [{ role: 'orchestrator' }]
  // `editor` hat eine Rollendatei und einen Auftraggeber, ist aber kein direktes
  // Kind eines department-manager: frueher "unbekannte Rolle", jetzt Besetzung.
  ok('contract.cast_role_in_checked_accepted',
    validateContract(realSchema, 'department-manager', dmContract, dmStatuses, ['team-lead']) === null,
    String(validateContract(realSchema, 'department-manager', dmContract, dmStatuses, ['team-lead'])))
  const unknownRole = validateContract(realSchema, 'department-manager',
    { ...dmContract, board: { ...dmBoard, checked: ['team-lead', 'gibtsnicht'] } }, dmStatuses, ['team-lead'])
  ok('contract.unknown_role_names_both_sides',
    /gibtsnicht/.test(String(unknownRole)) && /geliefert:/.test(String(unknownRole)) && /bekannt:/.test(String(unknownRole)) && /editor/.test(String(unknownRole)),
    String(unknownRole).slice(0, 120))
  const findingProblem = validateContract(realSchema, 'crosscheck', {
    role: 'crosscheck', status: 'complete', summary: 'Review', evidence: ['beleg.txt:1'], verdict: 'block',
    findings: [{ id: 'F1', severity: 'high', required_correction: 'Scope nachziehen' }],
    board: { ...dmBoard, checked: ['orchestrator'] },
  }, dmStatuses, [])
  ok('contract.finding_field_named',
    /findings\[0\]\.problem/.test(String(findingProblem)) && /Feld: findings\[0\]\.problem/.test(String(findingProblem)),
    String(findingProblem))
  ok('repair.field_detected',
    repairableField(unknownRole) === 'board.checked' && repairableField(findingProblem) === 'findings[0].problem' &&
      repairableField('CONTRACT-Block fehlt: weder "CONTRACT:" noch ein JSON-Block') === 'CONTRACT',
    `${repairableField(unknownRole)} | ${repairableField(findingProblem)}`)
  ok('repair.evidence_problem_is_no_field_round', repairableField('Evidenz fehlt') === null, 'kein Feld, keine Extra-Runde')
  const retryTurn = { messages: [], contractError: unknownRole, job: { id: 'gate-retry', role: 'department-manager' } }
  pushRetryPrompt(retryTurn, { content: 'erste Antwort' })
  const retryText = String(retryTurn.messages[1]?.content || '')
  ok('repair.prompt_names_field',
    /Feld board\.checked/.test(retryText) && /Nenne in board\.checked nur Rollen/.test(retryText) && /editor/.test(retryText),
    retryText.slice(0, 120))
  // Reparatur-Freigabe: ohne Opt-in entsteht eine Freigabe-Anfrage statt eines
  // Reparaturjobs; der Test setzt sie fuer seinen eigenen Lauf.
  config.autoRepair = true
  try {
    const repair = await queueBlockedRepairs('gate-loop-root')
    ok('loop.blocking_verdict_creates_repair', Boolean(repair?.id), String(repair?.id || repair))
    const repRow = repair?.id ? get('SELECT parent_id, replaces_job_id, role, task FROM jobs WHERE id = ?', repair.id) : null
    ok('loop.repair_points_at_blocked_child', repRow?.parent_id === 'gate-loop-root' && repRow?.replaces_job_id === 'gate-loop-child', JSON.stringify(repRow))
    ok('loop.repair_task_names_the_fix', /Scope mit Dateien und Abnahme schreiben/.test(String(repRow?.task || '')), String(repRow?.task || '').slice(0, 120))
    ok('loop.one_repair_per_block', (await queueBlockedRepairs('gate-loop-root')) === null)
  } finally {
    config.autoRepair = false
  }
} finally {
  // Ohne Close haelt SQLite die Datei; unter Windows/OneDrive scheitert das
  // Loeschen dann mit EBUSY, und das Gate wird zufaellig rot.
  closeDb()
  await removeTree(dir)
}

const failed = results.filter((entry) => !entry.ok).length
console.log(`\nContract-Gate-Pruefungen: ${results.length - failed}/${results.length} gruen`)
process.exit(failed ? 1 : 0)
