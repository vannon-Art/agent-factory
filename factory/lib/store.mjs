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

const CONFIG_FILE = process.env.FACTORY_CONFIG_FILE
  ? path.resolve(process.env.FACTORY_CONFIG_FILE)
  : path.join(FACTORY_DIR, 'config.json')
const loadedConfig = await readJson(CONFIG_FILE, null)
if (!loadedConfig || typeof loadedConfig !== 'object') {
  throw new Error(`factory: Konfiguration nicht lesbar: ${CONFIG_FILE}`)
}
const optimizationBundle = loadedConfig.optimization || {}
const optimizationProfile = String(
  process.env.FACTORY_OPTIMIZATION_PROFILE || optimizationBundle.activeProfile || 'baseline',
)
const selectedOptimization = optimizationBundle.profiles?.[optimizationProfile]
if (!selectedOptimization || typeof selectedOptimization !== 'object') {
  throw new Error(`factory: unbekanntes Optimierungsprofil "${optimizationProfile}" in ${CONFIG_FILE}`)
}
export const config = {
  ...loadedConfig,
  optimization: structuredClone(selectedOptimization),
  optimizationProfile,
  optimizationConfigFile: CONFIG_FILE,
}
const optimization = config.optimization
for (const section of ['prompt','context','compression','atomizer','scoring','measurement']) {
  if (!optimization[section] || typeof optimization[section] !== 'object') {
    throw new Error(`factory: Optimierungsprofil ${optimizationProfile} fehlt ${section}`)
  }
}
const tierShares = optimization.prompt.tierShares || {}
const tierShareTotal = ['P0','P1','P2'].reduce((sum,key)=>sum+Number(tierShares[key] || 0),0)
if (!Number.isFinite(tierShareTotal) || tierShareTotal <= 0 || tierShareTotal > 1.000001) {
  throw new Error(`factory: ungueltige Prompt-Tier-Anteile in Profil ${optimizationProfile}`)
}
const measurement = optimization.measurement
for (const [key,value] of Object.entries({
  maxProviderCalls: measurement.maxProviderCalls,
  maxTokens: measurement.maxTokens,
  runtimeMaxOutputTokens: measurement.runtimeMaxOutputTokens,
  requestTimeoutMs: measurement.requestTimeoutMs,
  minPromotionRuns: measurement.minPromotionRuns,
  historyLimit: measurement.historyLimit,
})) {
  if (!(Number(value) >= 1)) throw new Error(`factory: measurement.${key} muss im Profil ${optimizationProfile} mindestens 1 sein`)
}
for (const key of ['nextStepDownRatio','rollbackStepUpRatio']) {
  if (!(Number(measurement[key]) > 0 && Number(measurement[key]) < 1)) {
    throw new Error(`factory: measurement.${key} muss im Profil ${optimizationProfile} zwischen 0 und 1 liegen`)
  }
}
if (!(Number(measurement.trendEpsilon) >= 0)) {
  throw new Error(`factory: measurement.trendEpsilon muss im Profil ${optimizationProfile} >= 0 sein`)
}
for (const [level,spec] of Object.entries(optimization.compression.levels || {})) {
  if (!(Number(spec.ratio)>0 && Number(spec.ratio)<=1) || !(Number(spec.keepRecent)>=1) || !(Number(spec.minBytes)>=512)) {
    throw new Error(`factory: ungueltige Kompressionswerte fuer ${level} in Profil ${optimizationProfile}`)
  }
}
for (const [key,value] of Object.entries({
  maxBytes:optimization.context.maxBytes,
  sessionBudgetBytes:optimization.context.sessionBudgetBytes,
  sessionBudgetMaxBytes:optimization.context.sessionBudgetMaxBytes,
  sessionContextBytes:optimization.context.sessionContextBytes,
  sessionNoteMaxBytes:optimization.context.sessionNoteMaxBytes,
  sessionSummaryMaxChars:optimization.context.sessionSummaryMaxChars,
  sessionDigestMaxBytes:optimization.context.sessionDigestMaxBytes,
  archiveRetentionDays:optimization.context.archiveRetentionDays,
  maxSteps:optimization.atomizer.maxSteps,
  minBudget:optimization.atomizer.minBudget,
  maxGoalChars:optimization.atomizer.maxGoalChars,
})) {
  if (!(Number(value)>0)) throw new Error(`factory: ${key} muss im Profil ${optimizationProfile} groesser 0 sein`)
}
if (process.env.FACTORY_WORKERS) config.workers = Number(process.env.FACTORY_WORKERS)
if (process.env.FACTORY_MAX_STEPS) {
  const maxSteps = Number(process.env.FACTORY_MAX_STEPS)
  if (Number.isFinite(maxSteps) && maxSteps > 0) config.maxSteps = Math.floor(maxSteps)
}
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
// Einzelne Umgebungsvariablen sind explizite Betreiber-Overrides. Die
// reproduzierbare Tuning-Konfiguration bleibt im gewaehlten Profil gebuendelt.
if (process.env.FACTORY_PROMPT_BUDGET_TOKENS) optimization.prompt.budgetTokens = Number(process.env.FACTORY_PROMPT_BUDGET_TOKENS)
if (process.env.FACTORY_CONTEXT_MAX_BYTES) optimization.context.maxBytes = Number(process.env.FACTORY_CONTEXT_MAX_BYTES)
if (process.env.FACTORY_SESSION_BUDGET_BYTES) optimization.context.sessionBudgetBytes = Number(process.env.FACTORY_SESSION_BUDGET_BYTES)
if (process.env.FACTORY_SESSION_CONTEXT_BYTES) optimization.context.sessionContextBytes = Number(process.env.FACTORY_SESSION_CONTEXT_BYTES)
if (process.env.FACTORY_COMPRESSION_ENABLED !== undefined) {
  optimization.compression.enabled = ['1','true','yes','on'].includes(String(process.env.FACTORY_COMPRESSION_ENABLED).toLowerCase())
}
if (process.env.FACTORY_DELEGATION_WAIT_TIMEOUT_MS) config.delegationWaitTimeoutMs = Number(process.env.FACTORY_DELEGATION_WAIT_TIMEOUT_MS)
if (process.env.FACTORY_WORKER_ROLES !== undefined) {
  config.workerRoles = String(process.env.FACTORY_WORKER_ROLES).split(',').map((r) => r.trim()).filter(Boolean)
}
