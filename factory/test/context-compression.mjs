// Kontextkompression: Schalter 0/1, drei Ebenen, Buchhaltung und die Bindung
// an die Session inklusive Loeschung. Eigene Temp-DB, kein Netz, kein LLM.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const dir = mkdtempSync(path.join(tmpdir(), 'factory-compress-'))
process.env.FACTORY_DATA_DIR = dir
process.env.FACTORY_DB = path.join(dir, 'compress.db')

const { all, get, closeDb } = await import('../lib/db.mjs')
const { createSession, deleteSession } = await import('../lib/session-repo.mjs')
const {
  compressionStatus, setCompressionEnabled, compressMessages,
  appendSessionReport, sessionReportHtml, compressionStats, compressionReport,
} = await import('../lib/context-compression.mjs')

const checks = []
const check = (name, ok, detail = '') => checks.push({ name, ok, detail })

const session = createSession({ name: 'Kompressions-Test', workspace: '' })
check('compression.session_default_on', compressionStatus(session.id).status === 1, JSON.stringify(compressionStatus(session.id)))

const makeMessages = () => [
  { role: 'system', content: 'Du bist ein Agent. Belege bleiben Pflicht.' },
  { role: 'assistant', content: 'Ich lese die Dateien.', tool_calls: [{ function: { name: 'read_file', arguments: '{"path":"factory/lib/llm.mjs"}' } }] },
  { role: 'tool', content: 'factory/lib/llm.mjs:312 -> fetch(request.url)\nERROR context overflow at factory/lib/llm.mjs:312\n' + 'x'.repeat(2400) },
  { role: 'assistant', content: 'Der Fehler ist bekannt.' },
  { role: 'tool', content: 'factory/lib/context-compression.mjs:1 -> neue Datei\n' + 'y'.repeat(2400) },
  { role: 'assistant', content: 'Noch ein Zwischenstand.' },
  { role: 'tool', content: 'factory/lib/agent-repo.mjs:45 -> Legacy-Guard\n' + 'z'.repeat(1200) },
  { role: 'user', content: 'Bitte weiter.' },
]

setCompressionEnabled(session.id, 0)
const disabled = await compressMessages(makeMessages(), {
  sessionId: session.id, jobId: 'job-compress-1', level: 'agent', inputBytes: 2000, force: true,
})
check('compression.off_skips', disabled.compressed === false && disabled.status === 0, JSON.stringify(disabled))
check('compression.off_no_row', all('SELECT * FROM context_compressions').length === 0, 'row written while off')

setCompressionEnabled(session.id, 1)
const messages = makeMessages()
const enabled = await compressMessages(messages, {
  sessionId: session.id, jobId: 'job-compress-1', level: 'agent', inputBytes: 2000, force: true,
})
check('compression.applied', enabled.compressed === true && enabled.afterBytes < enabled.beforeBytes, JSON.stringify(enabled))
check('compression.row', all('SELECT * FROM context_compressions WHERE session_id = ?', session.id).length === 1, 'missing bookkeeping')
const row = get('SELECT * FROM context_compressions WHERE session_id = ?', session.id)
check('compression.method', Boolean(row?.method) && row.level === 'agent', JSON.stringify(row))
check('compression.evidence_kept', /factory\/lib\/llm\.mjs/.test(row?.result || '') && /context overflow/.test(row?.result || ''), String(row?.result || '').slice(0, 1200))
check('compression.digest', messages.some((m) => /KONTEXT VERDICHTET/.test(String(m.content || ''))), 'digest missing')
check('compression.status_1', compressionStatus(session.id).status === 1, 'status not enabled')
const interim = compressionReport(row.id)
check('compression.report_shape', Boolean(interim?.compression?.id === row.id && interim.compression.evidence.length && interim.compression.digest && interim.summary), JSON.stringify(interim?.compression || null).slice(0, 500))
// Neuer Anspruch: reine Verdichtung ohne Substanz loest keinen Bericht aus.
// Die Testnachrichten enthalten einen Fehler (context overflow), also
// failed_check; hasSubstance muss im Code gesetzt sein.
check('compression.substance_failed_check', interim.compression.hasSubstance === true && interim.compression.substanceReasons.includes('failed_check'), JSON.stringify(interim.compression.substanceReasons))
// Nichts geht verloren: jeder abgedeckte Volltext steht in der Buchhaltung,
// und die Abdeckung ist als Zahl am Digest vermerkt (kein stale Stand).
check('compression.dropped_texts_kept', (() => {
  try {
    const detail = JSON.parse(row.detail || '{}')
    const joined = (detail.droppedTexts || []).join('')
    return Array.isArray(detail.droppedTexts) && detail.droppedTexts.length > 0
      && joined.includes('context overflow') && joined.length > 2000
      && Number(detail.coveredMessages || 0) > 0
  } catch { return false }
})(), 'dropped texts or coverage missing in bookkeeping')

// Zweite Runde auf demselben Array (Digest + Rest): der alte Digest wird
// nicht erneut verdichtet; seine Belege wandern in den neuen Digest, und
// die Abdeckung waechst, statt stale zu werden.
messages.push(
  { role: 'tool', content: 'factory/lib/neu.mjs:7 -> neuer Befund\n' + 'w'.repeat(2000) },
  { role: 'assistant', content: 'Neuer Zwischenstand.' },
  { role: 'tool', content: 'factory/lib/neu2.mjs:9 -> zweiter Befund\n' + 'v'.repeat(2000) },
  { role: 'assistant', content: 'Weiterer Zwischenstand.' },
  { role: 'tool', content: 'factory/lib/neu3.mjs:11 -> dritter Befund\n' + 'u'.repeat(2000) },
  { role: 'user', content: 'Weiter.' },
)
const second = await compressMessages(messages, {
  sessionId: session.id, jobId: 'job-compress-1', level: 'agent', inputBytes: 2000, force: true,
})
const row2 = get(`SELECT * FROM context_compressions WHERE session_id = ? ORDER BY rowid DESC LIMIT 1`, session.id)
const detail2 = (() => { try { return JSON.parse(row2?.detail || '{}') } catch { return {} } })()
const detail1 = (() => { try { return JSON.parse(row.detail || '{}') } catch { return {} } })()
check('compression.second_round_carries_evidence',
  second.compressed === true && /context overflow/.test(String(detail2.digest || '')) && /neuer Befund/.test(String(detail2.digest || '')),
  JSON.stringify({ compressed: second.compressed, digest: String(detail2.digest || '').slice(0, 400) }))
check('compression.coverage_grows',
  Number(detail2.coveredMessages || 0) > Number(detail1.coveredMessages || 0),
  `covered ${detail1.coveredMessages} -> ${detail2.coveredMessages}`)
const calmMessages = [
  { role: 'system', content: 'Du bist ein Agent.' },
  { role: 'assistant', content: 'Ich lese eine Datei und fasse sie zusammen.' },
  { role: 'tool', content: 'Der Inhalt wurde gelesen und ist unauffällig. ' + 'q'.repeat(1800) },
  { role: 'assistant', content: 'Weiter geht es mit dem nächsten Schritt.' },
  { role: 'tool', content: 'Noch ein ruhiger Zwischenschritt ohne Befund. ' + 'r'.repeat(1800) },
  { role: 'assistant', content: 'Alles läuft weiter.' },
  { role: 'user', content: 'Bitte weiter.' },
]
const calm = await compressMessages(calmMessages, {
  sessionId: session.id, jobId: 'job-compress-1', level: 'agent', inputBytes: 2000, force: true,
})
check('compression.no_substance_no_report', calm.compressed === true && calm.hasSubstance !== true, JSON.stringify({ compressed: calm.compressed, hasSubstance: calm.hasSubstance, reasons: calm.substanceReasons }))
check('compression.report_unknown', compressionReport('gibt-es-nicht') === null, 'unknown compression must be null')

const report = appendSessionReport({
  sessionId: session.id,
  job: { id: 'job-compress-1', role: 'editor', state: 'complete', task: 'Test' },
  contract: { summary: 'Datei gelesen.', evidence: ['factory/lib/llm.mjs:312'], board: { openTasks: [], knownIssues: [] } },
  status: 'complete', exit: 0, provider: 'test', model: 'test/model', usage: { prompt_tokens: 10, completion_tokens: 5 },
})
check('report.inserted', Number(report?.seq) === 1, JSON.stringify(report))
const html = sessionReportHtml(session.id)
check('report.html', /Projekt-Report/.test(html) && /RUNDE 1/.test(html) && /Kompression/.test(html), 'report sections missing')
// Zwei Verdichtungen in der Buchhaltung (erste mit Substanz, zweite ruhig ohne).
check('report.stats', compressionStats(session.id).total === 3, JSON.stringify(compressionStats(session.id)))

deleteSession(session.id, { force: true })
check('compression.session_delete', all('SELECT * FROM context_compressions WHERE session_id = ?', session.id).length === 0, 'compression orphan after delete')
check('report.session_delete', all('SELECT * FROM session_reports WHERE session_id = ?', session.id).length === 0, 'report orphan after delete')

closeDb()
rmSync(dir, { recursive: true, force: true })

const failed = checks.filter((entry) => !entry.ok)
for (const entry of checks) console.log(`${entry.ok ? 'PASS  ' : 'FAIL  '}${entry.name}${entry.ok ? '' : ` — ${entry.detail}`}`)
console.log(`\n${checks.length - failed.length}/${checks.length} checks passed`)
if (failed.length) process.exitCode = 1

// Profilbindung ist Teil derselben Pflichtsuite wie die Kompressionsmechanik.
await import('./optimization-config.mjs')
