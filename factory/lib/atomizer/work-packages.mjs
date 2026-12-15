// Granulare Arbeitspakete aus Research und Vorpruefung (Kern 1):
// Jedes Paket besitzt engen Scope, konkrete Aufgabe, belegte
// Kontext-Referenzen, Abnahmekriterien, benoetigte Rechte und die
// Pflicht zur Evidenz. Der Editor erhaelt ausschliesslich belegte
// Fakten aus research.mjs und muss keine Recherche wiederholen.
// Persistiert wird nur der Atomize-Lauf selbst (Nachvollziehbarkeit).
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { get, run } from '../db.mjs'
import { nowIso } from '../store.mjs'
import { changedFilesFromGit } from '../project-intelligence/index.mjs'
import { precheckPackage, researchProject } from './research.mjs'

export function buildWorkPackages({ goal = '', changedFiles = [], research = null, rootInput = '' } = {}) {
  const root = path.resolve(String(rootInput || '').trim() || process.cwd())
  const hits = research?.hits || []
  return changedFiles.map((file, index) => {
    const rel = String(file).replace(/\\/g, '/')
    const context = hits.filter((hit) => hit.file === rel).slice(0, 5)
    const precheck = precheckPackage(rel, root)
    return {
      id: `pkg-${index + 1}`,
      scope: [rel],
      task: goal ? `${goal} — in ${rel}` : `Änderung in ${rel} umsetzen`,
      contextRefs: context,
      acceptance: [
        `${rel} mechanisch vorgeprueft (keine Fehlschlaege in der Vorpruefung)`,
        'betroffene Tests laut Testplan ausgefuehrt',
        'Evidenz (Patch/Diff und Testergebnisse) liegt vor',
      ],
      expectedResult: 'minimale, belegte Änderung mit Evidenz',
      rights: [`write:${rel}`],
      evidenceRequired: true,
      precheck,
    }
  })
}

export function atomizeProject({ root = '', goal = '', changedFiles = null, terms = [] } = {}) {
  const resolvedRoot = path.resolve(String(root || '').trim() || process.cwd())
  const files = Array.isArray(changedFiles)
    ? changedFiles.map((f) => String(f).replace(/\\/g, '/')).slice(0, 200)
    : (changedFilesFromGit(resolvedRoot) || [])
  const researchTerms = (terms || []).length
    ? terms
    : files.map((f) => path.posix.basename(f).split('.')[0]).filter(Boolean)
  const research = researchProject(resolvedRoot, researchTerms)
  const packages = buildWorkPackages({ goal: String(goal || ''), changedFiles: files, research, rootInput: resolvedRoot })
  const result = {
    id: `atom-${randomUUID().slice(0, 12)}`,
    root: resolvedRoot,
    goal: String(goal || ''),
    changedFiles: files,
    research: { filesScanned: research.filesScanned, truncated: research.truncated, terms: research.terms, hitCount: research.hits.length, unknown: research.unknown },
    packages,
    summary: {
      packages: packages.length,
      precheckPassed: packages.filter((p) => p.precheck.ok).length,
      precheckFailed: packages.filter((p) => !p.precheck.ok).length,
    },
    createdAt: nowIso(),
  }
  run(
    'INSERT INTO atomize_runs (id, root, goal, result_json, created_at) VALUES (?, ?, ?, ?, ?)',
    result.id, resolvedRoot, result.goal, JSON.stringify(result), result.createdAt,
  )
  return result
}

export function getAtomizeRun(id) {
  const row = get('SELECT * FROM atomize_runs WHERE id = ?', String(id || ''))
  if (!row) return null
  try { return JSON.parse(row.result_json) } catch { return null }
}
