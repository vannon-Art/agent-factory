// Intake: die Entscheidung, welche Line laeuft, und ihre Ausfuehrung.
//
// Der Kern ist reine Klassifikation (kein Netz, keine DB) plus drei duenne
// Verzweigungen. Der Chat-Pfad laeuft zusaetzlich durch den echten Daemon
// gegen einen lokalen Provider-Stub: geprueft wird, dass die Direktantwort
// ohne Werkzeuge, ohne Job und ohne Mission zurueckkommt.
import http from 'node:http'
import path from 'node:path'
import os from 'node:os'
import { spawn } from 'node:child_process'
import { mkdir, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(os.tmpdir(), `factory-intake-${process.pid}`)
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

await rm(TMP, { recursive: true, force: true })
await mkdir(TMP, { recursive: true })
process.env.FACTORY_DB = path.join(TMP, 'intake.db')
process.env.FACTORY_DATA_DIR = TMP

const { classifyLane, classifyMissionShape, LANES, CHAT_MAX, runIntake, guardDirectReply } = await import('../lib/intake.mjs')
const { statusDigest } = await import('../lib/intake/digest.mjs')

// --- 1. Klassifikation -------------------------------------------------------
const lane = (input) => classifyLane(input).lane
const reason = (input) => classifyLane(input).reason

let empty = ''
try { classifyLane({ task: '   ' }) } catch (error) { empty = error.code }
ok('lane.rejects_empty', empty === 'bad_request' && LANES.length === 3, `code=${empty}`)

ok('lane.explicit_chat', lane({ task: 'irgendwas', mode: 'chat' }) === 'chat')
ok('lane.explicit_quick', lane({ task: 'irgendwas', mode: 'quick' }) === 'quick')
ok('lane.explicit_mission', lane({ task: 'irgendwas', mode: 'mission' }) === 'mission')

let badMode = ''
try { classifyLane({ task: 'x', mode: 'turbo' }) } catch (error) { badMode = error.code }
ok('lane.rejects_unknown_mode', badMode === 'bad_request', `code=${badMode}`)

ok('lane.question_is_chat',
  lane({ task: 'Was ist die Hauptstadt von Frankreich?' }) === 'chat',
  reason({ task: 'Was ist die Hauptstadt von Frankreich?' }))

ok('lane.small_task_is_quick',
  lane({ task: 'fix typo in README' }) === 'quick',
  reason({ task: 'fix typo in README' }))

// Eine Frage bleibt eine Frage, bis der Umfang sie zur Recherche macht.
ok('lane.question_326_is_chat',
  lane({ task: `Warum ist der Job rot? ${'Er lief gegen eine Wand. '.repeat(14)}` }) === 'chat',
  `len=${`Warum ist der Job rot? ${'Er lief gegen eine Wand. '.repeat(14)}`.length}`)

// Der Kontext ist Rahmen, kein Umfang.
ok('lane.context_does_not_flip_question',
  lane({ task: 'Was ist 2+2?', context: 'x'.repeat(700) }) === 'chat',
  reason({ task: 'Was ist 2+2?', context: 'x'.repeat(700) }))

// Hoeflichkeit ist kein Auftrag: kein editor-Job fuer "Danke".
ok('lane.greeting_is_chat',
  lane({ task: 'Hi' }) === 'chat' && lane({ task: 'Danke!' }) === 'chat' && lane({ task: 'ok' }) === 'chat')

// Die Verb-Liste darf Nomen nicht als Handlung lesen und Imperative nicht
// verpassen. Beides ist gemessen, nicht geraten.
ok('lane.imperative_is_quick',
  lane({ task: 'Mach das Fenster zu' }) === 'quick' && lane({ task: 'behebe den Fehler' }) === 'quick',
  `mach=${lane({ task: 'Mach das Fenster zu' })}, behebe=${lane({ task: 'behebe den Fehler' })}`)
ok('lane.noun_is_not_action', lane({ task: 'Der Baum ist gross.' }) === 'chat', reason({ task: 'Der Baum ist gross.' }))
ok('lane.weak_mission_word_in_question_is_chat',
  lane({ task: 'Was ist der Plan fuer morgen?' }) === 'chat' && lane({ task: 'Refactor die Auth-Schicht?' }) === 'mission',
  `plan=${lane({ task: 'Was ist der Plan fuer morgen?' })}, refactor=${lane({ task: 'Refactor die Auth-Schicht?' })}`)

let chatCap = ''
try { classifyLane({ task: 'x'.repeat(700), mode: 'chat' }) } catch (error) { chatCap = error.code }
ok('lane.explicit_chat_has_cap', chatCap === 'bad_request', `code=${chatCap}`)

// Chat hat keine Werkzeuge: ein Dateibezug braucht einen Job.
ok('lane.code_is_not_chat',
  lane({ task: 'was steht in factory/config.json?' }) === 'quick',
  reason({ task: 'was steht in factory/config.json?' }))

ok('lane.keyword_is_mission',
  lane({ task: 'Refactor die Auth-Schicht' }) === 'mission',
  reason({ task: 'Refactor die Auth-Schicht' }))

ok('lane.long_is_mission',
  lane({ task: `Bitte pruefe ${'sehr '.repeat(140)}genau.` }) === 'mission',
  reason({ task: 'langer Text' }))

ok('lane.codeblock_is_mission',
  lane({ task: 'Nimm das:\n```js\nconst a = 1\n```' }) === 'mission',
  reason({ task: 'Codeblock' }))

ok('lane.orchestrator_is_mission',
  lane({ task: 'kleine Frage?', role: 'orchestrator' }) === 'mission')

// Die Lane waehlt die Struktur, die Rolle den ersten Bearbeiter.
ok('lane.role_tester',
  classifyLane({ task: 'teste die API' }).role === 'test-agent',
  classifyLane({ task: 'teste die API' }).role)
ok('lane.role_code_searcher',
  classifyLane({ task: 'was steht in config.json?' }).role === 'code-searcher',
  classifyLane({ task: 'was steht in config.json?' }).role)
ok('lane.research_has_registered_role',
  classifyLane({ task: 'recherchiere die GitHub API' }).role === 'code-searcher',
  classifyLane({ task: 'recherchiere die GitHub API' }).role)
ok('lane.explicit_research_is_quick',
  classifyLane({ task: 'recherchiere die GitHub API' }).lane === 'quick',
  classifyLane({ task: 'recherchiere die GitHub API' }).lane)
ok('lane.role_editor_for_edit',
  classifyLane({ task: 'fix typo in README' }).role === 'editor',
  classifyLane({ task: 'fix typo in README' }).role)
ok('shape.refactor_deep', classifyMissionShape('Refactor die Auth-Schicht') === 'deep')
ok('shape.rename_small', classifyMissionShape('Benenne die Variable um') === 'small')
ok('shape.plain_standard', classifyMissionShape('x'.repeat(300)) === 'standard')
ok('shape.long_with_kleine_is_not_small',
  classifyMissionShape(('x kleine Entscheidung '.repeat(50))) === 'standard',
  classifyMissionShape(('x kleine Entscheidung '.repeat(50))))

// Kein Verb, keine Frage: eine Nachricht, kein Auftrag. Bis 600 Zeichen.
ok('lane.description_is_chat',
  lane({ task: 'Ich habe heute einen ziemlich langen Tag hinter mir und wollte nur kurz wissen, wie es dem Projekt geht und ob irgendwas auffaellig ist.' }) === 'chat',
  reason({ task: 'Plauderei' }))

// Die Grenze ist die Umfangsgrenze, nicht die Laenge eines kurzen Auftrags:
// ein 284-Zeichen-Auftrag mit Verb ist genau die Abkuerzung, die gemeint war.
ok('lane.action_284_is_quick',
  lane({ task: 'Benenne die Variable in der Sitzungsliste um, passe alle Verwendungen an und pruefe anschliessend mit dem Testlauf, dass nichts anderes kaputtgegangen ist und die Ausgabe weiterhin stimmt.' }) === 'quick',
  reason({ task: '284 Zeichen mit Verb' }))

const atLimit = 'a'.repeat(CHAT_MAX)
ok('lane.limit_600_is_chat', lane({ task: atLimit }) === 'chat' && lane({ task: `${atLimit}a` }) === 'mission',
  `600=${lane({ task: atLimit })}, 601=${lane({ task: `${atLimit}a` })}`)

// --- 1b. Werkzeug-Vorfilter --------------------------------------------------
// Der Nutzer tippt seine Sprache. Die Runtime uebersetzt Kommandos, bevor der
// Chat sie sieht. Der Chat hat keine Werkzeuge und darf nie nach einem Job
// oder Kommando fragen.
const { prefilter } = await import('../lib/intake/prefilter.mjs')

ok('prefilter.plain_text_unchanged',
  prefilter('Was ist 2+2?').text === 'Was ist 2+2?' && prefilter('Was ist 2+2?').intent === null)
ok('prefilter.git_status_is_read',
  prefilter('git status').intent === 'git' && prefilter('git status').lane === 'quick'
    && prefilter('git status').role === 'code-searcher', prefilter('git status').text)
ok('prefilter.git_push_is_mission',
  prefilter('git push origin main').intent === 'git' && prefilter('git push origin main').lane === 'mission'
    && prefilter('git push origin main').role === 'orchestrator')
ok('prefilter.bare_pull_is_mission',
  prefilter('pull main').intent === 'git' && prefilter('pull main').lane === 'mission',
  prefilter('pull main').text)
ok('prefilter.npm_test_is_test_agent',
  prefilter('npm test').intent === 'test' && prefilter('npm test').lane === 'quick'
    && prefilter('npm test').role === 'test-agent')
ok('prefilter.npm_build_is_test_agent',
  prefilter('npm run build').intent === 'build' && prefilter('npm run build').role === 'test-agent')
ok('prefilter.read_command_is_code_searcher',
  prefilter('cat factory/config.json').intent === 'read' && prefilter('cat factory/config.json').lane === 'quick'
    && prefilter('cat factory/config.json').role === 'code-searcher')

ok('lane.analysis_is_quick',
  lane({ task: 'analysiere nach einem pull der main' }) === 'quick',
  reason({ task: 'analysiere nach einem pull der main' }))
ok('lane.analysis_role_is_research',
  classifyLane({ task: 'analysiere nach einem pull der main' }).role === 'code-searcher',
  classifyLane({ task: 'analysiere nach einem pull der main' }).role)
ok('lane.analysis_before_question',
  lane({ task: 'Kannst du analysieren, was in der main kaputt ist?' }) === 'quick',
  reason({ task: 'Kannst du analysieren, was in der main kaputt ist?' }))
ok('lane.git_status_is_quick', lane({ task: 'git status' }) === 'quick', reason({ task: 'git status' }))
ok('lane.git_push_is_mission', lane({ task: 'git push origin main' }) === 'mission', reason({ task: 'git push origin main' }))
ok('lane.npm_test_is_quick', lane({ task: 'npm test' }) === 'quick', reason({ task: 'npm test' }))
ok('lane.raw_command_is_rewritten',
  classifyLane({ task: 'git status' }).task.startsWith('Lies den Git-Zustand')
    && classifyLane({ task: 'git status' }).task !== 'git status',
  classifyLane({ task: 'git status' }).task)

// Der Modelltext darf die Regel nicht aushebeln: keine Rückfrage nach Job,
// Rolle oder Kommando. Die Runtime ersetzt solche Sätze.
const guarded = guardDirectReply('Nenne mir einen Job mit dem Auftrag, die main zu analysieren.')
ok('chat.no_job_request',
  guarded.includes('entscheidet die Runtime') && !/nenne mir einen job/i.test(guarded), guarded)
ok('chat.plain_reply_kept', guardDirectReply('Paris.') === 'Paris.')
ok('chat.guard_replaces_refusal',
  guardDirectReply('Ich habe keine Werkzeuge und sehe keine Dateien.').includes('Lese-Job')
    && !guardDirectReply('Ich habe keine Werkzeuge und sehe keine Dateien.').includes('keine Werkzeuge'),
  guardDirectReply('Ich habe keine Werkzeuge und sehe keine Dateien.'))
ok('chat.guard_keeps_role_question',
  guardDirectReply('Welche Rolle spielt der Router?') === 'Welche Rolle spielt der Router?')
ok('chat.guard_keeps_role_request',
  guardDirectReply('Bitte nenne mir die Rolle des Orchestrators.') === 'Bitte nenne mir die Rolle des Orchestrators.')
ok('chat.guard_keeps_job_statement',
  guardDirectReply('Ich brauche einen Job.') === 'Ich brauche einen Job.'
    && guardDirectReply('Welchen Job empfiehlst du?') === 'Welchen Job empfiehlst du?')
ok('chat.guard_strips_only_offending_sentence',
  guardDirectReply('Alles klar. Nenne mir einen Job.') === 'Alles klar.',
  guardDirectReply('Alles klar. Nenne mir einen Job.'))
ok('chat.guard_refusal_and_job_request',
  guardDirectReply('Ich habe keine Werkzeuge. Nenne mir einen Job.').includes('Status aus <Pfad>'),
  guardDirectReply('Ich habe keine Werkzeuge. Nenne mir einen Job.'))

// Keine falschen Jobs aus Prosa und Fragen. Ein Kommando steht am Anfang;
// "Cat ist ein Tier" ist keine Dateioperation, "git status?" keine Arbeit.
ok('lane.prose_cat_is_chat', lane({ task: 'Cat ist ein Tier.' }) === 'chat', reason({ task: 'Cat ist ein Tier.' }))
ok('lane.prose_more_is_chat', lane({ task: 'More details bitte.' }) === 'chat', reason({ task: 'More details bitte.' }))
ok('lane.prose_head_is_chat', lane({ task: 'Head of the team ist Vannon.' }) === 'chat', reason({ task: 'Head of the team ist Vannon.' }))
ok('lane.git_question_is_chat', lane({ task: 'Wie funktioniert git status?' }) === 'chat', reason({ task: 'Wie funktioniert git status?' }))
ok('lane.git_compare_is_chat',
  lane({ task: 'Erkläre mir den Unterschied zwischen git pull und git fetch.' }) === 'chat',
  reason({ task: 'Erkläre mir den Unterschied zwischen git pull und git fetch.' }))
ok('lane.npm_question_is_chat', lane({ task: 'Was macht npm test?' }) === 'chat', reason({ task: 'Was macht npm test?' }))
ok('lane.mission_question_is_chat',
  lane({ task: 'Was ist der Status der Mission?' }) === 'chat',
  reason({ task: 'Was ist der Status der Mission?' }))
ok('lane.bare_git_needs_target',
  lane({ task: 'push the button' }) !== 'mission' && lane({ task: 'switch to dark mode' }) === 'chat',
  `push=${lane({ task: 'push the button' })}, switch=${lane({ task: 'switch to dark mode' })}`)
ok('lane.bare_git_command_ok', lane({ task: 'push origin main' }) === 'mission' && lane({ task: 'pull' }) === 'mission')
ok('lane.polite_edit_is_quick', lane({ task: 'Bitte die Datei anpassen' }) === 'quick', reason({ task: 'Bitte die Datei anpassen' }))
ok('prefilter.read_task_names_command',
  prefilter('ls -la').text.includes('`ls -la`') && prefilter('grep -n foo a.mjs').text.includes('`grep -n foo a.mjs`'),
  prefilter('ls -la').text)

const { gitArgs, isReadOnlyGit } = await import('../lib/intake/runtime-probe.mjs')
ok('probe.read_allowlist',
  isReadOnlyGit('git status') && isReadOnlyGit('git log -1') && !isReadOnlyGit('git push')
    && !isReadOnlyGit('git status; rm -rf /') && !isReadOnlyGit('git log --output x'),
  `status=${isReadOnlyGit('git status')}, push=${isReadOnlyGit('git push')}`)
ok('probe.rejects_writes',
  !isReadOnlyGit('git branch -D main') && !isReadOnlyGit('git tag -d v1')
    && !isReadOnlyGit('git remote add evil https://x') && !isReadOnlyGit('git log --output=pwn.log')
    && !isReadOnlyGit('git branch feature-x'),
  `branch=${isReadOnlyGit('git branch -D main')}, tag=${isReadOnlyGit('git tag -d v1')}, remote=${isReadOnlyGit('git remote add evil https://x')}`)
ok('probe.reads_still_allowed',
  isReadOnlyGit('git branch --show-current') && isReadOnlyGit('git remote -v')
    && isReadOnlyGit('git tag --list') && isReadOnlyGit('git diff --stat'),
  `branch=${isReadOnlyGit('git branch --show-current')}, remote=${isReadOnlyGit('git remote -v')}`)
ok('probe.args_without_shell', JSON.stringify(gitArgs('git log -1 --oneline')) === JSON.stringify(['log', '-1', '--oneline']))
ok('lane.branch_delete_is_mission',
  lane({ task: 'git branch -D main' }) === 'mission' && lane({ task: 'git tag -d v1' }) === 'mission'
    && lane({ task: 'git remote add evil https://x' }) === 'mission',
  `branch=${lane({ task: 'git branch -D main' })}, tag=${lane({ task: 'git tag -d v1' })}`)
ok('lane.branch_list_is_quick', lane({ task: 'git branch --show-current' }) === 'quick')

ok('lane.context_keyword_does_not_flip',
  lane({ task: 'Was ist 2+2?', context: 'Der Plan ist wichtig.' }) === 'chat',
  reason({ task: 'Was ist 2+2?', context: 'Der Plan ist wichtig.' }))

// --- 2. Verzweigung ohne Modell, Queue und Mission ---------------------------
const seen = { answer: 0, enqueue: 0, mission: 0 }

const chatRun = await runIntake({ task: 'Was ist 2+2?' }, {
  answer: async ({ task }) => { seen.answer += 1; return { reply: `antwort auf ${task}`, ms: 1, model: 'stub' } },
  enqueue: async () => { seen.enqueue += 1; return null },
  startMission: async () => { seen.mission += 1; return null },
})
ok('run.chat_answers',
  chatRun.lane === 'chat' && chatRun.reply === 'antwort auf Was ist 2+2?' && seen.answer === 1,
  `lane=${chatRun.lane}`)
ok('run.chat_has_no_job', seen.enqueue === 0 && seen.mission === 0 && !('job' in chatRun))

let quickInput = null
const quickRun = await runIntake({ task: 'fix typo in README' }, {
  enqueue: async (input) => { quickInput = input; return { id: 'job-1' } },
  createSession: () => ({ id: 'session-auto' }),
  closeSession: () => { throw new Error('close haette nicht laufen duerfen') },
  answer: async () => { throw new Error('chat haette nicht laufen duerfen') },
  startMission: async () => { throw new Error('mission haette nicht laufen duerfen') },
})
ok('run.quick_enqueues_editor',
  quickRun.lane === 'quick' && quickInput.role === 'editor' && quickInput.task === 'fix typo in README'
    && quickInput.sessionId === 'session-auto' && quickRun.job.id === 'job-1',
  `role=${quickInput.role}, session=${quickInput.sessionId}`)

let filteredInput = null
await runIntake({ task: 'cat factory/config.json' }, {
  enqueue: async (input) => { filteredInput = input; return { id: 'job-filter' } },
  createSession: () => ({ id: 'session-filter' }),
})
ok('run.quick_enqueues_filtered_task',
  filteredInput?.role === 'code-searcher' && filteredInput.task.startsWith('Lies mit `cat factory/config.json`')
    && filteredInput.task !== 'cat factory/config.json',
  `role=${filteredInput?.role}, task=${filteredInput?.task}`)

let probeEnqueued = 0
const probeRun = await runIntake({ task: 'git status' }, {
  probe: async () => ({ ok: true, reply: 'git status\n\n```\nclean\n```' }),
  enqueue: async () => { probeEnqueued += 1; return { id: 'job-probe' } },
})
ok('run.runtime_git_answers',
  probeRun.lane === 'chat' && probeRun.runtime === true && probeRun.reply.includes('clean') && probeEnqueued === 0,
  `lane=${probeRun.lane}, runtime=${probeRun.runtime}, enqueued=${probeEnqueued}`)

// --- 2b. Zugriffsfreigabe im Direktkanal ------------------------------------
// Ein Pfad im Satz ist die Freigabe: die Runtime registriert den Ordner
// lesend, bindet eine frische Session und startet einen Lese-Job — statt
// den Zugriff abzuweisen. Ohne Pfad und ohne Bindung sagt sie den einen
// Freigabe-Satz; mit Bindung bleibt der Chat die Antwort.
const { createSession: createGrantSession, getSession: getGrantSession } = await import('../lib/session-repo.mjs')
const grantDir = path.join(TMP, 'grant-projekt')
await mkdir(grantDir, { recursive: true })
const unboundSession = createGrantSession({ name: 'Grant-Start', project: 'factory' })
let grantInput = null
const grantRun = await runIntake(
  { task: `Status aus ${grantDir} + offene Items auflisten`, sessionId: unboundSession.id },
  {
    enqueue: async (input) => { grantInput = input; return { id: 'job-grant' } },
    answer: async () => { throw new Error('chat haette nicht laufen duerfen') },
  },
)
const boundAfterGrant = grantRun.sessionId ? getGrantSession(grantRun.sessionId) : null
ok('run.grant_runs_reader_job',
  grantRun.lane === 'quick' && grantRun.grant === true && grantInput?.role === 'code-searcher'
    && grantRun.workspace === 'grant-projekt' && grantInput?.workspace === 'grant-projekt'
    && grantRun.sessionId !== unboundSession.id && boundAfterGrant?.workspace === 'grant-projekt'
    && grantRun.reply.includes('grant-projekt'),
  `lane=${grantRun.lane}, ws=${grantRun.workspace}, session=${grantRun.sessionId}, reply=${grantRun.reply}`)
// Der Lese-Job bekommt den Faktendigest als Kontext (analysebasiert statt geraten).
ok('run.grant_context_has_digest',
  typeof grantInput?.context === 'string' && grantInput.context.includes('Fabrikstand:'),
  String(grantInput?.context || '').slice(0, 100))
const digestNow = statusDigest(boundAfterGrant.id)
ok('digest.session_lines',
  digestNow.includes('Fabrikstand:') && digestNow.includes('Diese Session:'),
  digestNow)

let grantCreates = 0
let grantInput2 = null
const grantRun2 = await runIntake(
  { task: `Status aus ${grantDir} + offene Items auflisten`, sessionId: boundAfterGrant.id },
  {
    createSession: (input) => { grantCreates += 1; return { id: 'session-darf-nicht-entstehen' } },
    enqueue: async (input) => { grantInput2 = input; return { id: 'job-grant-2' } },
  },
)
ok('run.grant_reuses_bound_session',
  grantRun2.grant === true && grantRun2.workspace === 'grant-projekt' && grantCreates === 0
    && grantRun2.sessionId === boundAfterGrant.id && grantInput2?.sessionId === boundAfterGrant.id,
  `creates=${grantCreates}, session=${grantRun2.sessionId}`)

let hintEnqueued = 0
const hintRun = await runIntake(
  { task: 'Was ist der Stand im Projekt? Offene Items auflisten.', sessionId: unboundSession.id },
  {
    enqueue: async () => { hintEnqueued += 1; return { id: 'job-hint' } },
    answer: async () => { throw new Error('chat haette nicht laufen duerfen') },
  },
)
ok('run.status_ask_gets_grant_sentence',
  hintRun.lane === 'chat' && hintRun.runtime === true && hintEnqueued === 0
    && hintRun.reply.includes('Status aus <Pfad> + offene Items auflisten'),
  `lane=${hintRun.lane}, reply=${hintRun.reply}`)

ok('lane.access_path_is_quick',
  lane({ task: 'Status aus C:\\\\Projekte\\\\Mein-Projekt + offene Items auflisten' }) === 'quick',
  reason({ task: 'Status aus C:\\\\Projekte\\\\Mein-Projekt + offene Items auflisten' }))

const rerouteEnqueued = []
const rerouteRun = await runIntake(
  { task: 'Was ist der Stand im Projekt?', sessionId: boundAfterGrant.id },
  {
    enqueue: async (input) => { rerouteEnqueued.push(input); return { id: 'job-reroute' } },
    answer: async () => { throw new Error('chat haette nicht laufen duerfen') },
  },
)
ok('run.bound_project_ask_reroutes_to_reader',
  rerouteRun.lane === 'quick' && rerouteRun.grant === true && rerouteEnqueued[0]?.role === 'code-searcher'
    && rerouteEnqueued[0]?.workspace === 'grant-projekt' && rerouteEnqueued[0]?.sessionId === boundAfterGrant.id,
  `lane=${rerouteRun.lane}, role=${rerouteEnqueued[0]?.role}, ws=${rerouteEnqueued[0]?.workspace}`)

let ctxInput = null
await runIntake({ task: 'analysiere die main' }, {
  enqueue: async (input) => { ctxInput = input; return { id: 'job-ctx' } },
  createSession: () => ({ id: 'session-ctx' }),
  gitContext: async () => 'git status --short\n M factory/a.mjs',
})
ok('run.quick_adds_git_context',
  ctxInput?.context.includes('Runtime-Kontext') && ctxInput.context.includes('M factory/a.mjs'),
  `context=${ctxInput?.context}`)

let metaSession = null
let metaInput = null
const metaRun = await runIntake({ task: 'fix typo', project: 'factory', workspace: 'W' }, {
  createSession: (input) => { metaSession = input; return { id: 'session-meta' } },
  enqueue: async (input) => { metaInput = input; return { id: 'job-meta', sessionId: input.sessionId } },
})
ok('run.quick_keeps_project_workspace',
  metaRun.lane === 'quick' && metaSession?.project === 'factory' && metaSession?.workspace === 'W'
    && metaInput?.workspace === 'W',
  `project=${metaSession?.project}, workspace=${metaSession?.workspace}`)

let inferredRole = null
await runIntake({ task: 'teste die API' }, {
  enqueue: async (input) => { inferredRole = input.role; return { id: 'job-role' } },
  createSession: () => ({ id: 'session-role' }),
})
ok('run.quick_infers_test_role', inferredRole === 'test-agent', String(inferredRole))

// Scheitert das Einreihen, bleibt keine leere aktive Session liegen.
let closed = ''
let failedEnqueue = ''
try {
  await runIntake({ task: 'fix typo' }, {
    enqueue: async () => { throw Object.assign(new Error('Queue voll'), { code: 'conflict' }) },
    createSession: () => ({ id: 'session-muell' }),
    closeSession: (id) => { closed = id },
  })
} catch (error) { failedEnqueue = error.code }
ok('run.quick_failure_closes_session', failedEnqueue === 'conflict' && closed === 'session-muell', `closed=${closed}`)

let roleInput = null
await runIntake({ task: 'fix typo', role: 'test-agent' }, {
  enqueue: async (input) => { roleInput = input; return { id: 'job-2' } },
})
ok('run.quick_keeps_role', roleInput.role === 'test-agent', `role=${roleInput.role}`)

let catalogBuildInput = null
let savedCatalogInput = null
const missionRun = await runIntake({ task: 'Refactor die Auth-Schicht', context: 'Zusatz' }, {
  buildCatalog: (input) => {
    catalogBuildInput = input
    return { id: 'cat-1', status: 'draft', questions: [] }
  },
  saveCatalog: (input) => {
    savedCatalogInput = input
    return { id: 'cat-1', ...input }
  },
  createSession: () => ({ id: 'session-mission' }),
  enqueue: async () => { throw new Error('quick haette nicht laufen duerfen') },
  answer: async () => { throw new Error('chat haette nicht laufen duerfen') },
})
ok('run.mission_catalog_waits_for_approval',
  missionRun.lane === 'mission' && missionRun.catalogId === 'cat-1'
    && missionRun.requiresApproval === true && missionRun.mission === undefined
    && savedCatalogInput?.goal === 'Refactor die Auth-Schicht\n\nZusatz'
    && savedCatalogInput?.sessionId === 'session-mission'
    && catalogBuildInput?.context === 'Zusatz'
    && catalogBuildInput?.mode === undefined,
  missionRun.reason)

// --- 3. End-to-End: Preview und Ausfuehrung ueber den echten Daemon ----------
let lastChatBody = null
const stub = http.createServer(async (req, res) => {
  let raw = ''
  for await (const chunk of req) raw += chunk
  try { lastChatBody = JSON.parse(raw) } catch { lastChatBody = {} }
  // Der Thinker des Fragenkatalogs braucht eine JSON-Antwort mit Vorschlaegen;
  // alles andere ist der Chat-Pfad mit seiner Direktantwort.
  const systemText = String(lastChatBody?.messages?.[0]?.content || '')
  const content = systemText.includes('Thinker der Factory')
    ? JSON.stringify({ questions: [{
        key: 'thinker:deadline',
        text: 'Bis wann muss der Umbau stehen?',
        kind: 'single',
        required: false,
        reason: 'Im Katalog fehlt jede Frist.',
        options: [{ label: 'Diese Woche' }, { label: 'Diesen Monat' }],
      }] })
    : 'Paris.'
  res.writeHead(200, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({
    id: 'intake-stub',
    choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 4, completion_tokens: 1 },
  }))
})
await new Promise((resolve) => stub.listen(0, '127.0.0.1', resolve))
const stubBase = `http://127.0.0.1:${stub.address().port}/v1`
const port = await freePort()
const base = `http://127.0.0.1:${port}`

const env = {
  ...process.env,
  FACTORY_PORT: String(port),
  FACTORY_HOST: '127.0.0.1',
  FACTORY_DATA_DIR: TMP,
  FACTORY_DB: path.join(TMP, 'server.db'),
  FACTORY_RUN_SOURCE: 'intake-test',
  FACTORY_PROVIDER: 'nvidia',
  FACTORY_MODEL: '',
  NVIDIA_MODEL: '',
  AGNES_MODEL: '',
  OPENROUTER_MODEL: '',
  // Keine Worker: Jobs bleiben queued. Der Intake-Pfad wird geprueft, nicht
  // die Ausfuehrung der Queue (die hat ihre eigenen Suiten).
  FACTORY_WORKERS: '0',
  FACTORY_RPM_LIMIT: '100',
  FACTORY_BASE_URL: stubBase,
  AGNES_BASE_URL: stubBase,
  OPENROUTER_BASE_URL: stubBase,
  NVIDIA_API_KEY: 'nvapi-intake-test-123456',
  AGNES_API_KEY: '',
  OPENROUTER_API_KEY: '',
  NVIDIA_NIM_API_KEY: '',
  NVIDIA_API_KEYS: '',
  FACTORY_API_KEY: '',
  AGENT_KEYS: '',
  AGENT_KEYS_FILE: '',
  GROQ_API_KEY: '',
}
const daemon = spawn(process.execPath, [path.join(ROOT, 'factory', 'server.mjs')], {
  cwd: ROOT,
  env,
  stdio: ['ignore', 'pipe', 'pipe'],
})
let log = ''
daemon.stdout.on('data', (chunk) => (log += chunk))
daemon.stderr.on('data', (chunk) => (log += chunk))

const call = async (route, options = {}) => {
  const response = await fetch(base + route, options)
  const text = await response.text()
  let body = {}
  // Testaufbau: Fehler absichtlich ignoriert
  try { body = JSON.parse(text) } catch {}
  return { status: response.status, body, text }
}
const post = (route, body) => call(route, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Origin: base },
  body: JSON.stringify(body),
})
const patch = (route, body) => call(route, {
  method: 'PATCH',
  headers: { 'Content-Type': 'application/json', Origin: base },
  body: JSON.stringify(body),
})
const waitUp = async () => {
  for (let i = 0; i < 120; i += 1) {
    // Testaufbau: Fehler absichtlich ignoriert
    try { if ((await fetch(base + '/api/health')).ok) return true } catch {}
    await sleep(100)
  }
  return false
}

try {
  const up = await waitUp()
  ok('route.server_up', up, up ? `port ${port}` : log.slice(-500))
  // Ohne Pool-Auswahl hat der Router keine Kandidaten: Template-Modelle sind
  // Kandidaten, keine stille Routing-Entscheidung (gleiche Regel wie live).
  await post('/api/config/models', { provider: 'nvidia', model: 'nvidia/nemotron-3.5-lightning-30b-a3b', pool: true })

  const preview = await post('/api/intake/preview', { task: 'Was ist die Hauptstadt von Frankreich?' })
  ok('route.preview_chat',
    preview.status === 200 && preview.body.lane === 'chat' && preview.body.reason === 'Frage',
    `status=${preview.status}, lane=${preview.body.lane}`)

  const previewBad = await post('/api/intake/preview', { task: '' })
  ok('route.preview_rejects_empty', previewBad.status === 400, `status=${previewBad.status}`)

  // Badge und Submit muessen bei derselben Eingabe dieselbe Lane nennen. Der
  // UI-Default schickt im Select `orchestrator`, im Submit aber role: ''.
  const question = 'Was ist die Hauptstadt von Frankreich?'
  const previewDefault = await post('/api/intake/preview', { task: question, role: '', mode: '' })
  const submitDefault = await post('/api/intake', { task: question, role: '', mode: '' })
  ok('route.preview_matches_submit',
    previewDefault.body.lane === submitDefault.body.lane && previewDefault.body.lane === 'chat',
    `preview=${previewDefault.body.lane}, submit=${submitDefault.body.lane}`)

  const quick = await post('/api/intake', { task: 'fix typo in README', mode: 'quick' })
  const quickJob = quick.body.job?.id ? await call(`/api/jobs/${quick.body.job.id}`) : { body: {} }
  ok('route.intake_quick',
    quick.status === 202 && quick.body.lane === 'quick' && quickJob.body.state === 'queued' && quickJob.body.role === 'editor'
      && !quickJob.body.missionId,
    `status=${quick.status}, role=${quickJob.body.role}, mission=${quickJob.body.missionId}`)

  const missionSessionCreate = await post('/api/sessions', { name: 'Mission Intake', project: 'test' })
  const missionSession = missionSessionCreate.body.id
  const mission = await post('/api/intake', { task: 'Refactor die Auth-Schicht', mode: 'mission', sessionId: missionSession })
  const missionCatalogId = mission.body.catalogId
  const catalogGet = missionCatalogId ? await call(`/api/catalogs/${encodeURIComponent(missionCatalogId)}`) : { body: {} }
  ok('route.intake_mission_requires_approval',
    mission.status === 202 && mission.body.lane === 'mission' && mission.body.requiresApproval === true
      && mission.body.catalog?.status === 'draft' && !mission.body.mission
      && catalogGet.status === 200 && catalogGet.body.id === missionCatalogId,
    `status=${mission.status}, catalog=${missionCatalogId}, catalogStatus=${catalogGet.body?.status}`)
  // F3: Die Katalogansicht ist fachlicher Inhalt, kein Ausfuehrungs-Scope.
  const leakedScope = ['sessionId', 'workspace', 'context'].filter((key) =>
    Object.hasOwn(mission.body.catalog || {}, key) || Object.hasOwn(catalogGet.body || {}, key))
  ok('route.catalog_hides_scope', leakedScope.length === 0, leakedScope.join(', ') || 'keine Leckfelder')
  const approveEmpty = await post(`/api/catalogs/${encodeURIComponent(missionCatalogId)}/approve`, {})
  ok('route.catalog_approve_requires_answers',
    approveEmpty.status === 400 && approveEmpty.body.code === 'catalog_unanswered',
    `status=${approveEmpty.status}, code=${approveEmpty.body.code}`)

  // Katalog-Bearbeitung ueber HTTP: add, edit, rejected, propose.
  const catalogPath = `/api/catalogs/${encodeURIComponent(missionCatalogId)}`
  const added = await post(`${catalogPath}/questions`, {
    key: 'user:zeitfenster',
    text: 'Welches Zeitfenster gilt fuer den Umbau?',
    kind: 'single',
    required: false,
    reason: 'Route-Test',
    options: ['Diese Woche', 'Diesen Monat'],
  })
  const addedQ = added.body.catalog?.questions?.find((q) => q.key === 'user:zeitfenster')
  ok('route.catalog_add_question',
    added.status === 201 && addedQ?.source === 'user' && addedQ?.options?.length === 2,
    `status=${added.status}, key=${addedQ?.key}, code=${added.body.code}`)
  const edited = addedQ
    ? await patch(`${catalogPath}/questions/${encodeURIComponent(addedQ.id)}`, { text: 'Welches Zeitfenster gilt fuer den Umbau (Route-Test)?' })
    : { status: 0, body: {} }
  const editedQ = edited.body.catalog?.questions?.find((q) => q.id === addedQ?.id)
  ok('route.catalog_edit_question',
    edited.status === 200 && editedQ?.edited === true && editedQ?.text.includes('Route-Test'),
    `status=${edited.status}, text=${editedQ?.text}, code=${edited.body.code}`)
  const editUnknown = await patch(`${catalogPath}/questions/gibt-es-nicht`, { text: 'x' })
  ok('route.catalog_edit_unknown_rejected',
    editUnknown.status === 400,
    `status=${editUnknown.status}, code=${editUnknown.body.code}`)
  const rejected = addedQ
    ? await post(`${catalogPath}/questions/${encodeURIComponent(addedQ.id)}/status`, { status: 'rejected' })
    : { status: 0, body: {} }
  const rejectedQ = rejected.body.catalog?.questions?.find((q) => q.id === addedQ?.id)
  ok('route.catalog_reject_question',
    rejected.status === 200 && rejectedQ?.status === 'rejected',
    `status=${rejected.status}, frage=${rejectedQ?.status}, code=${rejected.body.code}`)
  const proposed = await post(`${catalogPath}/propose`, {})
  const thinkerQ = proposed.body.catalog?.questions?.find((q) => q.key === 'thinker:deadline')
  ok('route.catalog_propose_questions',
    proposed.status === 200 && thinkerQ?.source === 'thinker' && proposed.body.added?.length === 1,
    `status=${proposed.status}, added=${JSON.stringify(proposed.body.added)}, code=${proposed.body.code}, error=${proposed.body.error}`)

  // Status ist eine Session-Sicht, kein globaler Eimer. Die Session kommt aus
  // der Anlage, nicht aus dem Katalog: der Katalog gibt keinen Scope zurueck.
  const scopedStatus = await call('/api/status?sessionId=' + encodeURIComponent(missionSession))
  const scopedJobs = scopedStatus.body.jobs || []
  ok('route.status_scoped_catalog',
    scopedStatus.status === 200 && scopedJobs.every((job) => job.sessionId === missionSession),
    `session=${missionSession}, jobs=${scopedJobs.length}`)
  const badStatus = await call('/api/status?sessionId=gibt-es-nicht')
  ok('route.status_rejects_unknown_session', badStatus.status === 404, `status=${badStatus.status}`)

  // Der HTTP-Vertrag akzeptiert session_id; die Ausfuehrung darf es nicht
  // wegwerfen und eine neue Session anlegen.
  const snakeSession = await post('/api/sessions', { name: 'Snake-Intake', project: 'test' })
  const snake = await post('/api/intake', { task: 'fix typo in README', mode: 'quick', session_id: snakeSession.body.id })
  const snakeJob = snake.body.job?.id ? await call(`/api/jobs/${snake.body.job.id}`) : { body: {} }
  ok('route.intake_accepts_snake_session',
    snake.status === 202 && snakeJob.body.sessionId === snakeSession.body.id,
    `session=${snakeSession.body.id}, jobSession=${snakeJob.body.sessionId}`)

  // Die Direktantwort: ein Modellcall, keine Werkzeuge, kein Job, keine Mission.
  const before = (await call('/api/status')).body?.jobs?.length ?? null
  const chat = await post('/api/intake', { task: 'Was ist die Hauptstadt von Frankreich?' })
  const after = (await call('/api/status')).body?.jobs?.length ?? null
  ok('route.intake_chat',
    chat.status === 200 && chat.body.lane === 'chat' && chat.body.reply === 'Paris.',
    `status=${chat.status}, reply=${chat.body.reply}, body=${chat.text.slice(0, 200)}, log=${log.slice(-300)}`)
  ok('route.intake_chat_no_job',
    before !== null && after === before && !('job' in chat.body) && !('mission' in chat.body),
    `jobs ${before} -> ${after}`)
  ok('route.intake_chat_no_tools',
    Array.isArray(lastChatBody?.tools) === false && !JSON.stringify(lastChatBody?.messages || []).includes('Werkzeugbudget'),
    `tools=${Array.isArray(lastChatBody?.tools)}, finalPrompt=${JSON.stringify(lastChatBody?.messages || []).includes('Werkzeugbudget')}`)

  const badSession = await post('/api/intake', { task: 'Was ist 2+2?', sessionId: 'gibt-es-nicht' })
  ok('route.intake_bad_session', badSession.status === 404, `status=${badSession.status}`)
} finally {
  daemon.kill()
  stub.close()
}

// SQLite haelt die Datei; unter Windows scheitert das Loeschen dann. Der
// Testlauf ist auch mit liegengebliebenem TMP gueltig.
try { await rm(TMP, { recursive: true, force: true }) } catch {}
if (failed) {
  console.log(`\n${failed} Intake-Pruefung(en) rot`)
  process.exit(1)
}
console.log('\nIntake-Pruefungen gruen')

async function freePort() {
  return await new Promise((resolve, reject) => {
    const probe = http.createServer()
    probe.once('error', reject)
    probe.listen(0, '127.0.0.1', () => {
      const port = probe.address().port
      probe.close(() => resolve(port))
    })
  })
}
