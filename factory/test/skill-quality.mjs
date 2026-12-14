// Abnahme der abgestuften Qualitaetsbewertung. Zwei Ebenen:
// reine Formel (Monotonie, Anteile, Klammer) und echte Telemetrie-Zeilen
// (Signale gebucht, Bestandszeilen unveraendert).
import path from 'node:path'
import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'

const TMP = mkdtempSync(path.join(os.tmpdir(), 'factory-quality-'))
process.env.FACTORY_DATA_DIR = TMP
process.env.FACTORY_DB = path.join(TMP, 'quality.db')

let checks = 0
let failed = 0
const ok = (name, condition, detail = '') => {
  checks += 1
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

const {
  QUALITY_STATE_BASE,
  QUALITY_EVIDENCE_MAX,
  QUALITY_PROOF,
  QUALITY_CONTRACT,
  QUALITY_CONTRACT_FIELDS_MAX,
  QUALITY_EVIDENCE_KIND_MAX,
  QUALITY_WARNING,
  evidenceKind,
  evidenceMatchesTask,
  classifyQualityState,
  qualitySignals,
  qualityScoreFromSignals,
  qualityForJob,
} = await import('../lib/skill-quality.mjs')
const { run, get, closeDb } = await import('../lib/db.mjs')
const { recordAgentWorkTelemetry } = await import('../lib/skill-telemetry.mjs')

const TASK = 'Baue factory/lib/skill-telemetry.mjs um und pruefe die Telemetrie mit test/skill-quality.mjs.'
const contractWith = (evidence) => ({ role: 'editor', status: 'complete', summary: 'ok', evidence })

try {
  // --- 1. Konstanten sind benannt und bilden die Obergrenze ---------------
  ok('quality.constants_named',
    QUALITY_CONTRACT > 0 && QUALITY_EVIDENCE_MAX > 0 && QUALITY_PROOF > 0 &&
    QUALITY_CONTRACT_FIELDS_MAX > 0 && QUALITY_EVIDENCE_KIND_MAX > 0 && QUALITY_WARNING > 0,
    `contract=${QUALITY_CONTRACT} evidence=${QUALITY_EVIDENCE_MAX} proof=${QUALITY_PROOF}`)
  const maxClean = QUALITY_STATE_BASE.clean + QUALITY_CONTRACT + QUALITY_CONTRACT_FIELDS_MAX +
    QUALITY_EVIDENCE_MAX + QUALITY_EVIDENCE_KIND_MAX + QUALITY_PROOF
  ok('quality.max_below_one', maxClean > 0.85 && maxClean <= 1, maxClean.toFixed(4))

  const bases = ['clean', 'warn', 'blocked', 'contractError', 'failed'].map((state) => QUALITY_STATE_BASE[state])
  ok('quality.state_order', bases.every((value, index) => index === 0 || value < bases[index - 1]), bases.join(' > '))

  // --- 2. Monotonie: gleicher Zustand, mehr Evidenz -> nie kleiner ---------
  const monotone = []
  for (const state of ['clean', 'warn', 'blocked', 'contractError']) {
    for (const warning of [false, true]) {
      for (const contractError of [false, true]) {
        let previous = -1
        let sawDrop = false
        for (let count = 0; count <= 8; count += 1) {
          const score = qualityScoreFromSignals({
            state,
            contractValid: count > 0,
            contractFields: Math.min(3, count),
            evidenceCount: count,
            evidenceKinds: ['path', 'test', 'command', 'claim'].slice(0, Math.min(4, count)),
            proof: count >= 4,
            warning,
            contractError,
          })
          if (score < previous) sawDrop = true
          previous = score
        }
        if (sawDrop) monotone.push(`${state}/warn=${warning}/cerr=${contractError}`)
      }
    }
  }
  ok('quality.monotone_evidence', monotone.length === 0, monotone.length ? monotone.join(', ') : '16 Reihen monoton')

  // --- 3. Evidence-Art und Nachweis zaehlen getrennt -----------------------
  const claimOnly = qualityScoreFromSignals({ state: 'clean', contractValid: true, contractFields: 3, evidenceCount: 1, evidenceKinds: ['claim'] })
  const mixed = qualityScoreFromSignals({ state: 'clean', contractValid: true, contractFields: 3, evidenceCount: 1, evidenceKinds: ['claim', 'path', 'test'] })
  ok('quality.kind_diversity', mixed > claimOnly, `${same3(claimOnly)} -> ${same3(mixed)}`)
  const proofOn = qualityScoreFromSignals({ state: 'clean', contractValid: true, contractFields: 3, evidenceCount: 2, evidenceKinds: ['path'], proof: true })
  const proofOff = qualityScoreFromSignals({ state: 'clean', contractValid: true, contractFields: 3, evidenceCount: 2, evidenceKinds: ['path'], proof: false })
  ok('quality.proof_bonus', Math.abs(proofOn - proofOff - QUALITY_PROOF) < 1e-9, `${proofOff} -> ${proofOn}`)

  // --- 4. Warnung und Contract-Fehler ziehen ab ----------------------------
  const quiet = qualityScoreFromSignals({ state: 'warn', contractValid: true, contractFields: 3, evidenceCount: 2, evidenceKinds: ['path'] })
  const warned = qualityScoreFromSignals({ state: 'warn', contractValid: true, contractFields: 3, evidenceCount: 2, evidenceKinds: ['path'], warning: true })
  ok('quality.warning_penalty', Math.abs(quiet - warned - QUALITY_WARNING) < 1e-9, `${quiet} -> ${warned}`)
  const broken = qualityScoreFromSignals({ state: 'contractError', contractError: true, evidenceCount: 3, evidenceKinds: ['path'] })
  const fixed = qualityScoreFromSignals({ state: 'contractError', contractError: false, evidenceCount: 3, evidenceKinds: ['path'] })
  ok('quality.contract_error_penalty', fixed > broken, `${broken} < ${fixed}`)
  ok('quality.clamped', qualityScoreFromSignals({ state: 'clean', contractValid: true, contractFields: 3, evidenceCount: 40, evidenceKinds: ['a', 'b', 'c', 'd'], proof: true }) <= 1)

  // --- 5. Evidence-Art und Nachweis sind nachpruefbar ----------------------
  const kinds = [
    evidenceKind('factory/lib/skill-telemetry.mjs'),
    evidenceKind('git status'),
    evidenceKind('suite contract-gate gruen'),
    evidenceKind({ file: 'x' }),
    evidenceKind('fertig'),
  ]
  ok('quality.evidence_kinds', kinds.join(',') === 'path,command,test,object,claim', kinds.join(','))
  ok('quality.evidence_kind_declared', evidenceKind({ kind: 'test', ref: 'x' }) === 'test' && evidenceKind({ type: 'gibtsnicht' }) === 'object',
    `${evidenceKind({ kind: 'test' })}/${evidenceKind({ type: 'gibtsnicht' })}`)
  ok('quality.proof_matches_path', evidenceMatchesTask(['factory/lib/skill-telemetry.mjs:140'], TASK) === true)
  ok('quality.proof_matches_term', evidenceMatchesTask(['hier steht telemetrie'], TASK) === true, 'Begriff aus dem Auftrag')
  ok('quality.proof_rejects_foreign', evidenceMatchesTask(['irgendwas anderes'], TASK) === false)
  ok('quality.proof_needs_task', evidenceMatchesTask(['factory/lib/skill-telemetry.mjs'], '') === false)
  ok('quality.classify_states',
    classifyQualityState({ state: 'complete', status: 'complete', exit: 0 }) === 'clean' &&
    classifyQualityState({ state: 'complete', status: 'complete_with_errors', exit: 0 }) === 'warn' &&
    classifyQualityState({ state: 'blocked', exit: 96 }) === 'blocked' &&
    classifyQualityState({ state: 'complete', status: 'complete', exit: 95 }) === 'contractError' &&
    classifyQualityState({ state: 'failed', exit: 1 }) === 'failed')

  // --- 6. Echte Telemetrie-Zeilen -----------------------------------------
  const now = new Date().toISOString()
  run("INSERT INTO agents (id, role, owner, state, jobs, tokens, created_at) VALUES ('ag-q', 'editor', 'test', 'active', 0, 0, ?)", now)
  const baseJob = {
    agent_id: 'ag-q', role: 'editor', job_kind: 'work', state: 'complete', status: 'complete',
    exit: 0, task: TASK, started_at: now, finished_at: now, created_at: now,
  }
  recordAgentWorkTelemetry({ ...baseJob, id: 'job-thin', contract: JSON.stringify(contractWith([])) })
  recordAgentWorkTelemetry({
    ...baseJob, id: 'job-thick',
    contract: JSON.stringify(contractWith([
      'factory/lib/skill-telemetry.mjs:140', 'npm run test:skills', 'suite gruen', 'evidence telemetrie',
    ])),
  })
  const thin = get("SELECT quality_score, quality_signals FROM agent_work_telemetry WHERE job_id = 'job-thin'")
  const thick = get("SELECT quality_score, quality_signals FROM agent_work_telemetry WHERE job_id = 'job-thick'")
  ok('quality.db_signals_stored', Boolean(thin?.quality_signals) && thin.quality_signals !== '{}', thin?.quality_signals)
  ok('quality.db_more_evidence_higher', Number(thick.quality_score) > Number(thin.quality_score), `${thin.quality_score} -> ${thick.quality_score}`)
  const signalRow = JSON.parse(thick.quality_signals)
  ok('quality.db_signals_visible',
    signalRow.evidenceCount === 4 && signalRow.proof === true && signalRow.state === 'clean',
    `evidence=${signalRow.evidenceCount} proof=${signalRow.proof}`)

  // Bestandszeile bleibt Bestandszeile: gleiche job_id, alter Wert, kein Rewrite.
  run("INSERT INTO agent_work_telemetry (job_id, agent_id, role, quality_score, created_at) VALUES ('job-legacy', 'ag-q', 'editor', 0.82, ?)", now)
  const legacy = recordAgentWorkTelemetry({ ...baseJob, id: 'job-legacy', contract: JSON.stringify(contractWith(['x'])) })
  const legacyRow = get("SELECT quality_score, quality_signals FROM agent_work_telemetry WHERE job_id = 'job-legacy'")
  ok('quality.no_retroactive_rewrite',
    Number(legacyRow.quality_score) === 0.82 && legacyRow.quality_signals === '{}' && legacy?.inserted === false,
    `wert=${legacyRow.quality_score}, inserted=${legacy?.inserted}`)

  const forJob = qualityForJob({ state: 'complete', status: 'complete', exit: 0, task: TASK, contract: contractWith(['factory/lib/skill-telemetry.mjs:140']) })
  ok('quality.for_job_api', forJob.score > QUALITY_STATE_BASE.clean && forJob.signals.proof === true, `${forJob.score}`)
} finally {
  closeDb()
  // Testaufbau: Fehler absichtlich ignoriert
  try { rmSync(TMP, { recursive: true, force: true }) } catch {}
}

console.log(`${failed ? 'FAIL' : 'PASS'}  skill-quality (${checks} Pruefungen, ${failed} Fehler)`)
process.exitCode = failed ? 1 : 0

function same3(value) {
  return Number(value).toFixed(3)
}
