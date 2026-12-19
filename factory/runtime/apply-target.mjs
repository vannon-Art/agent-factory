// Getrenntes Anwendungsziel: Lieferungen landen nie im Agenten-Workspace,
// sondern in einem eigenen, konfigurierten Verzeichnis. Die Pruefung ist
// absichtlich streng: gleiche, verschachtelte oder ueber Symlinks verbundene
// Pfade werden abgewiesen, bevor ein Patch geschrieben wird.
import fs from 'node:fs'
import path from 'node:path'
import { RuntimeError } from './errors.mjs'
import { resolveFactoryHome } from '../core/factory-home.mjs'

export const APPLY_DIR_ENV = 'FACTORY_APPLY_DIR'
export const DEFAULT_APPLY_DIR = '.factory/targets/default'

export function resolveApplyDir({ root, env = process.env, applyDir } = {}) {
  const explicit = typeof applyDir === 'string' && applyDir.trim() ? applyDir.trim() : ''
  const configured = explicit || String(env?.[APPLY_DIR_ENV] ?? '').trim()
  const base = path.resolve(root ?? process.cwd())
  if (configured) return path.isAbsolute(configured) ? path.normalize(configured) : path.resolve(base, configured)
  return resolveFactoryHome({ root: base, env }).defaultTargetDir
}

function inside(base, target) {
  return target === base || target.startsWith(base + path.sep)
}

// Loest auch nicht existierende Pfade ueber ihren naechsten echten Vorfahren
// auf, damit ein Symlink im Zielbaum den Vergleich nicht aushebeln kann.
function realish(dir) {
  const abs = path.resolve(dir)
  let current = abs
  const tail = []
  while (!fs.existsSync(current)) {
    const parent = path.dirname(current)
    if (parent === current) return abs
    tail.unshift(path.basename(current))
    current = parent
  }
  try {
    return path.join(fs.realpathSync(current), ...tail)
  } catch (error) {
    return abs
  }
}

export function assertSeparateTarget(targetDir, workspaceDir) {
  const target = path.resolve(targetDir)
  const workspace = path.resolve(workspaceDir)
  const lexicalConflict = inside(workspace, target) || inside(target, workspace)
  const realConflict = inside(realish(workspace), realish(target)) || inside(realish(target), realish(workspace))
  if (lexicalConflict || realConflict) {
    throw new RuntimeError('apply_target_invalid', 'Anwendungsziel muss getrennt vom Agenten-Workspace sein')
  }
  return target
}

export function applyTargetStatus(targetDir) {
  try {
    return { ready: fs.statSync(path.resolve(targetDir)).isDirectory() }
  } catch (error) {
    return { ready: false }
  }
}

export function targetLabel(root, targetDir) {
  const base = path.resolve(root ?? process.cwd())
  const abs = path.resolve(targetDir)
  const rel = path.relative(base, abs)
  if (rel === '') return '.'
  if (!rel.startsWith('..') && !path.isAbsolute(rel)) return rel.split(path.sep).join('/')
  return abs
}
