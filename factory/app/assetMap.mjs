// Ein Manifest fuer alle Buehnen-Assets: kein JSX baut einen Dateinamen und
// kein JSX kennt ein Verzeichnis. Die Dateien liegen als Vite-Public-Assets
// unter factory/app/public/assets und werden unveraendert nach ui-dist kopiert.
export const ASSET_ROOT = '/assets'

export const ROOMS = Object.freeze(['morning', 'midday', 'dusk', 'night', 'storm', 'deepnight'])

export const ROOM_LABELS = Object.freeze({
  morning: 'Morgen',
  midday: 'Mittag',
  dusk: 'Daemmerung',
  night: 'Nacht',
  storm: 'Sturm',
  deepnight: 'Nachtschicht',
})

export const STAGE_STATES = Object.freeze(['idle', 'active', 'review', 'waiting', 'failed', 'done'])

export const CORE_STATE_AGENTS = Object.freeze(['shinon', 'vannon', 'lhytaria', 'lillith', 'jenova'])

// Kernrollen aus factory/roles tragen die fuenf erzaehlenden Perspektiven.
export const ROLE_TO_CORE = Object.freeze({
  orchestrator: 'shinon',
  main: 'vannon',
  editor: 'lhytaria',
  'evil-twin': 'lillith',
  crosscheck: 'jenova',
})

// Rollen mit eigenem Portraet im Paket (agent-<id>-cut.png). Fehlende Rollen
// (z. B. art-director, git-*) bekommen null und in der UI einen ehrlichen
// Initialen-Fallback, kein geliehenes Gesicht.
export const PORTRAIT_ROLES = Object.freeze([
  'atomizer', 'basher', 'code-researcher', 'code-searcher', 'compress',
  'department-manager', 'distill', 'export-mapper', 'file-picker', 'function-mapper',
  'gate', 'harden', 'harvest', 'kontext', 'post-commit', 'preflight', 'publish',
  'reason', 'red-team', 'runner', 'static-analyst', 'synthesize', 'team-lead',
  'test-agent', 'thinker',
])

// Eine Liste, eine Wahrheit: Rollen kommen aus dem Kernmodul der Review-Unabhaengigkeit.
export { REVIEW_ROLES } from '../core/review-independence.mjs'
import { REVIEW_ROLES } from '../core/review-independence.mjs'

export const STAGE_PROPS = Object.freeze([
  Object.freeze({ id: 'pendant', className: 'is-pendant', height: '30%' }),
  Object.freeze({ id: 'fern', className: 'is-fern', height: '26%' }),
  Object.freeze({ id: 'papers', className: 'is-papers', height: '9%' }),
  Object.freeze({ id: 'mug', className: 'is-mug', height: '7%' }),
  Object.freeze({ id: 'toolbox', className: 'is-toolbox', height: '13%' }),
])

const PROP_IDS = Object.freeze(STAGE_PROPS.map((prop) => prop.id))
const FX_BY_EVENT = Object.freeze({
  'job.failed': 'rain-heavy',
  'job.blocked': 'fog-vignette',
  'job.completed': 'fx-sparks',
  'delivery.created': 'fx-sparks',
  'skill.activated': 'scanlines',
})
export const FX_FILES = Object.freeze([
  'fx-sparks', 'rain-heavy', 'fog-vignette', 'scanlines',
  'fx-shards', 'fx-bolt', 'fx-bloom', 'fx-smoke', 'fx-rune', 'fx-crown',
  'fx-ember', 'fx-frost', 'fx-ward',
])
export const AUDIO_FILES = Object.freeze([
  'tone-info', 'tone-good', 'tone-warn', 'tone-bad', 'tone-loot', 'tone-level', 'tone-skill',
  'mob-spawn', 'mob-defeat',
])
export const FONT_FILES = Object.freeze(['cinzel.woff2', 'jetbrains-mono.woff2', 'plus-jakarta-sans.woff2'])

const cleanText = (value) => (typeof value === 'string' ? value.trim() : '')
const includes = (list, value) => list.includes(String(value || ''))

function coreIdFor(role) {
  const raw = cleanText(role)
  if (!raw) return null
  if (Object.prototype.hasOwnProperty.call(ROLE_TO_CORE, raw)) return ROLE_TO_CORE[raw]
  return includes(CORE_STATE_AGENTS, raw) ? raw : null
}

function normalizeState(state) {
  const raw = cleanText(state)
  return includes(STAGE_STATES, raw) ? raw : 'idle'
}

function normalizeSituation(id) {
  const raw = cleanText(id)
  return includes(ROOMS, raw) ? raw : 'morning'
}

// Runtime-Zustand -> visuelle Gesundheit. blocked/partial haben kein eigenes
// Bild und zeigen die ehrliche Failed-Pose; Review-Rollen laufen in review.
export function visualStateForRoleState(state, role = '') {
  const raw = cleanText(state)
  if (includes(STAGE_STATES, raw)) return raw
  if (raw === 'queued') return 'waiting'
  if (raw === 'running') return includes(REVIEW_ROLES, cleanText(role)) ? 'review' : 'active'
  if (raw === 'blocked' || raw === 'partial') return 'failed'
  if (raw === 'failed') return 'failed'
  if (raw === 'complete' || raw === 'complete_with_warnings') return 'done'
  return 'idle'
}

export function portraitForRole(role) {
  const raw = cleanText(role)
  const core = coreIdFor(raw)
  const id = core || (includes(PORTRAIT_ROLES, raw) ? raw : null)
  return id ? `${ASSET_ROOT}/agents/agent-${id}-cut.png` : null
}

export function stateCutForRole(role, state = 'idle') {
  const core = coreIdFor(role)
  if (!core) return null
  const visual = visualStateForRoleState(state, role)
  return `${ASSET_ROOT}/agents/state-${core}-${normalizeState(visual)}-cut.png`
}

export function figureImageFor(role, state = 'idle') {
  return stateCutForRole(role, state) || portraitForRole(role)
}

export function roomSrc(id) {
  return `${ASSET_ROOT}/rooms/room-${normalizeSituation(id)}-stage.png`
}

export function roomFullSrc(id) {
  return `${ASSET_ROOT}/rooms/room-${normalizeSituation(id)}.png`
}

function jobIsRecentFailure(job, at) {
  if (!job || typeof job !== 'object') return false
  const finished = Number(job.finishedAt ?? job.updatedAt)
  if (!Number.isFinite(finished)) return false
  const delta = at - finished
  if (delta < 0 || delta >= 90000) return false
  if (job.exit !== undefined && job.exit !== null) return Number(job.exit) !== 0
  return cleanText(job.state) === 'failed'
}

// Dieselbe Regel wie im Leitstand: die Uhr waehlt die Situation, ein echter
// Fehlschlag in den letzten 90 Sekunden zieht das Wetter auf Sturm.
export function situationFor(now = new Date(), jobs = []) {
  const at = now instanceof Date ? now.getTime() : Number(now) || Date.now()
  const list = Array.isArray(jobs) ? jobs : jobs && typeof jobs === 'object' ? Object.values(jobs) : []
  if (list.some((job) => jobIsRecentFailure(job, at))) return 'storm'
  const hour = new Date(at).getHours()
  if (hour < 5) return 'deepnight'
  if (hour < 10) return 'morning'
  if (hour < 16) return 'midday'
  if (hour < 20) return 'dusk'
  return 'night'
}

export function fxSrcForEvent(type) {
  const raw = cleanText(type)
  if (!raw) return null
  if (Object.prototype.hasOwnProperty.call(FX_BY_EVENT, raw)) return `${ASSET_ROOT}/fx/${FX_BY_EVENT[raw]}.png`
  return null
}

// Neue FX-Bausteine werden ueber ihren Dateinamen aufgeloest (fx-pool).
export function fxSrcByName(name) {
  const raw = cleanText(name)
  return includes(FX_FILES, raw) ? `${ASSET_ROOT}/fx/${raw}.png` : null
}

export function audioSrcByName(name) {
  const raw = cleanText(name)
  return includes(AUDIO_FILES, raw) ? `${ASSET_ROOT}/audio/${raw}.wav` : null
}

export function propSrc(id) {
  const raw = cleanText(id)
  return includes(PROP_IDS, raw) ? `${ASSET_ROOT}/props/prop-${raw}.png` : null
}

export function assetPaths() {
  const urls = new Set()
  for (const id of CORE_STATE_AGENTS) {
    for (const state of STAGE_STATES) urls.add(stateCutForRole(id, state))
  }
  for (const role of Object.keys(ROLE_TO_CORE)) urls.add(portraitForRole(role))
  for (const role of PORTRAIT_ROLES) urls.add(portraitForRole(role))
  for (const room of ROOMS) {
    urls.add(roomSrc(room))
    urls.add(roomFullSrc(room))
  }
  for (const id of PROP_IDS) urls.add(propSrc(id))
  for (const file of FX_FILES) urls.add(`${ASSET_ROOT}/fx/${file}.png`)
  for (const file of AUDIO_FILES) urls.add(`${ASSET_ROOT}/audio/${file}.wav`)
  for (const file of FONT_FILES) urls.add(`${ASSET_ROOT}/fonts/${file}`)
  return [...urls].filter(Boolean).sort()
}

export function assetRelativePaths() {
  return assetPaths().map((url) => (url.startsWith(`${ASSET_ROOT}/`) ? `assets/${url.slice(ASSET_ROOT.length + 1)}` : url))
}
