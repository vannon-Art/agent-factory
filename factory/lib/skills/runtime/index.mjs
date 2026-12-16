// Registry der ausfuehrbaren Skills. Ein Markdown-Skill beschreibt die Arbeit,
// sein Skript prueft die Ausgabe. Die Zuordnung ist eine Stelle: `REF_PATTERNS`
// und `SKILL_SCRIPTS` haengen an derselben ID.
//
// Kein dynamischer Import aus einem Dateinamen: die Liste ist statisch, damit
// ein fehlendes Skript beim Laden auffaellt und nicht erst im Lauf.
import * as pathsOnly from './paths-only.mjs'
import * as searchHits from './search-hits.mjs'
import * as outputContract from './output-contract.mjs'
import * as unifiedDiff from './unified-diff.mjs'
import * as acceptanceContract from './acceptance-contract.mjs'
import * as executionEvidence from './execution-evidence.mjs'
import * as evidenceReport from './evidence-report.mjs'
import * as adversarialReview from './adversarial-review.mjs'
import * as exportInventory from './export-inventory.mjs'
import * as functionGraph from './function-graph.mjs'
import * as contextMap from './context-map.mjs'
import * as crossSourceSynthesis from './cross-source-synthesis.mjs'
import * as contextCompression from './context-compression.mjs'
import * as taskDossier from './task-dossier.mjs'
import * as gitBranchInventory from './git-branch-inventory.mjs'
import * as gitConflictResolution from './git-conflict-resolution.mjs'
import * as gitIntegrationOrder from './git-integration-order.mjs'
import * as gitRebaseSafety from './git-rebase-safety.mjs'
import * as factoryDaemon from './factory-daemon.mjs'
import { violation } from './_shared.mjs'
import { findDynamicModule, hasInMemoryModule, runDynamicModule } from './resolver.mjs'

export const SKILL_SCRIPTS = Object.freeze({
  'paths-only': pathsOnly,
  'search-hits': searchHits,
  'output-contract': outputContract,
  'unified-diff': unifiedDiff,
  'acceptance-contract': acceptanceContract,
  'execution-evidence': executionEvidence,
  'evidence-report': evidenceReport,
  'adversarial-review': adversarialReview,
  'export-inventory': exportInventory,
  'function-graph': functionGraph,
  'context-map': contextMap,
  'cross-source-synthesis': crossSourceSynthesis,
  'context-compression': contextCompression,
  'task-dossier': taskDossier,
  'git-branch-inventory': gitBranchInventory,
  'git-conflict-resolution': gitConflictResolution,
  'git-integration-order': gitIntegrationOrder,
  'git-rebase-safety': gitRebaseSafety,
  'factory-daemon': factoryDaemon,
})

export const SKILL_IDS = Object.freeze(Object.keys(SKILL_SCRIPTS))

// Dynamische Registrierung ohne Aenderung dieser statischen Liste:
// Paket-Module aus der Library und explizit registrierte Runner.
// SKILL_IDS bleibt die unveraenderte Basis (19 Builtins).
export { registerRuntimeModule, dynamicSkillIds } from './resolver.mjs'

/**
 * `skill/paths-only.md`, `factory/skill/paths-only.md`, `paths-only.md`,
 * `skill/factory-daemon/SKILL.md` und `paths-only` ergeben dieselbe ID.
 * Kein Raten: eine ID, die nicht in der Registry steht, bleibt `null`.
 */
export function skillIdFromRef(ref) {
  const raw = String(ref || '').trim().replace(/\\/g, '/')
  if (!raw) return null
  if (SKILL_SCRIPTS[raw]) return raw
  const withoutPrefix = raw.replace(/^(?:factory\/)?skill\//, '')
  const segments = withoutPrefix.split('/').filter(Boolean)
  if (!segments.length) return null
  const file = segments[segments.length - 1]
  const id = file.replace(/\.md$/i, '')
  if (SKILL_SCRIPTS[id]) return id
  // `factory-daemon/SKILL.md`: der Ordnername ist die ID.
  if (/^skill$/i.test(id) && segments.length >= 2) {
    const folder = segments[segments.length - 2]
    if (SKILL_SCRIPTS[folder]) return folder
  }
  // Dynamische Paket-Module (`<paket>:<entrypoint>`) aus der Library —
  // erst nach allen statischen Formen, damit alte Referenzen exakt
  // gleich aufgeloest werden wie bisher. Kein DB-Zugriff ohne Paket.
  const rawRef = String(ref || '').trim()
  if (findDynamicModule(rawRef) || hasInMemoryModule(rawRef)) return rawRef
  return null
}

export function hasSkill(ref) {
  return skillIdFromRef(ref) !== null
}

/**
 * Ein Skill gegen eine Ausgabe. Unbekannter Ref ist ein benannter Verstoss,
 * kein Wurf: die Runtime soll den Befund buchen, nicht den Turn verlieren.
 */
export function runSkill(ref, input = {}) {
  const id = skillIdFromRef(ref)
  if (!id) {
    return {
      status: 'invalid_output',
      ok: false,
      violations: [violation('skill-runtime', 'unknown_skill', String(ref || '(leer)'))],
    }
  }
  const script = SKILL_SCRIPTS[id]
  if (!script || typeof script.run !== 'function') {
    // Dynamisches Paket-Modul: wird asynchron im Subprozess ausgefuehrt
    // (Resolver). Aufrufer, die synchron lesen (runSkillSet), erhalten
    // dort einen benannten Verstoss statt eines halbfertigen Ergebnisses.
    if (findDynamicModule(id) || hasInMemoryModule(id)) return runDynamicModule(id, input)
    return {
      status: 'invalid_output',
      ok: false,
      violations: [violation(id, 'no_script', 'Skript fehlt oder hat kein run()')],
    }
  }
  const output = script.run(input)
  return output && typeof output === 'object'
    ? { ...output, id }
    : { status: 'invalid_output', ok: false, violations: [violation(id, 'bad_result', 'run() lieferte kein Objekt')] }
}

/** Alle Skills einer Rolle. Ein Verstoss bleibt einem Skill zugeordnet. */
export function runSkillSet(refs, input = {}) {
  const list = Array.isArray(refs) ? refs : [refs]
  const results = []
  const violations = []
  for (const ref of list) {
    const output = runSkill(ref, input)
    if (output && typeof output.then === 'function') {
      const dynId = skillIdFromRef(ref)
      results.push({ ref: String(ref || ''), id: dynId, ok: false, output: null })
      violations.push(violation(dynId || 'skill-runtime', 'async_module_in_sync_set', `${ref} ist ein dynamisches Paket-Modul und braucht die Blueprint-Ausführung (await)`))
      continue
    }
    results.push({ ref: String(ref || ''), id: output.id || skillIdFromRef(ref), ok: output.ok === true, output })
    for (const entry of Array.isArray(output.violations) ? output.violations : []) violations.push(entry)
  }
  return { ok: violations.length === 0, results, violations }
}

/** Die Skills, die eine Rolle in ihrer `SKILLS:`-Zeile nennt. */
export function scriptsForRole(skillRefs = []) {
  return skillRefs.map((ref) => ({ ref, id: skillIdFromRef(ref) })).filter((entry) => entry.id)
}
