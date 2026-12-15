// Rollen- und Workspace-Grenze der Editor-Shell. Eigenes Modul, damit die
// bestehenden Guard-Dateien unter ihrer Zeilengrenze bleiben.
import { WRITE_ROLES } from './domain/hierarchy.mjs'

export const SHELL_TOOLS = new Set(['shell'])

export function shellDenialReason(tool, context = {}) {
  if (!SHELL_TOOLS.has(tool)) return ''
  const role = String(context.role || '').toLowerCase()
  if (!WRITE_ROLES.has(role)) return `shell nur fuer editor, nicht fuer ${role}`
  if (context.workspaceReadOnly) return 'Workspace ist read-only; Shell ist gesperrt'
  return ''
}
