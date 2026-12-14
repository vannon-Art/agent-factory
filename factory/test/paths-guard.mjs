// Die Pfadlisten sind die gemeinsame Wahrheit fuer Tool-Guard und Test-Kopie.
// Dieser Test prueft nicht die Absicht, sondern das Verhalten: jeder Eintrag
// blockt, normale Pfade nicht, und ein blockierter Schreibpfad nennt Pfad und
// Grund statt still zu scheitern.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  PROTECTED_PATHS, WRITE_PROTECTED_PATHS,
  isCopySkipped, isProtectedPath, isWriteProtectedPath,
} from '../lib/paths.mjs'
import { preToolUse } from '../lib/hooks.mjs'

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const ctx = { role: 'editor', approvals: ['edit'], workspaceRoot: root, factoryWorktree: root }

ok('paths.protected_present', PROTECTED_PATHS.length > 0, String(PROTECTED_PATHS.length))
ok('paths.write_present', WRITE_PROTECTED_PATHS.length > 0, String(WRITE_PROTECTED_PATHS.length))
ok('paths.protected_all_block',
  PROTECTED_PATHS.every((entry) => isProtectedPath(entry) && isProtectedPath(`${entry}/kind`)),
  PROTECTED_PATHS.filter((entry) => !isProtectedPath(entry)).join(','))
ok('paths.write_all_block',
  WRITE_PROTECTED_PATHS.every((entry) => isWriteProtectedPath(entry) && isWriteProtectedPath(`${entry}/kind`)),
  WRITE_PROTECTED_PATHS.filter((entry) => !isWriteProtectedPath(entry)).join(','))

const normal = ['src/app.js', 'docs/x.md', 'factory/test/paths-guard.mjs', 'factory/workspaces/E/notiz.md', 'factory/lib/intake.mjs']
ok('paths.normal_open', normal.every((entry) => !isProtectedPath(entry) && !isWriteProtectedPath(entry)),
  normal.filter((entry) => isProtectedPath(entry) || isWriteProtectedPath(entry)).join(','))

// Lesen und Schreiben sind zwei Rechte: ein Runtime-Kern darf lesbar und
// trotzdem nicht schreibbar sein.
ok('paths.read_vs_write', isWriteProtectedPath('factory/contracts/output.json') === true &&
  isProtectedPath('factory/contracts/output.json') === false)
ok('paths.ui_read_only', isWriteProtectedPath('factory/ui/l4-boot.js') === true &&
  isProtectedPath('factory/ui/l4-boot.js') === false)
ok('paths.tool_defs_write_only', isWriteProtectedPath('factory/lib/tools/defs.mjs') === true &&
  isProtectedPath('factory/lib/tools/defs.mjs') === false)

// Die Test-Kopie darf nichts mitnehmen, was der Alltagspfad sperrt.
ok('paths.copy_covers_protected', PROTECTED_PATHS.every((entry) => isCopySkipped(entry)))
ok('paths.env_variants',
  isProtectedPath('.env') && isProtectedPath('factory/.env.local') &&
  !isProtectedPath('.env.example') && !isProtectedPath('.env.template'))

const guard = async (tool, rel) => preToolUse({ tool, args: { path: rel }, context: ctx })
const denied = async (tool, rel, pattern) => {
  const result = await guard(tool, rel)
  return result.allow === false && pattern.test(result.reason || '') ? result.reason : null
}

const contracts = await denied('write_file', 'factory/contracts/output.json', /schreibgeschuetzt/)
ok('paths.deny_contract_with_reason', Boolean(contracts) && /factory\/contracts\/output\.json/.test(contracts), contracts || 'nicht blockiert')

const hooks = await denied('write_file', 'factory/hooks/freebuff-hooks.mjs', /schreibgeschuetzt/)
ok('paths.deny_hooks_with_reason', Boolean(hooks) && /freebuff-hooks\.mjs/.test(hooks), hooks || 'nicht blockiert')

const defs = await denied('write_file', 'factory/lib/tools/defs.mjs', /schreibgeschuetzt/)
ok('paths.deny_tool_defs_with_reason', Boolean(defs) && /tools\/defs\.mjs/.test(defs), defs || 'nicht blockiert')

// Missionslogik und Gewichtung sind die Grenze, die den Lauf prueft. Ein
// Schreibversuch des Editors muss mit Pfad und Grund scheitern, nicht erst
// daran, dass zufaellig niemand die Datei anfasst.
const missionGate = await denied('write_file', 'factory/lib/mission/gate.mjs', /schreibgeschuetzt/)
ok('paths.deny_mission_gate_with_reason', Boolean(missionGate) && /mission\/gate\.mjs/.test(missionGate), missionGate || 'nicht blockiert')

const weighting = await denied('write_file', 'factory/lib/weighting.mjs', /schreibgeschuetzt/)
ok('paths.deny_weighting_with_reason', Boolean(weighting) && /weighting\.mjs/.test(weighting), weighting || 'nicht blockiert')

const missionRoot = await denied('write_file', 'factory/lib/mission.mjs', /schreibgeschuetzt/)
ok('paths.deny_mission_root_with_reason', Boolean(missionRoot) && /mission\.mjs/.test(missionRoot), missionRoot || 'nicht blockiert')

// Die Gegenprobe: derselbe Editor mit derselben Freigabe schreibt eine normale
// Zieldatei. Ohne sie waere der Test nur eine Liste gegen sich selbst.
const allowedTarget = await guard('write_file', 'factory/lib/intake.mjs')
ok('paths.allow_normal_target', allowedTarget.allow === true, allowedTarget.allow ? 'erlaubt' : allowedTarget.reason || 'blockiert')

const env = await denied('read_file', '.env', /gesperrt/)
ok('paths.deny_env_with_reason', Boolean(env) && /\.env/.test(env), env || 'nicht blockiert')

const outside = await denied('write_file', '../ausserhalb.txt', /ausserhalb/)
ok('paths.deny_outside', Boolean(outside), outside || 'nicht blockiert')

const allowedWrite = await guard('write_file', 'factory/workspaces/E/notiz.md')
ok('paths.allow_editor_workspace', allowedWrite.allow === true, allowedWrite.allow ? 'erlaubt' : allowedWrite.reason || 'blockiert')

const allowedRead = await guard('read_file', 'factory/lib/tools.mjs')
ok('paths.allow_read_runtime', allowedRead.allow === true, allowedRead.allow ? 'erlaubt' : allowedRead.reason || 'blockiert')

if (failed) {
  console.error(`${failed} Pfad-Pruefung(en) rot`)
  process.exit(1)
}
console.log('Pfad-Guard gruen')
