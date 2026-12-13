// Reine Job-Regeln ohne DB, ohne Netz. `job-ledger.mjs` und `metrics.mjs`
// lesen dieselbe Definition; der Ledger re-exportiert sie fuer alte Aufrufer.
import { JOB_EXIT } from './job-exit.mjs'

// Ein Contract ist abgelehnt, wenn der Ausgang `invalid_contract` lautet oder
// der Job mit 95 endete. Eine Regel, ein Ort.
export function isContractRejected(job = {}) {
  return String(job.status ?? '') === 'invalid_contract' || Number(job.exit) === JOB_EXIT.contractInvalid
}
