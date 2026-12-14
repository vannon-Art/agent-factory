// Freigabe-API: Scopes werden gegen die Rollen-Wahrheit geprueft, nicht gegen
// eine zweite Liste. `edit` ist an die Schreibrolle gebunden, `test-exec` an
// den test-agent.
import { get, run } from '../../db.mjs'
import { trace } from '../../trace.mjs'
import { jobFromRow } from '../../records.mjs'
import { RELEASE_SCOPES, WRITE_ROLES } from '../../domain/hierarchy.mjs'

// Der Main-Agent ist die Freigabeinstanz zwischen Nutzer und Schwarm. Eine
// Freigabe muss auch einen bereits laufenden Job erreichen; stepHook liest sie
// beim naechsten Modellschritt aus der DB.
export async function releaseJob(id, input = {}) {
  const row = get('SELECT * FROM jobs WHERE id = ?', id)
  if (!row) throw Object.assign(new Error('Job unbekannt'), { code: 'not_found' })
  const current = jobFromRow(row)
  const incoming = (Array.isArray(input.approvals) ? input.approvals : input.scope ? [input.scope] : ['test'])
    .map((item) => String(item || '').trim())
    .filter(Boolean)
  const invalid = incoming.filter((scope) => !RELEASE_SCOPES.has(scope))
  if (invalid.length) {
    throw Object.assign(new Error(`Freigabe-Scope nicht erlaubt: ${invalid.join(', ')}`), { code: 'bad_request' })
  }
  if (incoming.includes('test-exec') && String(current.role).toLowerCase() !== 'test-agent') {
    throw Object.assign(new Error('test-exec ist nur fuer test-agent erlaubt'), { code: 'bad_request' })
  }
  // 'edit' ist an die Schreibrolle gebunden, wie test-exec an den test-agent.
  if (incoming.includes('edit') && !WRITE_ROLES.has(String(current.role).toLowerCase())) {
    throw Object.assign(new Error('edit ist nur fuer die Schreibrolle erlaubt'), { code: 'bad_request' })
  }
  const merged = [...new Set([...(current.approvals || []), ...incoming])]
  run('UPDATE jobs SET approvals = ? WHERE id = ?', JSON.stringify(merged), id)
  await trace('job.release', { jobId: id, role: current.role, approvals: merged, note: String(input.note || '').slice(0, 300) })
  return jobFromRow(get('SELECT * FROM jobs WHERE id = ?', id))
}
