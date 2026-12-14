// Schreibfreigabe ist Pflicht: ein Editor-Job schreibt nur mit `edit` im Job-
// Datensatz. Der Test laeuft ausserhalb der Standardlinie (eigener Daemon) und
// prueft Guard, Ausfuehrung und die Herkunft der Freigabe.
import { readFileSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { preToolUse, WRITE_TOOLS } from '../lib/hooks.mjs'
import { execTool } from '../lib/tools.mjs'
import { RELEASE_SCOPES } from '../lib/domain/hierarchy.mjs'

let failed = 0
let checks = 0
const ok = (name, condition, detail = '') => {
  checks += 1
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}
const allow = async (tool, context, args = { path: 'src/x.txt', content: 'x' }) => (await preToolUse({ tool, args, context })).allow

const root = await mkdtemp(path.join(os.tmpdir(), 'edit-required-'))
try {
  await writeFile(path.join(root, 'seed.txt'), 'seed', 'utf8')

  ok('edit.guard_covers_write_tools', WRITE_TOOLS.has('write_file') && WRITE_TOOLS.has('replace_in_file'), [...WRITE_TOOLS].join(','))

  const noApproval = await preToolUse({ tool: 'write_file', args: { path: 'a.txt', content: 'x' }, context: { role: 'editor', workspaceRoot: root, factoryWorktree: root } })
  ok('edit.write_needs_approval', noApproval.allow === false && /Schreibfreigabe edit fehlt/.test(noApproval.reason || ''), JSON.stringify(noApproval))

  ok('edit.replace_needs_approval', (await allow('replace_in_file', { role: 'editor', workspaceRoot: root, factoryWorktree: root })) === false)
  ok('edit.with_approval_allowed', (await allow('write_file', { role: 'editor', workspaceRoot: root, factoryWorktree: root, approvals: ['edit'] })) === true)
  ok('edit.read_unaffected', (await allow('read_file', { role: 'editor', workspaceRoot: root, factoryWorktree: root })) === true)
  ok('edit.other_scope_not_enough', (await allow('write_file', { role: 'editor', workspaceRoot: root, factoryWorktree: root, approvals: ['test'] })) === false)

  const roleDeny = await preToolUse({ tool: 'write_file', args: { path: 'a.txt', content: 'x' }, context: { role: 'thinker', workspaceRoot: root, factoryWorktree: root, approvals: ['edit'] } })
  ok('edit.role_still_blocks', roleDeny.allow === false && /nur fuer editor|Schreibwerkzeug/.test(roleDeny.reason || ''), JSON.stringify(roleDeny))

  ok('edit.readonly_still_blocks', (await allow('write_file', { role: 'editor', workspaceRoot: root, factoryWorktree: root, workspaceReadOnly: true, approvals: ['edit'] })) === false)

  let denied = null
  try {
    await execTool('write_file', { path: 'blocked.txt', content: 'x' }, { role: 'editor', workspaceRoot: root, factoryWorktree: root })
  } catch (error) { denied = error }
  ok('edit.exec_denied_code', denied?.code === 'hook_denied' && /Schreibfreigabe/.test(denied.message), denied?.message)

  const written = await execTool('write_file', { path: 'allowed.txt', content: 'ok' }, { role: 'editor', workspaceRoot: root, factoryWorktree: root, approvals: ['edit'] })
  ok('edit.exec_with_approval_writes', written?.written === true, JSON.stringify(written))

  // Die Freigabe darf nicht vom Modell kommen: sie wird aus der Job-Zeile gelesen.
  const calls = readFileSync(new URL('../lib/llm/tool-calls.mjs', import.meta.url), 'utf8')
  // Die dritte Zusicherung hing an der alten Einzeiler-Form des Kontextobjekts
  // (`..., approvals }`). Seit das Objekt mehrzeilig ist, war der Test rot,
  // obwohl der Pfad stimmt: aus der Job-Zeile lesen, an executeTool weitergeben.
  // Geprueft wird die Weitergabe, nicht die Zeilenumbrueche.
  ok('edit.approval_from_db', /SELECT approvals FROM jobs WHERE id = \?/.test(calls) && /let approvals = \[\]/.test(calls) && /executeTool\([\s\S]{0,400}?approvals/.test(calls), 'tool-calls.mjs liest approvals aus jobs und gibt sie als Kontext weiter')
  ok('edit.scope_bound_to_editor', RELEASE_SCOPES.has('edit') && !RELEASE_SCOPES.has('write'), [...RELEASE_SCOPES].join(','))
} finally {
  await rm(root, { recursive: true, force: true })
}

console.log(failed === 0 ? `\nPASS  edit-required (${checks} Pruefungen, 0 Fehler)` : `\nFAIL  edit-required (${checks} Pruefungen, ${failed} Fehler)`)
process.exit(failed === 0 ? 0 : 1)
