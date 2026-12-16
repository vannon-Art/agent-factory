// Werkzeug-Layer: sichtbare Kappung, echtes Glob-Muster und Regex-Fallback.
// Jede Pruefung laeuft gegen eine echte Fixture und den oeffentlichen execTool-Pfad
// (inklusive PreToolUse-Gate) — kein Mock der Werkzeuge selbst.
import path from 'node:path'
import { rm, mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.tools-test')
const TREE = path.join(TMP, 'tree')

let failed = 0
let checks = 0
const ok = (name, cond, detail = '') => {
  checks += 1
  if (cond) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

await rm(TMP, { recursive: true, force: true })
await mkdir(path.join(TREE, 'sub'), { recursive: true })
process.env.FACTORY_DATA_DIR = path.join(TMP, 'data')

const { execTool } = await import('../lib/tools.mjs')
const { toolDefsFor } = await import('../lib/tools/defs.mjs')
const editorToolNames = toolDefsFor('editor').map((def) => def.function?.name)
ok('tools.github_discovery_available',
  editorToolNames.includes('github_issues') && editorToolNames.includes('github_issue'),
  editorToolNames.filter((name) => name.startsWith('github_')).join(','))
const ctx = { role: 'editor', workspaceRoot: TREE, factoryWorktree: TREE }
const call = (name, args) => execTool(name, args, ctx)

// Fixture: grosse Datei, zwei flache Module, ein Untermodul, 320 Fuell-Dateien.
await writeFile(path.join(TREE, 'big.txt'), Array.from({ length: 1200 }, (_, i) => `zeile ${i + 1}`).join('\n'), 'utf8')
await writeFile(path.join(TREE, 'alpha.mjs'), 'export const a = 1\n', 'utf8')
await writeFile(path.join(TREE, 'beta.mjs'), 'export const b = 2\n', 'utf8')
await writeFile(path.join(TREE, 'notes.txt'), 'alpha beta gamma\n', 'utf8')
await writeFile(path.join(TREE, 'sub', 'gamma.mjs'), 'const g = 3\n', 'utf8')
for (let i = 0; i < 320; i += 1) await writeFile(path.join(TREE, `f${String(i).padStart(3, '0')}.dat`), 'x\n', 'utf8')

// --- read_file: Kappung sichtbar machen -----------------------------------
const big = await call('read_file', { path: 'big.txt' })
ok('tools.read_file_truncation_flagged',
  big.lines === 400 && big.totalLines === 1200 && big.truncated === true,
  `lines=${big.lines} totalLines=${big.totalLines} truncated=${big.truncated}`)

const tail = await call('read_file', { path: 'big.txt', offset: 1100, limit: 400 })
ok('tools.read_file_tail_not_truncated',
  tail.lines === 101 && tail.totalLines === 1200 && tail.truncated === false,
  `lines=${tail.lines} totalLines=${tail.totalLines} truncated=${tail.truncated}`)

const small = await call('read_file', { path: 'notes.txt' })
ok('tools.read_file_small_complete',
  small.lines === 2 && small.totalLines === 2 && small.truncated === false,
  `lines=${small.lines} totalLines=${small.totalLines}`)

// --- list_dir: 300er-Deckel kennzeichnen -----------------------------------
const dir = await call('list_dir', { path: '.' })
ok('tools.list_dir_cap_flagged',
  dir.entries.length === 300 && dir.truncated === true && dir.total > 300,
  `entries=${dir.entries.length} total=${dir.total} truncated=${dir.truncated}`)

const sub = await call('list_dir', { path: 'sub' })
ok('tools.list_dir_small_complete',
  sub.entries.length === 1 && sub.truncated === false && sub.total === 1,
  `entries=${sub.entries.length} total=${sub.total}`)

// --- read_file: Grenzfaelle -------------------------------------------------
// Eine leere Datei hat null Zeilen, nicht eine leere Zeile (`''.split`-Falle).
await writeFile(path.join(TREE, 'empty.txt'), '', 'utf8')
const empty = await call('read_file', { path: 'empty.txt' })
ok('tools.read_file_empty_file_zero_lines',
  empty.totalLines === 0 && empty.lines === 0,
  `lines=${empty.lines} totalLines=${empty.totalLines}`)

// Offset hinter dem Dateiende war still: jetzt steht es im Ergebnis.
const beyond = await call('read_file', { path: 'notes.txt', offset: 50 })
ok('tools.read_file_offset_beyond_end_flagged',
  beyond.lines === 0 && beyond.beyondEnd === true,
  `lines=${beyond.lines} beyondEnd=${beyond.beyondEnd}`)

const inside = await call('read_file', { path: 'notes.txt', offset: 2 })
ok('tools.read_file_offset_inside_not_flagged',
  inside.lines === 1 && inside.beyondEnd === false,
  `lines=${inside.lines} beyondEnd=${inside.beyondEnd}`)

// --- glob: Muster statt Suffix -------------------------------------------
// `*` bleibt im Pfadsegment, `**` kreuzt Verzeichnisse. Ohne diese Trennung
// waren `*` und `**` faktisch identisch und die Doppelstern-Pruefung bewies
// nichts (LILLITH-Fund).
const star = await call('search_code', { pattern: 'const', glob: '*.mjs' })
ok('tools.glob_star_matches',
  star.hits.length === 2 && !star.hits.some((h) => h.startsWith('sub/')),
  `hits=${star.hits.length} ${star.hits.map((h) => h.split(':')[0]).join(',') || 'keine'}`)

const suffix = await call('search_code', { pattern: 'const', glob: '.mjs' })
ok('tools.glob_suffix_stays_compatible',
  suffix.hits.length === 3 && suffix.hits.some((h) => h.startsWith('sub/gamma.mjs:')),
  `hits=${suffix.hits.length}`)

const deep = await call('search_code', { pattern: 'const', glob: '**/*.mjs' })
ok('tools.glob_double_star_matches_subdir',
  deep.hits.length === 3 && deep.hits.some((h) => h.startsWith('sub/gamma.mjs:')),
  `hits=${deep.hits.length}`)

ok('tools.glob_star_and_double_star_differ',
  star.hits.length === 2 && deep.hits.length === 3 && suffix.hits.length === 3,
  `*.mjs=${star.hits.length} **/*.mjs=${deep.hits.length} .mjs=${suffix.hits.length}`)

const nested = await call('search_code', { pattern: 'const', glob: 'sub/*.mjs' })
ok('tools.glob_segment_prefix',
  nested.hits.length === 1 && nested.hits[0].startsWith('sub/gamma.mjs:'),
  `hits=${nested.hits.length} ${nested.hits.map((h) => h.split(':')[0]).join(',') || 'keine'}`)

const question = await call('search_code', { pattern: 'const', glob: 'alpha.mj?' })
ok('tools.glob_question_mark_matches',
  question.hits.length === 1 && question.hits[0].startsWith('alpha.mjs:'),
  question.hits.join('|') || 'keine')

// --- Regex-Fallback kennzeichnen -----------------------------------------
await writeFile(path.join(TREE, 'literal.txt'), 'const (a) = 1\nconst (b) = 2\n', 'utf8')
const literal = await call('search_code', { pattern: 'const (', glob: '.txt' })
ok('tools.regex_literal_fallback_flagged',
  literal.literalFallback === true && literal.hits.length === 2,
  `literalFallback=${literal.literalFallback} hits=${literal.hits.length}`)

const valid = await call('search_code', { pattern: 'const [ab]', glob: '.mjs' })
ok('tools.regex_valid_not_flagged',
  valid.literalFallback === false && valid.hits.length === 2,
  `literalFallback=${valid.literalFallback} hits=${valid.hits.length}`)

// --- search_code: Trefferdeckel kennzeichnen -----------------------------
const capped = await call('search_code', { pattern: 'xx*', glob: '.dat' })
ok('tools.search_hits_cap_flagged',
  capped.hits.length === 80 && capped.truncated === true,
  `hits=${capped.hits.length} truncated=${capped.truncated}`)

const few = await call('search_code', { pattern: 'gamma', glob: '.txt' })
ok('tools.search_not_truncated_when_complete',
  few.hits.length === 1 && few.truncated === false,
  `hits=${few.hits.length} truncated=${few.truncated}`)

// --- Grosse Datei: Abbruch nennt die Alternative -------------------------
await writeFile(path.join(TREE, 'huge.bin'), 'y'.repeat(2_100_000), 'utf8')
let hugeError = null
try {
  await call('read_file', { path: 'huge.bin' })
} catch (error) {
  hugeError = error
}
ok('tools.read_file_too_large_names_alternative',
  Boolean(hugeError) && /search_code/.test(String(hugeError.message)),
  hugeError ? hugeError.message : 'kein Fehler geworfen')

// Capability per Agentenidentitaet: gelistete Agenten bekommen Work-Rechte
// auch ohne Editor-Rolle; lesende Git-Befehle laufen, schreibende nicht.
{
  process.env.FACTORY_CAPABLE_AGENTS = 'agent-capable-1'
  const { hasWorkCapability } = await import('../lib/capabilities.mjs')
  const { shellDenialReason } = await import('../lib/shell-policy.mjs')
  const { shellCommandDenial } = await import('../lib/shell-guard.mjs')
  ok('capability.listed_identity_has_work', hasWorkCapability('code-researcher', 'agent-capable-1') === true)
  ok('capability.unlisted_identity_no_work', hasWorkCapability('code-researcher', 'agent-other') === false)
  ok('capability.editor_keeps_work_by_role', hasWorkCapability('editor', null) === true)
  const capableDefs = toolDefsFor('code-researcher', { agentId: 'agent-capable-1', phase: 'work' }).map((def) => def.function?.name)
  ok('capability.defs_include_write_and_shell', capableDefs.includes('write_file') && capableDefs.includes('shell'), capableDefs.join(','))
  const plainDefs = toolDefsFor('code-researcher', { phase: 'work' }).map((def) => def.function?.name)
  ok('capability.defs_without_listing_no_write', !plainDefs.includes('write_file') && !plainDefs.includes('shell'))
  ok('capability.shell_gate_by_identity',
    shellDenialReason('shell', { role: 'code-researcher', agentId: 'agent-capable-1', workspaceRoot: TREE }, { command: 'git status --short' }) === ''
    && shellDenialReason('shell', { role: 'code-researcher', agentId: 'agent-other', workspaceRoot: TREE }, { command: 'git status' }) !== '')
  ok('capability.git_read_allowed_write_denied',
    shellCommandDenial({ command: 'git status --short', root: TREE }) === ''
    && shellCommandDenial({ command: 'git log -1 --oneline', root: TREE }) === ''
    && shellCommandDenial({ command: 'git branch', root: TREE }) === ''
    && shellCommandDenial({ command: 'git commit -m x', root: TREE }) !== ''
    && shellCommandDenial({ command: 'git branch neu', root: TREE }) !== ''
    && shellCommandDenial({ command: 'echo $(git push)', root: TREE }) !== ''
    && shellCommandDenial({ command: 'git log --output=/tmp/x', root: TREE }) !== '')
  let listedDenied = false
  try {
    await execTool('shell', { command: 'git status --short' },
      { role: 'code-researcher', agentId: 'agent-capable-1', workspaceRoot: TREE, factoryWorktree: TREE })
  } catch { listedDenied = true }
  ok('capability.exec_shell_listed_agent_runs', listedDenied === false)
  let unlistedDenied = false
  try {
    await execTool('shell', { command: 'git status --short' },
      { role: 'code-researcher', agentId: 'agent-other', workspaceRoot: TREE, factoryWorktree: TREE })
  } catch { unlistedDenied = true }
  ok('capability.exec_shell_unlisted_denied', unlistedDenied === true)
  // Angebot = Ausfuehrung: dieselbe Identitaet, die shell laufen laesst, darf
  // schreiben. Der Gate darf die Rolle nicht mehr fest auf editor klemmen.
  let capableWriteDenied = false
  let capableWriteResult = null
  try {
    capableWriteResult = await execTool('write_file', { path: 'capable-write.txt', content: 'work\n' },
      { role: 'code-researcher', agentId: 'agent-capable-1', workspaceRoot: TREE, factoryWorktree: TREE })
  } catch { capableWriteDenied = true }
  ok('capability.exec_write_file_listed_agent_runs',
    capableWriteDenied === false && !capableWriteResult?.error,
    capableWriteDenied ? 'geworfen' : JSON.stringify(capableWriteResult).slice(0, 120))
  let unlistedWriteDenied = false
  let unlistedWriteCreated = false
  try {
    await execTool('write_file', { path: 'unlisted-write.txt', content: 'x\n' },
      { role: 'code-researcher', agentId: 'agent-other', workspaceRoot: TREE, factoryWorktree: TREE })
  } catch { unlistedWriteDenied = true }
  // Testaufbau: Die abgelehnte Datei darf nach dem Lauf nicht existieren.
  try { await stat(path.join(TREE, 'unlisted-write.txt')); unlistedWriteCreated = true } catch {}
  ok('capability.exec_write_file_unlisted_denied', unlistedWriteDenied === true && !unlistedWriteCreated,
    `denied=${unlistedWriteDenied} created=${unlistedWriteCreated}`)
  delete process.env.FACTORY_CAPABLE_AGENTS
}

// Windows haelt eine offene SQLite-Datei im Baum gesperrt. Erst schliessen,
// dann den Temp-Baum entfernen; sonst stirbt die Suite nach dem letzten PASS
// an EBUSY und das Gate sieht 19/20 statt 20/20.
try { (await import('../lib/db.mjs')).closeDb() } catch {}
await rm(TMP, { recursive: true, force: true })
// Der Footer zaehlte vorher ein Literal (14) — eine Pruefung mehr und er log.
console.log(`PASS  tools (${checks} Pruefungen, ${failed} Fehler)`)
process.exit(failed ? 1 : 0)
