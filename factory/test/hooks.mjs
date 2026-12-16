// Interne Hooks: Rollenmatrix, Pfadgrenzen, Runtime-Schutz, Freigaben,
// Job-Template-Payloads und der optionale IDE-Adapter. Kein Modellaufruf.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmod, mkdtemp, mkdir, readFile, readdir, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(here, '../..')
const work = await mkdtemp(path.join(tmpdir(), 'factory-hooks-'))
const logFile = path.join(work, 'hooks.jsonl')
process.env.FACTORY_DB = path.join(work, 'factory.db')
process.env.FACTORY_HOOK_LOG = logFile
process.env.FACTORY_WORKERS = '0'

let pass = 0
let fail = 0
function ok(name, condition, detail = '') {
  if (condition) {
    pass += 1
    console.log(`PASS  hooks.${name}`)
  } else {
    fail += 1
    console.log(`FAIL  hooks.${name}${detail ? ` — ${detail}` : ''}`)
  }
}
async function throws(fn, pattern) {
  try {
    await fn()
    return false
  } catch (error) {
    return pattern ? pattern.test(error.message) : true
  }
}

const { preToolUse } = await import('../lib/hooks.mjs')
const { execTool } = await import('../lib/tools.mjs')
const { resolveShell } = await import('../lib/shell-runtime.mjs')
const { enqueue } = await import('../lib/orchestrator.mjs')
// Pfad- und Rollengrenzen, nicht die Freigabe: der Kontext ist freigegeben.
// `factoryWorktree` ist die Grenze des Schreib-Guards: nur in einem
// Fabrik-Arbeitsbaum wird geschrieben. Hier ist das der Test-Workspace.
const ctx = (role, workspaceRoot = work) => ({ role, jobId: 'job-test', workspaceRoot, factoryWorktree: workspaceRoot, approvals: ['edit'] })

try {
  await mkdir(path.join(work, 'src'), { recursive: true })
  await writeFile(path.join(work, 'src', 'file.txt'), 'ok\n', 'utf8')

  // 1-6 Rollenmatrix
  ok('read_role', (await preToolUse({ tool: 'read_file', args: { path: 'src/file.txt' }, context: ctx('code-researcher') })).allow)
  ok('write_editor', (await preToolUse({ tool: 'write_file', args: { path: 'src/new.txt' }, context: ctx('editor') })).allow)
  const writeCrosscheck = await preToolUse({ tool: 'write_file', args: { path: 'src/new.txt' }, context: ctx('crosscheck') })
  ok('write_crosscheck_denied', !writeCrosscheck.allow && writeCrosscheck.guard === 'rolle-werkzeug')
  ok('unknown_tool_denied', !(await preToolUse({ tool: 'gibt_es_nicht', args: {}, context: ctx('editor') })).allow)
  ok('shell_editor_allowed', (await preToolUse({ tool: 'shell', args: { command: 'printf ok' }, context: ctx('editor') })).allow)
  ok('shell_crosscheck_denied', !(await preToolUse({ tool: 'shell', args: { command: 'printf ok' }, context: ctx('crosscheck') })).allow)
  ok('shell_readonly_denied', !(await preToolUse({ tool: 'shell', args: { command: 'printf ok' }, context: { ...ctx('editor'), workspaceReadOnly: true } })).allow)
  ok('run_test_role_denied', !(await preToolUse({ tool: 'run_test', args: { suite: 'node-check', path: 'test/x.mjs' }, context: ctx('crosscheck') })).allow)
  ok('dispatch_role_denied', !(await preToolUse({ tool: 'dispatch_job', args: { role: 'editor', task: 'x' }, context: ctx('editor') })).allow)
  ok('release_scope_denied', !(await preToolUse({ tool: 'release_job', args: { job_id: 'job-x', scope: 'root' }, context: ctx('team-lead') })).allow)

  // 8-12 Pfadgrenzen
  ok('env_denied', !(await preToolUse({ tool: 'read_file', args: { path: '.env' }, context: ctx('code-researcher') })).allow)
  ok('git_denied', !(await preToolUse({ tool: 'read_file', args: { path: '.git/config' }, context: ctx('code-researcher') })).allow)
  ok('state_denied', !(await preToolUse({ tool: 'read_file', args: { path: 'factory/state/hooks.jsonl' }, context: ctx('code-researcher', ROOT) })).allow)
  ok('traversal_denied', !(await preToolUse({ tool: 'read_file', args: { path: '../outside.txt' }, context: ctx('code-researcher') })).allow)
  ok('absolute_denied', !(await preToolUse({ tool: 'read_file', args: { path: '/etc/passwd' }, context: ctx('code-researcher') })).allow)

  // 13-15 Runtime-Schutz
  const runtime = await preToolUse({ tool: 'write_file', args: { path: 'factory/lib/tools.mjs' }, context: ctx('editor', ROOT) })
  ok('runtime_write_denied', !runtime.allow && /Runtime-Datei/.test(runtime.reason))
  ok('runtime_read_allowed', (await preToolUse({ tool: 'read_file', args: { path: 'factory/lib/tools.mjs' }, context: ctx('code-researcher', ROOT) })).allow)
  ok('host_runtime_write_allowed', (await preToolUse({ tool: 'write_file', args: { path: 'factory/lib/tools.mjs' }, context: { ...ctx('host', ROOT), hostAdapter: true } })).allow)
  ok('host_role_without_adapter_denied', !(await preToolUse({ tool: 'write_file', args: { path: 'src/x.txt' }, context: ctx('host') })).allow)
  ok('path_normalized_dot_denied', !(await preToolUse({ tool: 'write_file', args: { path: 'factory/lib/./hooks.mjs' }, context: ctx('editor', ROOT) })).allow)
  ok('path_absolute_inside_denied', !(await preToolUse({ tool: 'write_file', args: { path: path.join(ROOT, 'factory/lib/hooks.mjs') }, context: ctx('editor', ROOT) })).allow)
  ok('kernel_orchestrator_denied', !(await preToolUse({ tool: 'write_file', args: { path: 'factory/lib/orchestrator.mjs' }, context: ctx('editor', ROOT) })).allow)
  ok('kernel_ui_denied', !(await preToolUse({ tool: 'write_file', args: { path: 'factory/ui/release.js' }, context: ctx('editor', ROOT) })).allow)
  ok('kernel_release_service_denied', !(await preToolUse({ tool: 'write_file', args: { path: 'factory/lib/release-service.mjs' }, context: ctx('editor', ROOT) })).allow)
  ok('kernel_skill_denied', !(await preToolUse({ tool: 'write_file', args: { path: 'skill/code-research.md' }, context: ctx('editor', ROOT) })).allow)
  ok('search_code_allowed', (await preToolUse({ tool: 'search_code', args: { pattern: 'needle' }, context: ctx('code-researcher') })).allow)

  // 16-19 Ausfuehrungspfad
  ok('exec_secret_denied', await throws(() => execTool('read_file', { path: '.env' }, ctx('code-researcher')), /blockiert/))
  ok('exec_write_denied', await throws(() => execTool('write_file', { path: 'src/x.txt', content: 'x' }, ctx('crosscheck')), /blockiert/))
  ok('exec_write_dot_denied', await throws(() => execTool('write_file', { path: 'factory/lib/./hooks.mjs', content: 'x' }, ctx('editor', ROOT)), /blockiert|schreibgeschuetzt/))
  ok('exec_write_absolute_denied', await throws(() => execTool('write_file', { path: path.join(ROOT, 'factory/lib/hooks.mjs'), content: 'x' }, ctx('editor', ROOT)), /blockiert|schreibgeschuetzt/))
  const shellOut = await execTool('shell', { command: 'printf shell-ok' }, ctx('editor'))
  ok('exec_shell_editor', shellOut.ok && shellOut.exit === 0 && shellOut.stdout.includes('shell-ok'))
  ok('exec_shell_version', typeof shellOut.shellVersion === 'string' && shellOut.shellVersion.length > 0, `${shellOut.shell} ${shellOut.shellVersion}`)
  ok('exec_shell_publish_denied', await throws(() => execTool('shell', { command: 'git push origin main' }, ctx('editor')), /Veröffentlichung|Release-Service/))
  ok('shell_secret_denied', !(await preToolUse({ tool: 'shell', args: { command: 'cat factory/secrets/key.txt' }, context: ctx('editor') })).allow)
  ok('shell_env_denied', !(await preToolUse({ tool: 'shell', args: { command: 'cat .env' }, context: ctx('editor') })).allow)
  ok('shell_git_log_allowed', (await preToolUse({ tool: 'shell', args: { command: 'git log --oneline -5' }, context: ctx('editor') })).allow)
  ok('shell_git_commit_denied', !(await preToolUse({ tool: 'shell', args: { command: 'git commit -m x' }, context: ctx('editor') })).allow)
  ok('shell_runtime_write_denied', !(await preToolUse({ tool: 'shell', args: { command: 'printf x > factory/lib/tools.mjs' }, context: ctx('editor', ROOT) })).allow)
  ok('shell_runtime_read_allowed', (await preToolUse({ tool: 'shell', args: { command: 'cat factory/lib/tools.mjs' }, context: ctx('editor', ROOT) })).allow)
  ok('shell_workspace_write_allowed', (await preToolUse({ tool: 'shell', args: { command: 'printf x > src/shell-new.txt' }, context: ctx('editor') })).allow)
  // `cp -t <ziel> <quelle>`: das Schreibziel ist das `-t`-Argument, nicht das
  // letzte Wort. Ohne diese Form waere das Runtime-Ziel unerkannt.
  ok('shell_cp_target_denied', !(await preToolUse({ tool: 'shell', args: { command: 'cp -t factory/lib/tools.mjs src/file.txt' }, context: ctx('editor', ROOT) })).allow)
  ok('shell_cp_target_long_denied', !(await preToolUse({ tool: 'shell', args: { command: 'cp --target-directory=factory/lib/tools.mjs src/file.txt' }, context: ctx('editor', ROOT) })).allow)
  // Backtick-Substitution in Argumentposition: der Guard muss `git` darin
  // erkennen, wie `gitPublishVerb` es fuer Publish-Verben tut.
  ok('shell_backtick_git_denied', !(await preToolUse({ tool: 'shell', args: { command: 'echo `git push`' }, context: ctx('editor') })).allow)
  const shellWrite = await execTool('shell', { command: 'printf hallo > src/shell-written.txt' }, ctx('editor'))
  ok('exec_shell_writes_workspace', shellWrite.ok && (await readFile(path.join(work, 'src', 'shell-written.txt'), 'utf8')) === 'hallo')
  const linuxShell = resolveShell({ platform: 'linux', env: { PATH: '/usr/bin' }, exists: (file) => file === '/usr/bin/bash' })
  ok('shell_runtime_bash_linux', linuxShell.name === 'bash' && linuxShell.args('echo ok')[0] === '-c', linuxShell.file)
  const psShell = resolveShell({ platform: 'win32', env: { PATH: '/fake' }, exists: (file) => /[\\/]pwsh\.exe$/i.test(file) })
  ok('shell_runtime_powershell_fallback', psShell.name === 'powershell' && /pwsh\.exe$/i.test(psShell.file), psShell.file)
  const cmdShell = resolveShell({ platform: 'win32', env: {}, exists: () => false })
  ok('shell_runtime_cmd_fallback', cmdShell.name === 'cmd' && /cmd/i.test(cmdShell.file) && cmdShell.args('echo ok').includes('/c'), cmdShell.file)
  const customCmd = resolveShell({ platform: 'linux', env: { FACTORY_SHELL: 'cmd.exe' }, exists: () => false })
  ok('shell_runtime_custom_cmd', customCmd.name === 'cmd' && customCmd.args('echo ok').includes('/d'), customCmd.file)
  const written = await execTool('write_file', { path: 'src/new.txt', content: 'hallo' }, ctx('editor'))
  ok('exec_editor_write', written.written === true && (await readFile(path.join(work, 'src', 'new.txt'), 'utf8')) === 'hallo')
  await writeFile(path.join(work, 'src', 'needle.txt'), 'needle\n', 'utf8')
  const search = await execTool('search_code', { pattern: 'needle' }, ctx('code-researcher'))
  ok('exec_search_code', Array.isArray(search.hits) && search.hits.length > 0, `${search.hits?.length ?? 0} Treffer`)

  // Symlink-Grenze: Blatt-Symlink, geschuetztes Ziel, dangling Ziel.
  await symlink(path.join(work, 'src', 'file.txt'), path.join(work, 'src', 'link-in'))
  ok('symlink_leaf_denied', await throws(() => execTool('write_file', { path: 'src/link-in', content: 'x' }, ctx('editor')), /Symlink/))
  await mkdir(path.join(work, 'factory', 'lib'), { recursive: true })
  await writeFile(path.join(work, 'factory', 'lib', 'hooks.mjs'), '// ziel\n', 'utf8')
  await symlink(path.join(work, 'factory', 'lib', 'hooks.mjs'), path.join(work, 'sneaky'))
  ok('symlink_protected_target_denied', await throws(() => execTool('write_file', { path: 'sneaky', content: 'x' }, ctx('editor')), /schreibgeschuetzt|Symlink/))
  const danglingTarget = path.join(tmpdir(), `factory-dangling-${process.pid}.txt`)
  await rm(danglingTarget, { force: true })
  await symlink(danglingTarget, path.join(work, 'dangling'))
  const danglingDenied = await throws(() => execTool('write_file', { path: 'dangling', content: 'escape' }, ctx('editor')), /Symlink/)
  ok('symlink_dangling_denied', danglingDenied && (await stat(danglingTarget).catch(() => null)) === null)

  // Verzeichnis-Symlink in einen geschuetzten Baum ist derselbe Bypass wie ein
  // Blatt-Symlink und muss vor mkdir scheitern.
  await mkdir(path.join(work, 'workspaces', 'edit'), { recursive: true })
  for (const [name, target] of [['ui', 'factory/ui'], ['git', '.git'], ['state', 'factory/state']]) {
    await mkdir(path.join(work, target), { recursive: true })
    await symlink(path.join(work, target), path.join(work, 'workspaces', 'edit', name))
  }
  const dirUi = await throws(() => execTool('write_file', { path: 'workspaces/edit/ui/evil.js', content: 'x' }, ctx('editor')), /gesperrt/)
  ok('symlink_dir_ui_denied', dirUi && (await stat(path.join(work, 'factory', 'ui', 'evil.js')).catch(() => null)) === null)
  const dirGit = await throws(() => execTool('write_file', { path: 'workspaces/edit/git/config2', content: 'x' }, ctx('editor')), /gesperrt/)
  ok('symlink_dir_git_denied', dirGit && (await stat(path.join(work, '.git', 'config2')).catch(() => null)) === null)
  const dirState = await throws(() => execTool('write_file', { path: 'workspaces/edit/state/jobs.db', content: 'x' }, ctx('editor')), /gesperrt/)
  ok('symlink_dir_state_denied', dirState && (await stat(path.join(work, 'factory', 'state', 'jobs.db')).catch(() => null)) === null)

  // Shell ueber einen Symlink aus dem Baum heraus: lexikalisch innen, real
  // aussen. Der Guard muss das Schreibziel sperren, nicht nur die absolute
  // Schutzliste pruefen (die den Ausbruch sonst durchliesse).
  const outsideDir = await mkdtemp(path.join(tmpdir(), 'factory-hooks-outside-'))
  await symlink(outsideDir, path.join(work, 'escape'))
  ok('shell_symlink_escape_denied', !(await preToolUse({ tool: 'shell', args: { command: 'printf x > escape/pwned.txt' }, context: ctx('editor') })).allow)
  ok('shell_symlink_escape_not_written', (await stat(path.join(outsideDir, 'pwned.txt')).catch(() => null)) === null)
  await rm(outsideDir, { recursive: true, force: true })

  await writeFile(path.join(work, 'src', 'file2.txt'), 'old\n', 'utf8')
  await symlink(path.join(work, 'src', 'file2.txt'), path.join(work, 'src', 'link2'))
  ok('replace_symlink_denied', await throws(() => execTool('replace_in_file', { path: 'src/link2', old_string: 'old', new_string: 'new' }, ctx('editor')), /Symlink/))
  ok('exec_read_ok', (await execTool('read_file', { path: 'src/file.txt' }, ctx('code-researcher'))).text.trim() === 'ok')

  // 20-21 Job-Templates gegen die Rollenwahrheit
  const jobDir = path.join(ROOT, 'factory', 'jobs')
  const roleDir = path.join(ROOT, 'factory', 'roles')
  const jobFiles = (await readdir(jobDir)).filter((name) => name.endsWith('.json')).sort()
  const allRoles = (await readdir(roleDir)).filter((name) => name.endsWith('.txt')).map((name) => name.replace(/\.txt$/, '')).sort()
  // Legacy-Identitaeten sind Systemjobs, keine Projektauftraege. `legacyTargetProblem`
  // in `job-queue.mjs` verlangt fuer sie `targetAgentKey` (jobKind `legacy_system`,
  // aktiver Agent der Team-Linie `legacy`, passende Rolle). Eine Vorlage aus
  // role/task/context kann das nicht ausdruecken, und ein Projektjob darf einen
  // Legacy-Agenten nie greifen. Eine erfundene Vorlage waere hier der Fehler,
  // nicht die Luecke: der Sollwert ist die Menge der Projektrollen.
  const systemRoles = allRoles.filter((name) => name.startsWith('legacy-'))
  const roleFiles = allRoles.filter((name) => !name.startsWith('legacy-'))
  const templates = []
  const templatePayloads = []
  let templatesValid = true
  for (const file of jobFiles) {
    let data
    try {
      data = JSON.parse(await readFile(path.join(jobDir, file), 'utf8'))
    } catch {
      templatesValid = false
      continue
    }
    const keys = Object.keys(data).sort().join(',')
    if (keys !== 'context,role,task') templatesValid = false
    if (!data.role || !data.task || typeof data.context !== 'string') templatesValid = false
    // Eine Vorlage fuer eine Systemrolle ist ungueltig, nicht nur unbedeutend.
    if (data.role && (!roleFiles.includes(data.role) || systemRoles.includes(data.role))) templatesValid = false
    templates.push(data.role)
    templatePayloads.push(data)
  }
  ok('job_templates_payload', templatesValid, `${jobFiles.length} Dateien, ${templates.length} valide`)
  ok('job_templates_cover_roles',
    templates.slice().sort().join(',') === roleFiles.join(',') && templates.every((role) => !systemRoles.includes(role)),
    `${templates.length} Templates / ${roleFiles.length} Projektrollen (${systemRoles.length} Legacy-Systemrollen bewusst ohne Vorlage)`)
  let enqueued = 0
  for (const payload of templatePayloads) {
    const job = await enqueue(payload)
    if (job?.id) enqueued += 1
  }
  ok('job_templates_enqueue', enqueued === templatePayloads.length, `${enqueued}/${templatePayloads.length} eingereiht`)
  ok('enqueue_unknown_role_rejected', await throws(() => enqueue({ role: 'gibt-es-nicht', task: 'x' }), /Rolle unbekannt/))
  const { KNOWN_TOOLS } = await import('../lib/hooks.mjs')
  const { toolDefsFor } = await import('../lib/tools.mjs')
  const advertised = new Set()
  for (const role of roleFiles) {
    for (const def of toolDefsFor(role)) advertised.add(def.function.name)
  }
  ok(
    'tools_matrix',
    [...advertised].sort().join(',') === [...KNOWN_TOOLS].sort().join(','),
    `defs=${[...advertised].sort().join(',')} guards=${[...KNOWN_TOOLS].sort().join(',')}`,
  )

  // 22-23 Rollen behaupten keine Rechte, die der Code nicht gibt
  const roleText = async (name) => readFile(path.join(roleDir, `${name}.txt`), 'utf8')
  const editor = await roleText('editor')
  const gate = await roleText('gate')
  const preflight = await roleText('preflight')
  const searcher = await roleText('code-searcher')
  const postCommit = await roleText('post-commit')
  const publish = await roleText('publish')
  const kontext = await roleText('kontext')
  ok(
    'roles_honest',
    !/vorhandenen Tests/.test(editor) &&
      !/hard_cap|Hotzone/.test(editor) &&
      !/Fuehre genau diesen Befehl aus/.test(gate) &&
      !/Fuehre genau diesen Befehl aus/.test(preflight) &&
      !/code_search/.test(searcher) &&
      /search_code/.test(searcher) &&
      !/über den Hook|ueber den Hook/.test(postCommit) &&
      !/AGENTS\.md/.test(publish) &&
      !/docs\/INDEX\.md/.test(kontext),
  )
  const adapterFiles = await Promise.all(
    ['freebuff-hooks.mjs', 'freebuff-hooks.json'].map((name) => readFile(path.join(ROOT, 'factory', 'hooks', name), 'utf8')),
  )
  const hooksReadme = await readFile(path.join(ROOT, 'factory', 'hooks', 'README.md'), 'utf8')
  ok(
    'hooks_no_legacy',
    adapterFiles.every((text) => !/\.agents_factory|C:\/Users|C:\\\\Users/.test(text)) &&
      !/C:\/Users|C:\\\\Users/.test(hooksReadme),
  )

  // 24-26 Adapter: Deny, Allow, Git-Bremse
  const adapter = path.join(ROOT, 'factory', 'hooks', 'freebuff-hooks.mjs')
  const runAdapter = (tool, input) => spawnSync(process.execPath, [adapter, 'before'], {
    input: JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: tool, tool_input: input }),
    encoding: 'utf8',
    env: { ...process.env, CLAUDE_PROJECT_DIR: work, FACTORY_HOOK_LOG: logFile, FACTORY_RELEASE_APPROVED: '' },
  })
  ok('adapter_denies_secret', runAdapter('write_file', { file_path: '.env' }).status === 2)
  ok('adapter_allows_source', runAdapter('write_file', { file_path: 'src/adapter.txt' }).status === 0)
  ok('adapter_blocks_git', runAdapter('run_terminal_command', { command: 'git push origin main' }).status === 2)
  ok('adapter_blocks_git_options', runAdapter('run_terminal_command', { command: 'git -c user.name=x push origin main' }).status === 2)
  ok('adapter_blocks_shell_git', runAdapter('run_terminal_command', { command: 'sh -c "git push origin main"' }).status === 2)

  // 27+ Git-Filter gegen die Shell: der Filter verglich rohen Text, die Shell
  // wertet Text aus. `g""it push` war fuer den Filter kein Git und fuer
  // `/bin/sh -lc` genau `git push`. Jeder Fall unten zeigt beides: was der
  // Filter liest und was die Shell daraus macht. Der Platzhalter-`git` im PATH
  // gibt nur argv aus — es wird nichts gepusht.
  const { gitPublishVerb } = await import('../lib/hooks.mjs')
  const shellPath = process.env.FACTORY_SHELL || (process.platform === 'win32' ? 'bash' : '/bin/sh')
  const shimDir = path.join(work, 'shim')
  await mkdir(shimDir, { recursive: true })
  await writeFile(path.join(shimDir, 'git'), '#!/bin/sh\nprintf "%s\\n" "$*"\n', 'utf8')
  await chmod(path.join(shimDir, 'git'), 0o755)
  // Die Probe laeuft nur dort, wo die Shell auch die des Werkzeugs ist; unter
  // Windows ist `sh` nicht gesetzt und die Probe waere eine Behauptung.
  const shellArgv = process.platform === 'win32' ? () => 'windows: keine sh-Probe' : (command) => {
    const run = spawnSync(shellPath, ['-lc', command], {
      encoding: 'utf8',
      env: { ...process.env, PATH: `${shimDir}:/usr/bin:/bin` },
    })
    return (run.stdout || '').trim().replace(/\n/g, ' | ') || `(kein git) status=${run.status}`
  }
  const verbCase = (name, command, expected) => {
    const verb = gitPublishVerb(command)
    ok(name, verb === expected, `${JSON.stringify(command)} -> filter=${JSON.stringify(verb)} shell=${JSON.stringify(shellArgv(command))}`)
  }

  verbCase('verb_quotes_double', 'g""it push origin main', 'push')
  verbCase('verb_quotes_single', "g''it push origin main", 'push')
  verbCase('verb_backslash_name', 'g\\it push origin main', 'push')
  verbCase('verb_line_continuation', 'git pu\\\nsh origin main', 'push')
  verbCase('verb_ifs', 'git${IFS}push origin main', 'push')
  verbCase('verb_backslash_space', 'git\\ push origin main', 'push')
  verbCase('verb_case', 'GIT PUSH origin main', 'push')
  verbCase('verb_github_quoted', 'g""h pr create --title x', 'pr')
  verbCase('verb_sudo_git', 'sudo git push origin main', 'push')
  verbCase('verb_env_git', 'env git push origin main', 'push')
  verbCase('verb_chain', 'printf x; g""it push origin main', 'push')
  verbCase('verb_sh_c', 'sh -c \'g""it push\'', 'push')
  verbCase('verb_substitution', 'echo $(git push)', 'push')
  verbCase('verb_git_options', 'git -c user.name=x push origin main', 'push')

  // Gegenprobe: Text, den die Shell nicht als Git ausfuehrt, bleibt erlaubt.
  verbCase('no_verb_quoted_text', 'echo "git push"', '')
  verbCase('no_verb_grep', 'grep -rn "git push" docs', '')
  verbCase('no_verb_git_read', 'git log --oneline -5', '')
  verbCase('no_verb_git_status', 'git status --short', '')
  verbCase('no_verb_gh_read', 'gh pr view 12', '')

  ok('adapter_blocks_quoted_git', runAdapter('run_terminal_command', { command: 'g""it push origin main' }).status === 2,
    `status=${runAdapter('run_terminal_command', { command: 'g""it push origin main' }).status}`)
  ok('adapter_blocks_single_quoted_git', runAdapter('run_terminal_command', { command: "g''it push origin main" }).status === 2)
  ok('adapter_allows_quoted_text', runAdapter('run_terminal_command', { command: 'echo "git push"' }).status === 0)
} finally {
  await rm(work, { recursive: true, force: true }).catch(() => {})
  for (const suffix of ['', '-wal', '-shm']) {
    await rm(`${process.env.FACTORY_DB}${suffix}`, { force: true }).catch(() => {})
  }
}

console.log(`hooks: ${pass} PASS, ${fail} FAIL`)
process.exitCode = fail ? 1 : 0
