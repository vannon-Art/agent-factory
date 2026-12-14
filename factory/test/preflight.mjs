// Rechte-Preflight, Prompt-Regel und Chat-Erkennung: eigene Temp-DB, kein Netz,
// kein Provider, kein Daemon.
//
// Geprueft wird, was der Auftrag verlangt: der Preflight entsteht vor dem Lauf,
// die Rechte stehen als Fakt im Prompt, eine Chat-Absicht entscheidet, und eine
// erteilte Freigabe ist widerrufbar.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const dir = mkdtempSync(path.join(tmpdir(), 'factory-preflight-'))
process.env.FACTORY_DATA_DIR = dir
process.env.FACTORY_DB = path.join(dir, 'preflight.db')
process.env.FACTORY_WORKERS = '0'

const { run, get, closeDb } = await import('../lib/db.mjs')
const { buildPreflight, preflightBlock } = await import('../lib/mission/preflight.mjs')
const {
  applyPreflight, decidePendingRights, decideRightsFromChat, listRights, revokeRight,
} = await import('../lib/mission/rights.mjs')
const { promptFor } = await import('../lib/mission/stages.mjs')
const { baseIntent, normalizeIntentText } = await import('../lib/chat/intent.mjs')
const {
  requestPermission, decidePermissionFromChat, permissionIntentFromChat,
} = await import('../lib/factory-tool.mjs')
const {
  buildQuestionCatalog, answerQuestion,
} = await import('../lib/intake/question-catalog.mjs')
const {
  approveCatalogById, decideCatalogFromChat, saveCatalogDraft,
} = await import('../lib/intake/catalog-store.mjs')
const { createSession } = await import('../lib/session-repo.mjs')

const results = []
const check = (name, faults, detail = '') => results.push({ name, ok: faults.length === 0, faults, detail })
const at = '2026-12-10T00:00:00Z'
const session = createSession({ name: 'preflight' })
const other = createSession({ name: 'preflight-2' })

function mission(id, { rights = '', scope = '' } = {}) {
  run(
    `INSERT INTO missions(id, session_id, goal, scope, state, stage, stage_index, acceptance, rights, created_at, updated_at)
     VALUES (?, ?, 'Ziel', ?, 'running', 'plan', 0, 'Abnahme', ?, ?, ?)`,
    id, session.id, scope, rights, at, at,
  )
}

// --- 1. Preflight: Werkzeuge und Pfade -----------------------------------
const writeOrder = buildPreflight({
  goal: 'Implementiere in factory/lib/rechte.mjs die Freigabe und pruefe sie',
  scope: 'factory/lib/rechte.mjs',
})
const writeTools = (writeOrder.allowed || []).map((entry) => entry.tool)
check('preflight.write_allowed', writeTools.includes('write') ? [] : ['write fehlt'], JSON.stringify(writeOrder.summary))
check(
  'preflight.write_paths',
  (writeOrder.allowed || []).some((entry) => entry.tool === 'write' && entry.paths.includes('factory/lib'))
    ? [] : ['Pfadbereich factory/lib fehlt'],
  JSON.stringify(writeOrder.allowed.find((entry) => entry.tool === 'write') || null),
)
check('preflight.read_always', writeTools.includes('read') ? [] : ['read fehlt'])
check('preflight.delegate_for_orchestrator', writeTools.includes('delegate') ? [] : ['delegate fehlt'])

const testOrder = buildPreflight({ goal: 'Pruefe die Testkette in factory/test/suite.mjs', scope: 'factory/test' })
check(
  'preflight.test_pending',
  (testOrder.pending || []).some((entry) => entry.tool === 'test') ? [] : ['test nicht offen'],
  JSON.stringify(testOrder.summary),
)
check(
  'preflight.test_denied',
  (testOrder.denied || []).some((entry) => entry.tool === 'test') ? [] : ['test nicht gesperrt'],
)
check(
  'preflight.one_question',
  (testOrder.questions || []).some((question) => /run_test/.test(question)) ? [] : ['keine Rueckfrage mit Werkzeug'],
  JSON.stringify(testOrder.questions),
)

const readOrder = buildPreflight({ goal: 'Lies die Datei docs/DOKU.md und fasse sie zusammen' })
check(
  'preflight.readonly_no_write',
  (readOrder.allowed || []).some((entry) => entry.tool === 'write') ? ['write faelschlich erlaubt'] : [],
)

// Eine Datei im Wurzelverzeichnis hat kein Verzeichnis — und war damit kein
// Schreibziel: der echte Lauf "Schreibe eine Notiz in notiz.md" bekam keine
// Schreibflaeche, der Editor wurde von der Schreibfreigabe gesperrt. Die Datei
// hinter dem Schreibverb ist das Ziel; eine Datei, die der Satz nur
// beschreibt (hallo.mjs), ist es nicht.
const fileOrder = buildPreflight({ goal: 'Schreibe eine kurze Notiz in notiz.md, die den Zweck von hallo.mjs beschreibt' })
const fileWrite = (fileOrder.allowed || []).find((entry) => entry.tool === 'write')
check(
  'preflight.write_file_target',
  (fileWrite?.paths || []).includes('notiz.md') ? [] : ['notiz.md fehlt als Schreibziel'],
  JSON.stringify(fileWrite || null),
)
check(
  'preflight.write_file_not_description',
  (fileWrite?.paths || []).includes('hallo.mjs') ? ['beschriebene Datei faelschlich als Ziel'] : [],
  JSON.stringify(fileWrite?.paths || []),
)

// Greenfield: "baue ein Spiel" nennt keine Datei, weil es sie noch nicht gibt.
// Vorher blieb write "Schreibziel unklar" und jedes Editor-Kind blockierte am
// Rechte-Preflight. Die Grenze ist der Workspace: ist er ausdruecklich
// beschreibbar registriert, gilt sein Wurzelbereich; ein read-only-Workspace
// bleibt gesperrt. Fail-closed, kein stiller Freibrief.
const greenfieldOpen = buildPreflight({ goal: 'baue ein Spiel', workspaceWritable: true })
const greenfieldWrite = (greenfieldOpen.allowed || []).find((entry) => entry.tool === 'write')
check(
  'preflight.greenfield_write_workspace',
  greenfieldWrite?.paths?.includes('**') && greenfieldWrite?.source === 'workspace'
    ? [] : ['Workspace-Wurzel nicht als Schreibflaeche'],
  JSON.stringify(greenfieldWrite || null),
)
const greenfieldLocked = buildPreflight({ goal: 'baue ein Spiel', workspaceWritable: false })
check(
  'preflight.greenfield_write_locked',
  (greenfieldLocked.allowed || []).some((entry) => entry.tool === 'write')
    ? ['write trotz read-only-Workspace erlaubt'] : [],
  JSON.stringify((greenfieldLocked.denied || []).find((entry) => entry.tool === 'write') || null),
)

const catalog = buildQuestionCatalog({ task: 'Implementiere in factory/lib/x.mjs die Freigabe', mode: 'mission' })
const permissionQuestion = catalog.questions.find((question) => question.key === 'permission')
const writeOption = permissionQuestion.options.find((option) => /schreiben/i.test(option.label))
const catalogWrite = answerQuestion(catalog, 'permission', [writeOption.id])
const catalogOrder = buildPreflight({ goal: catalog.normalized, scope: 'factory/lib/x.mjs', catalog: catalogWrite })
check(
  'preflight.catalog_source',
  (catalogOrder.allowed || []).some((entry) => entry.tool === 'write' && entry.source === 'fragenkatalog')
    ? [] : ['Quelle fragenkatalog fehlt'],
  JSON.stringify(catalogOrder.allowed.find((entry) => entry.tool === 'write') || null),
)

// --- 2. Prompt: Rechte als Fakt ------------------------------------------
const block = preflightBlock(writeOrder)
check('prompt.block_present', block.includes('RECHTE FUER DIESEN LAUF') ? [] : ['Block fehlt'])
check('prompt.block_rule', /Diskutiere deine Rechte nicht/.test(block) ? [] : ['Regel fehlt'])
check('prompt.block_denied', /NICHT erlaubt: factory_tool/.test(block) ? [] : ['Sperre fehlt'], block.split('\n').slice(0, 3).join(' | '))
check('prompt.block_empty', preflightBlock('') === '' ? [] : ['leerer Preflight erzeugt Block'])

mission('mission-prompt', { rights: JSON.stringify(writeOrder) })
const mitRechten = promptFor({ id: 'mission-prompt', goal: 'Ziel', rights: JSON.stringify(writeOrder) }, 2, [], null)
check('prompt.stage_carries_rights', mitRechten.includes('RECHTE FUER DIESEN LAUF') ? [] : ['Stufenprompt ohne Rechte'])
const ohneRechte = promptFor({ id: 'mission-ohne', goal: 'Ziel', rights: '' }, 2, [], null)
check('prompt.stage_without_rights_unchanged', ohneRechte.includes('RECHTE FUER DIESEN LAUF') ? ['Altbestand bekam Rechte'] : [])

// --- 3. Ablage: Freigabe wird Erlaubnis, Widerruf sperrt ------------------
mission('mission-live')
applyPreflight({ missionId: 'mission-live', sessionId: session.id, preflight: testOrder })
const stored = get('SELECT rights FROM missions WHERE id = ?', 'mission-live').rights
const parsed = JSON.parse(stored)
check('rights.stored_on_mission', parsed && Array.isArray(parsed.pending) ? [] : ['Preflight nicht gespeichert'])
check(
  'rights.rows_created',
  listRights({ missionId: 'mission-live' }).length >= 3 ? [] : ['zu wenige Zeilen'],
  String(listRights({ missionId: 'mission-live' }).length),
)

const granted = await decideRightsFromChat({ missionId: 'mission-live', text: 'ja, mach' })
const grantedPreflight = JSON.parse(get('SELECT rights FROM missions WHERE id = ?', 'mission-live').rights)
check('rights.chat_grant', granted.kind === 'allow' ? [] : [`kind=${granted.kind}`], granted.reply)
check(
  'rights.grant_in_prompt',
  (grantedPreflight.allowed || []).some((entry) => entry.tool === 'test') ? [] : ['test nicht erlaubt'],
  JSON.stringify(grantedPreflight.summary),
)
check('rights.grant_answer', /Freigegeben/.test(granted.reply) ? [] : ['Antwort ohne Freigabe'])

const rightId = granted.decided[0]?.id
const revoked = await revokeRight(rightId, { reason: 'Test' })
const afterRevoke = JSON.parse(get('SELECT rights FROM missions WHERE id = ?', 'mission-live').rights)
check('rights.revoke_status', revoked.status === 'revoked' ? [] : [`status=${revoked.status}`])
check(
  'rights.revoke_in_prompt',
  (afterRevoke.allowed || []).some((entry) => entry.tool === revoked.tool) ? ['widerrufenes Recht bleibt erlaubt'] : [],
  JSON.stringify(afterRevoke.summary),
)

mission('mission-deny')
applyPreflight({ missionId: 'mission-deny', sessionId: session.id, preflight: testOrder })
const denied = await decideRightsFromChat({ missionId: 'mission-deny', text: 'nein' })
const deniedPreflight = JSON.parse(get('SELECT rights FROM missions WHERE id = ?', 'mission-deny').rights)
check('rights.chat_deny', denied.kind === 'deny' ? [] : [`kind=${denied.kind}`])
check(
  'rights.deny_in_prompt',
  (deniedPreflight.denied || []).some((entry) => entry.tool === 'test') ? [] : ['Sperre fehlt im Prompt'],
  JSON.stringify(deniedPreflight.summary),
)

mission('mission-defer')
applyPreflight({ missionId: 'mission-defer', sessionId: session.id, preflight: testOrder })
const deferred = await decideRightsFromChat({ missionId: 'mission-defer', text: 'spaeter' })
check('rights.chat_defer', deferred.kind === 'defer' && listRights({ missionId: 'mission-defer', status: 'pending' }).length > 0 ? [] : ['Aufschub entschied etwas'])

// --- 4. Chat-Erkennung: je Absicht drei erkannt, zwei nicht --------------
const kinds = (samples) => samples.map((sample) => baseIntent(sample).kind)
const allowKinds = kinds(['ja', 'ok, mach', '\u{1F44D}'])
check('intent.approve_three', allowKinds.every((kind) => kind === 'approve' || kind === 'start') ? [] : [JSON.stringify(allowKinds)])
const startKinds = kinds(['los', 'mach', 'implementiere'])
check('intent.start_three', startKinds.every((kind) => kind === 'start') ? [] : [JSON.stringify(startKinds)])
const denyKinds = kinds(['nein', 'stopp', 'noe', 'nee'])
check('intent.deny_three', denyKinds.every((kind) => kind === 'deny') ? [] : [JSON.stringify(denyKinds)])
const deferKinds = kinds(['spaeter', 'nicht jetzt', 'warte mal'])
check('intent.defer_three', deferKinds.every((kind) => kind === 'defer') ? [] : [JSON.stringify(deferKinds)])
const notIntent = ['warum nicht?', 'erklaer mir bitte nochmal die rechte und pflichten in diesem projekt ausfuehrlich'].map((s) => baseIntent(s).kind)
check('intent.not_recognized', notIntent.every((kind) => kind === null) ? [] : [JSON.stringify(notIntent)])
const typo = baseIntent('jap')
check('intent.typo', typo.kind === 'approve' ? [] : [`kind=${typo.kind}`])
check('intent.normalize', normalizeIntentText('„Ja!“  \u{1F44D}') === 'ja ok' ? [] : [normalizeIntentText('„Ja!“  \u{1F44D}')])
void get
void approveCatalogById

// --- 5. Terminal-Freigabe per Chat ---------------------------------------
const first = requestPermission({ sessionId: session.id, command: 'npm run build', reason: 'Test' })
const second = requestPermission({ sessionId: session.id, command: 'npm test', reason: 'Test' })
const permIntent = permissionIntentFromChat('ja')
check('permission.intent', permIntent.kind === 'approve' ? [] : [`kind=${permIntent.kind}`])
const ambiguous = decidePermissionFromChat({ sessionId: session.id, text: 'ja' })
check('permission.ambiguous', ambiguous?.requestId === null ? [] : [JSON.stringify(ambiguous?.requestId)], ambiguous?.reply)
const decided = decidePermissionFromChat({ sessionId: session.id, text: 'ja', requestId: first.id })
check('permission.allow_once', decided?.kind === 'allow' && decided.granted?.scope === 'once' ? [] : [JSON.stringify(decided?.kind), JSON.stringify(decided?.granted?.scope)], decided?.reply)
const deniedPerm = decidePermissionFromChat({ sessionId: session.id, text: 'nein', requestId: second.id })
check('permission.deny', deniedPerm?.kind === 'deny' ? [] : [JSON.stringify(deniedPerm)])
const third = createSession({ name: 'preflight-3' })
const foreign = decidePermissionFromChat({ sessionId: third.id, text: 'ok' })
check('permission.scope_session', foreign === null ? [] : ['fremde Session entschied mit'], JSON.stringify(foreign))
void other

// --- 6. Katalog-Freigabe per Chat ----------------------------------------
const draft = buildQuestionCatalog({ task: 'Implementiere in factory/lib/y.mjs die Freigabe', mode: 'mission' })
const storedDraft = saveCatalogDraft({ catalog: draft, sessionId: session.id, goal: draft.normalized })
const unanswered = decideCatalogFromChat(storedDraft.id, 'ja')
check('catalog.unanswered_reply', /Noch nicht freigegeben/.test(unanswered?.reply || '') ? [] : [unanswered?.reply])
let answered = storedDraft.catalog
for (const question of answered.questions.filter((entry) => entry.required)) {
  answered = answerQuestion(answered, question.id, [question.options[0].id])
}
saveCatalogDraft({ catalog: answered, sessionId: session.id, goal: draft.normalized })
const approved = decideCatalogFromChat(storedDraft.id, 'passt so')
check('catalog.approved_by_chat', approved?.kind === 'approve' && approved.stored?.catalog?.status === 'approved' ? [] : [JSON.stringify(approved?.stored?.catalog?.status)], approved?.reply)
check('catalog.no_run_by_chat', /kann starten/.test(approved?.reply || '') ? [] : [approved?.reply])
const reopened = decideCatalogFromChat(storedDraft.id, 'widerruf')
check('catalog.revoke', reopened?.stored?.catalog?.status === 'draft' ? [] : [JSON.stringify(reopened?.stored?.catalog?.status)])
const deferCatalog = decideCatalogFromChat(storedDraft.id, 'spaeter')
check('catalog.defer', deferCatalog?.kind === 'defer' ? [] : [JSON.stringify(deferCatalog?.kind)])
void approveCatalogById
void get

// --- Ergebnis ------------------------------------------------------------
closeDb()
rmSync(dir, { recursive: true, force: true })

let failed = 0
for (const result of results) {
  if (result.ok) console.log(`PASS  ${result.name}${result.detail ? ` — ${result.detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${result.name}${result.detail ? ` — ${result.detail}` : ''}${result.faults.length ? ` — ${result.faults.join('; ')}` : ''}`)
  }
}
console.log(failed === 0 ? `\nPASS  preflight (${results.length} Pruefungen, 0 Fehler)` : `\nFAIL  preflight (${failed} Fehler)`)
process.exit(failed === 0 ? 0 : 1)
