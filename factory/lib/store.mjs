// Projektwurzel, Konfiguration, IDs. Kein Zustand mehr: der liegt in der Datenbank.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'

const CODE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

// Im Container zeigt ROOT auf den read-only eingehaengten Projektbaum, nicht auf den Code.
export const ROOT = process.env.FACTORY_PROJECT_DIR
  ? path.resolve(CODE_ROOT, process.env.FACTORY_PROJECT_DIR)
  : CODE_ROOT

export const FACTORY_DIR = path.join(ROOT, 'factory')

// Werkbank liegt unter factory/ (Rollen, Vertraege, .env). Kein Fallback auf
// alte Baeume: wer die alte Runtime will, soll sie selbst mitbringen.
export const WAREHOUSE = FACTORY_DIR

// Autonomie in drei Stufen. Die Stufe steuert nur, was die Runtime ohne Klick
// nachschiebt. Sie baut keinen zweiten Job: alle Stufen benutzen denselben
// `skill_outjob` und denselben Sanitizer. Das Release bleibt davon unberuehrt.
//   1 = manuell (Default): Outjob nur auf Klick, keine Fusion
//   2 = lernen: Outjob startet nach sauberer Arbeit, nur create/upgrade
//   3 = fusion: wie 2, zusaetzlich Fusion (create/upgrade/fuse)
export const AUTONOMY_LEVELS = Object.freeze({
  1: Object.freeze({ level: 1, key: 'manuell', label: 'Manuell', automatic: false, fusion: false }),
  2: Object.freeze({ level: 2, key: 'lernen', label: 'Lernen', automatic: true, fusion: false }),
  3: Object.freeze({ level: 3, key: 'fusion', label: 'Fusion', automatic: true, fusion: true }),
})

// Unbekannte Werte fallen auf Stufe 1 zurueck, nie auf die hoechste.
export function normalizeAutonomy(value) {
  const level = Number(value)
  return Number.isInteger(level) && AUTONOMY_LEVELS[level] ? level : 1
}

export const nowIso = () => new Date().toISOString()

export const newId = (prefix) =>
  `${prefix}-${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`

export async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, 'utf8'))
  } catch {
    return fallback
  }
}

export const config = await readJson(path.join(FACTORY_DIR, 'config.json'), {})
if (process.env.FACTORY_WORKERS) config.workers = Number(process.env.FACTORY_WORKERS)
// Notaus fuer Messlaeufe: die CPU-Last des Hosts darf die konfigurierte
// Worker-Zahl nicht senken, wenn der Lauf die Zahl selbst bestimmt. Default
// bleibt die gemessene Kapazitaet; nur ein explizites 0 schaltet sie ab.
if (process.env.FACTORY_WORKER_LOAD_CAP === '0') config.workerLoadCap = false
if (process.env.FACTORY_RPM_LIMIT) config.rpmLimit = Number(process.env.FACTORY_RPM_LIMIT)
config.autonomy = normalizeAutonomy(
  process.env.FACTORY_AUTONOMY !== undefined ? process.env.FACTORY_AUTONOMY : config.autonomy,
)
export const autonomyPolicy = AUTONOMY_LEVELS[config.autonomy]
// Der automatische Outjob folgt der Stufe. Ein explizites FACTORY_SKILL_OUTJOB
// bleibt ein harter Override, auch gegen die Stufe.
const outjobEnv = process.env.FACTORY_SKILL_OUTJOB
config.skillOutjob = outjobEnv === undefined
  ? autonomyPolicy.automatic
  : outjobEnv === '1' || outjobEnv === 'true'
if (process.env.FACTORY_HEARTBEAT_MS) config.heartbeatMs = Number(process.env.FACTORY_HEARTBEAT_MS)
if (process.env.FACTORY_MAX_DELEGATION_ROUNDS) config.maxDelegationRounds = Number(process.env.FACTORY_MAX_DELEGATION_ROUNDS)
if (process.env.FACTORY_STAGE_RETRIES) config.stageRetries = Number(process.env.FACTORY_STAGE_RETRIES)
// Prompt-Budget in Tokens (Bytes/4). Ungesetzt heisst unbegrenzt: der
// Rollenaufbau selektiert dann ueber promptPlan, verwirft aber nichts.
if (process.env.FACTORY_PROMPT_BUDGET_TOKENS) config.promptBudgetTokens = Number(process.env.FACTORY_PROMPT_BUDGET_TOKENS)
if (process.env.FACTORY_DELEGATION_WAIT_TIMEOUT_MS) config.delegationWaitTimeoutMs = Number(process.env.FACTORY_DELEGATION_WAIT_TIMEOUT_MS)
if (process.env.FACTORY_WORKER_ROLES !== undefined) {
  config.workerRoles = String(process.env.FACTORY_WORKER_ROLES).split(',').map((r) => r.trim()).filter(Boolean)
}
