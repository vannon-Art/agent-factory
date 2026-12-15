// Rollen-, Workspace- und Pfadgrenze der Editor-Shell. Eigenes Modul, damit
// die bestehenden Guard-Dateien unter ihrer Zeilengrenze bleiben. Der Editor
// hat Schreibrecht im Workspace; nur die Analyserollen sind read-only.
import { WRITE_ROLES } from './domain/hierarchy.mjs'
import { shellCommandDenial } from './shell-guard.mjs'

export const SHELL_TOOLS = new Set(['shell'])

export function shellDenialReason(tool, context = {}, args = {}) {
  if (!SHELL_TOOLS.has(tool)) return ''
  const role = String(context.role || '').toLowerCase()
  if (!WRITE_ROLES.has(role)) return `shell nur fuer editor, nicht fuer ${role}`
  if (context.workspaceReadOnly) return 'Workspace ist read-only; Shell ist gesperrt'
  const command = String(args?.command ?? '')
  if (!command.trim()) return ''
  const root = context.workspaceRoot || process.cwd()
  return shellCommandDenial({ command, cwd: String(args?.cwd || '.'), root })
}
