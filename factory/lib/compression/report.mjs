// Zwischenbericht und Session-Report: Lesesicht auf die Zeilen, kein zweiter
// Speicher. Ein eigenes HTML-Duplikat je Verdichtung waere eine zweite Wahrheit.
import { all, get, run } from '../db.mjs'
import { newId, nowIso } from '../store.mjs'
import { COMPRESSION_LEVELS } from './levels.mjs'
import { cleanLine } from './messages.mjs'
import { compressionStats, sessionRow } from './store.mjs'

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function clipped(value, max = 700) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim()
  return text.length > max ? `${text.slice(0, max)}...` : text
}

// Ein Zwischenbericht ist kein zweiter Job-Bericht. Er beschreibt genau den
// Punkt, an dem alter Kontext zusammengefuehrt wurde: Ebene, Methode, Belege,
// Grenzen und der Digest, mit dem der naechste Schritt weiterarbeitet.
// Die Zeile bleibt in `context_compressions`.
export function compressionReport(id) {
  const compressionId = String(id || '').trim()
  if (!compressionId) return null
  const row = get('SELECT * FROM context_compressions WHERE id = ?', compressionId)
  if (!row) return null
  const job = row.job_id ? get('SELECT * FROM jobs WHERE id = ?', row.job_id) : null
  const agent = row.agent_id ? get('SELECT * FROM agents WHERE id = ?', row.agent_id) : null
  let detail = {}
  try { detail = JSON.parse(row.detail || '{}') || {} } catch { detail = {} }
  const spec = COMPRESSION_LEVELS[row.level] || null
  const levelLabel = spec?.label || String(row.level || 'Zwischenstand')
  const digest = String(detail.digest || '')
  const digestLines = digest.split(/\r?\n/).map(cleanLine).filter(Boolean)
  const digestSummary = digestLines.find((line) =>
    !line.startsWith('[') && !line.startsWith('-') && !line.startsWith('Die vollständigen')) || ''
  const droppedMessages = Number(detail.droppedMessages || 0)
  const evidence = Array.isArray(detail.evidence)
    ? detail.evidence.map((line) => clipped(line, 260)).filter(Boolean).slice(0, 8)
    : digestLines.filter((line) => line.startsWith('- ')).map((line) => clipped(line.slice(2), 260)).slice(0, 8)
  const hasSubstance = detail.hasSubstance === true
  const substanceReasons = Array.isArray(detail.substanceReasons) ? detail.substanceReasons : []
  const substanceLines = Array.isArray(detail.substanceLines) ? detail.substanceLines : []
  const summary = clipped(
    digestSummary || 'Der Lauf geht weiter. Was zusammengeführt wurde, steht unten, ohne neue Behauptung.',
    520,
  )
  const role = job?.role || agent?.role || 'agent'
  return {
    id: job?.id || `compression-${row.id}`,
    compressionId: row.id,
    role,
    sessionId: row.session_id,
    agentId: row.agent_id || agent?.id || null,
    state: job?.state || 'running',
    status: 'running',
    task: job?.task || `Zwischenbericht bei ${levelLabel}`,
    summary,
    model: job?.model || '',
    provider: job?.provider || '',
    createdAt: row.created_at,
    finishedAt: row.created_at,
    compression: {
      id: row.id,
      level: row.level,
      levelLabel,
      method: row.method,
      reason: row.reason || '',
      beforeBytes: Number(row.before_bytes) || 0,
      afterBytes: Number(row.after_bytes) || 0,
      savedBytes: Number(row.saved_bytes) || 0,
      budgetBytes: Number(detail.budgetBytes) || 0,
      keptRecent: Number(detail.keptRecent) || 0,
      droppedMessages,
      digest,
      evidence,
      summary,
      createdAt: row.created_at,
      hasSubstance,
      substanceReasons,
      substanceLines,
    },
  }
}

// ---------------------------------------------------------------------------
// Session-Bericht
// ---------------------------------------------------------------------------

function promptTemplateFor(status) {
  if (status === 'blocked') {
    return 'Prüfe zuerst Freigabe, Workspace-Schreibrecht und den fehlenden Beleg. Benenne die Grenze, bevor du einen neuen Plan baust. Wiederhole keine alten Tool-Aufrufe ohne neue Evidenz.'
  }
  if (status === 'cancelled') {
    return 'Der Lauf wurde abgebrochen. Sichere die letzten belegten Zwischenstände, markiere offene Arbeit und starte keinen neuen Job aus dem alten Kontext.'
  }
  if (status === 'failed' || status === 'invalid_contract') {
    return 'Lies den Fehlercode, nicht nur die Zusammenfassung. Repariere genau die fehlende Bedingung; kein neuer Gesamtplan, keine erfundene Evidenz.'
  }
  return 'Übernimm die belegten Pfade und Entscheidungen. Entferne Wiederholungen, behalte offene Risiken sichtbar und formuliere den nächsten kleinsten prüfbaren Schritt.'
}

function sceneHtml(status, line) {
  return `<div class="scene" aria-hidden="true">
    <div class="moon"></div>
    <span class="silhouette s1"></span><span class="silhouette s2"></span><span class="silhouette s3"></span>
    <div class="bubble"><b>${escapeHtml(status)}</b><br>${escapeHtml(clipped(line, 260))}</div>
  </div>`
}

function reportSection({ session, job, contract, status, exit, provider, model, usage, error, compressions = [] }) {
  const summary = clipped(contract?.summary || error || status || 'Lauf ohne Zusammenfassung', 900)
  const evidence = Array.isArray(contract?.evidence)
    ? contract.evidence.slice(0, 8).map((entry) => typeof entry === 'string' ? entry : `${entry?.path || ''}${entry?.line ? `:${entry.line}` : ''}`).filter(Boolean)
    : []
  const open = Array.isArray(contract?.board?.openTasks) ? contract.board.openTasks : []
  const issues = Array.isArray(contract?.board?.knownIssues) ? contract.board.knownIssues : []
  const promptTokens = Number(usage?.prompt_tokens || 0)
  const completionTokens = Number(usage?.completion_tokens || 0)
  const totalTokens = promptTokens + completionTokens
  const compressionRows = compressions.length
    ? `<ul>${compressions.map((row) => `<li>${escapeHtml(row.level)} · ${escapeHtml(row.method)} · ${row.before_bytes} → ${row.after_bytes} B · ${escapeHtml(row.reason || 'ohne Grund')}</li>`).join('')}</ul>`
    : '<p>Keine Verdichtung in diesem Lauf.</p>'
  return `<section class="round">
    <header>
      <span class="eyebrow">RUNDE ${Number(job.seq) || ''} · ${escapeHtml(job.role || 'Agent')}</span>
      <h2>${escapeHtml(job.id)}</h2>
      <p class="meta">${escapeHtml(job.state || status)} · exit ${escapeHtml(exit)} · ${escapeHtml(provider || '—')} / ${escapeHtml(model || '—')} · ${totalTokens} Tokens · ${escapeHtml(job.finished_at || job.finishedAt || '')}</p>
    </header>
    ${sceneHtml(status, summary)}
    <div class="grid">
      <div><h3>Ergebnis</h3><p>${escapeHtml(summary)}</p></div>
      <div><h3>Belege</h3>${evidence.length ? `<ul>${evidence.map((item) => `<li><code>${escapeHtml(item)}</code></li>`).join('')}</ul>` : '<p>Keine Belege im Contract.</p>'}</div>
      <div><h3>Offen</h3>${open.length || issues.length ? `<ul>${[...open, ...issues].map((item) => `<li>${escapeHtml(clipped(item, 240))}</li>`).join('')}</ul>` : '<p>Keine offenen Punkte gemeldet.</p>'}</div>
      <div><h3>Prompt-Vorlage</h3><p>${escapeHtml(promptTemplateFor(status))}</p></div>
      <div><h3>Kompression</h3>${compressionRows}</div>
      <div><h3>Kosten</h3><p>Prompt ${promptTokens} · Completion ${completionTokens} · Gesamt ${totalTokens} Tokens.</p></div>
    </div>
  </section>`
}

function reportStyles() {
  return `<style>
    :root{color-scheme:dark;--ink:#efe7d6;--muted:#ae9f8b;--line:#4d3c2b;--paper:#17120e;--warm:#d5a15b;--mint:#79d6b3;--bad:#e07b6d}
    *{box-sizing:border-box}body{margin:0;background:radial-gradient(circle at 20% 0%,#2e2117,#0e0b09 55%);color:var(--ink);font:15px/1.55 Georgia,'Times New Roman',serif}
    main{max-width:980px;margin:0 auto;padding:40px 22px 70px}h1{font-size:34px;line-height:1.05;margin:0 0 8px;letter-spacing:.02em}
    .kicker{font:11px/1.4 ui-monospace,monospace;letter-spacing:.18em;text-transform:uppercase;color:var(--warm)}
    .lead{color:var(--muted);max-width:70ch}.round{margin:34px 0;padding:26px;border:1px solid var(--line);background:linear-gradient(135deg,rgba(39,29,21,.92),rgba(18,14,11,.96));box-shadow:0 22px 60px rgba(0,0,0,.25)}
    h2{font-size:20px;margin:4px 0;color:#fff}h3{font:12px/1.3 ui-monospace,monospace;letter-spacing:.12em;text-transform:uppercase;color:var(--warm);margin:0 0 6px}
    .meta{font:11px/1.4 ui-monospace,monospace;color:var(--muted);margin:0}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:18px;margin-top:18px}
    .grid>div{border-top:1px solid var(--line);padding-top:10px}.grid p{margin:0;color:#ddd0bd}.grid li{margin:4px 0;color:#cfc0aa}code{font:12px ui-monospace,monospace;color:var(--mint);word-break:break-all}
    .scene{position:relative;height:170px;margin:22px 0 8px;overflow:hidden;border:1px solid var(--line);background:linear-gradient(180deg,#2c2118 0%,#16110d 70%);border-radius:2px}
    .moon{position:absolute;right:12%;top:18px;width:58px;height:58px;border-radius:50%;background:#e9c98e;opacity:.22;box-shadow:0 0 48px #e9c98e}
    .silhouette{position:absolute;bottom:-8px;background:#0a0807;border-radius:48% 48% 0 0;filter:drop-shadow(0 0 12px rgba(213,161,91,.18))}
    .s1{left:9%;width:100px;height:128px;background:#120d0a}.s2{left:31%;width:82px;height:150px;background:#0d0a08}.s3{left:49%;width:116px;height:112px;background:#15100c}
    .bubble{position:absolute;right:6%;bottom:20px;max-width:42%;padding:12px 14px;background:#efe7d6;color:#211811;border-radius:12px 12px 2px 12px;font:13px/1.45 Georgia,serif;box-shadow:0 8px 22px rgba(0,0,0,.3)}
    .bubble b{font:10px ui-monospace,monospace;text-transform:uppercase;letter-spacing:.12em;color:#7d4f25}.summary{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:24px 0}
    .summary div{border:1px solid var(--line);padding:10px}.summary b{display:block;font-size:22px;color:var(--mint)}.summary span{font:10px ui-monospace,monospace;letter-spacing:.1em;text-transform:uppercase;color:var(--muted)}
    @media(max-width:620px){main{padding:24px 12px}.round{padding:18px}.summary{grid-template-columns:1fr}.bubble{max-width:62%;font-size:12px}}
  </style>`
}

export function sessionReportHtml(sessionId) {
  const session = sessionRow(sessionId)
  if (!session) return null
  const rows = all('SELECT * FROM session_reports WHERE session_id = ? ORDER BY seq ASC, created_at ASC', session.id)
  const stats = compressionStats(session.id)
  const sections = rows.length
    ? rows.map((row) => row.html).join('\n')
    : '<section class="round"><p>Noch kein abgeschlossener Lauf. Der Bericht wächst mit jeder terminalen Runde.</p></section>'
  return `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Projekt-Report · ${escapeHtml(session.name)}</title>${reportStyles()}</head>
<body><main>
  <div class="kicker">Projekt-Report · Session ${escapeHtml(session.id)}</div>
  <h1>${escapeHtml(session.name)}</h1>
  <p class="lead">${escapeHtml(session.project || 'Kein Projektname')} · ${escapeHtml(session.workspace || '/project')} · ${rows.length} Runde(n) · ${stats.total} Verdichtung(en) · ${stats.savedBytes} B gespart.</p>
  <div class="summary">
    <div><b>${rows.length}</b><span>Runden</span></div>
    <div><b>${stats.total}</b><span>Kompressionen</span></div>
    <div><b>${stats.savedBytes}</b><span>Bytes gespart</span></div>
  </div>
  ${sections}
</main></body></html>`
}

export function appendSessionReport({
  sessionId = null, job = {}, contract = null, status = '', exit = null,
  provider = null, model = null, usage = null, error = '',
} = {}) {
  const session = sessionRow(sessionId)
  if (!session) return null
  const seq = Number(get('SELECT COALESCE(MAX(seq), 0) AS n FROM session_reports WHERE session_id = ?', session.id)?.n || 0) + 1
  const rowJob = { ...job, seq, finishedAt: job.finishedAt || job.finished_at || nowIso() }
  const compressions = all(
    'SELECT level, method, reason, before_bytes, after_bytes FROM context_compressions WHERE session_id = ? AND (job_id IS NULL OR job_id = ?) ORDER BY created_at DESC, rowid DESC LIMIT 20',
    session.id, job.id || '',
  )
  const html = reportSection({
    session, job: rowJob, contract, status, exit,
    provider: provider || job.provider || null,
    model: model || job.model || null,
    usage, error, compressions,
  })
  const id = newId('report')
  const summary = clipped(contract?.summary || error || status, 500)
  run(
    `INSERT INTO session_reports(id, session_id, job_id, seq, title, html, summary, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    id, session.id, job.id || null, seq,
    `${job.role || 'Agent'} · ${status || 'Lauf'}`,
    html, summary, nowIso(),
  )
  run('UPDATE sessions SET updated_at = ? WHERE id = ?', nowIso(), session.id)
  return { id, seq, summary, html }
}

export function sessionReportRows(sessionId) {
  if (!sessionId) return []
  return all('SELECT id, session_id, job_id, seq, title, summary, created_at FROM session_reports WHERE session_id = ? ORDER BY seq ASC', sessionId)
}
