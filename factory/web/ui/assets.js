// Ein Manifest fuer alle PNGs der Buehne. Kein Panel baut mehr einen
// Dateinamen, kein JSX kennt ein Verzeichnis: wer ein Bild braucht, fragt hier.
// Die Dateien liegen flach in factory/ui/, weil die Asset-Route des Daemons
// keine Unterordner ausliefert (`server/static.mjs`).
export const UI_ROOT = '/ui'

// Die Buehne rechnet in einem festen viewBox; die PNGs werden darauf
// zugeschnitten, damit kein `object-fit: cover` Gesichter oder Moebel anschneidet.
export const STAGE_W = 1060
export const STAGE_H = 560

export const SITUATIONS = Object.freeze(['morning', 'midday', 'dusk', 'night', 'storm', 'deepnight'])

export const SITUATION_META = Object.freeze({
  morning: Object.freeze({ label: 'Morgen', filter: 'none' }),
  midday: Object.freeze({ label: 'Mittag', filter: 'none' }),
  dusk: Object.freeze({ label: 'Daemmerung', filter: 'saturate(0.94) brightness(0.96)' }),
  night: Object.freeze({ label: 'Nacht', filter: 'brightness(0.72) saturate(0.86)' }),
  storm: Object.freeze({ label: 'Sturm', filter: 'grayscale(0.45) brightness(0.82)' }),
  deepnight: Object.freeze({ label: 'Nachtschicht', filter: 'brightness(0.55) saturate(0.7)' }),
})

const SITUATION_SET = new Set(SITUATIONS)

export function normalizeSituation(id) {
  const key = String(id || '')
  return SITUATION_SET.has(key) ? key : 'morning'
}

// Buehnenfassung: 1060 x 560, aus dem 16:9-Raum geschnitten (build:assets).
export function roomSrc(id) {
  return `${UI_ROOT}/room-${normalizeSituation(id)}-stage.png`
}

// Volle 16:9-Fassung als Rueckfall, wenn die Buehnenfassung fehlt.
export function roomFullSrc(id) {
  return `${UI_ROOT}/room-${normalizeSituation(id)}.png`
}

// Dieselbe Regel wie zuvor in studio.js: die Uhr waehlt die Situation, ein
// gescheiterter Job in den letzten 90 Sekunden zieht das Wetter auf Sturm.
// Kein Zufall, damit derselbe Lauf dieselbe Buehne ergibt.
export function situationFor(now = new Date(), jobs = []) {
  const at = now instanceof Date ? now.getTime() : Number(now) || Date.now()
  const failedRecently = (jobs || []).some((job) => {
    if (!job || !job.finishedAt) return false
    const finished = new Date(job.finishedAt).getTime()
    if (!Number.isFinite(finished)) return false
    return at - finished < 90000 && job.exit !== undefined && job.exit !== null && Number(job.exit) !== 0
  })
  if (failedRecently) return 'storm'
  const hour = new Date(at).getHours()
  if (hour < 5) return 'deepnight'
  if (hour < 10) return 'morning'
  if (hour < 16) return 'midday'
  if (hour < 20) return 'dusk'
  return 'night'
}

export function propSrc(id) {
  return `${UI_ROOT}/prop-${id}.png`
}

// Positionen aus dem Asset-Labor: dieselben
// Requisiten, dieselben Plaetze, nur jetzt in der laufenden Buehne.
// Nur Requisiten, die wirklich importiert sind. Die Klassennamen behalten
// ihre Plaetze; die Dateien kommen aus dem Store.
export const STAGE_PROPS = Object.freeze([
  Object.freeze({ id: 'frame-window', className: 'is-pendant', height: '26%' }),
  Object.freeze({ id: 'frame-workshop', className: 'is-fern', height: '26%' }),
  Object.freeze({ id: 'data-drive', className: 'is-papers', height: '8%' }),
  Object.freeze({ id: 'badge', className: 'is-mug', height: '5%' }),
  Object.freeze({ id: 'bench', className: 'is-toolbox', height: '14%' }),
])

// Nur die fuenf Kernfiguren haben Zustandsbilder. Fuer die 25 Rollenportraets
// gibt es (noch) keine Zustandsfassung; sie tragen ihr Produktionsportraet.
export const CORE_STATE_AGENTS = Object.freeze(['shinon', 'vannon', 'lhytaria', 'lillith'])
// Neun Posen aus dem Store: idle, work, walk, talk, review, cheer, waiting,
// failed, done. Der Scheduler und die Buerobuehne nutzen dieselben Namen.
export const STAGE_STATES = Object.freeze(['idle', 'work', 'walk', 'talk', 'review', 'cheer', 'waiting', 'failed', 'done'])

export function cutForPool(poolId) {
  return `${UI_ROOT}/agent-${poolId}-cut.png`
}

export function stateCutForPool(poolId, state = 'idle') {
  if (!CORE_STATE_AGENTS.includes(String(poolId || ''))) return null
  const id = STAGE_STATES.includes(String(state)) ? String(state) : 'idle'
  return `${UI_ROOT}/state-${poolId}-${id}-cut.png`
}

// Buerobuehne: eine Platte, sieben Zonen. Pfad kommt aus demselben Manifest
// wie die uebrigen Buehnenbilder.
export function bureauPlateSrc() {
  return `${UI_ROOT}/bureau-office-plate.png`
}

// Die Gilden-Halle zeigt die vier Perspektiven als Schattenriss. Zwei Posen
// pro Figur: `a` steht (Ruhe), `b` ist die Handlung. Beide sind Freisteller;
// die Halle faerbt sie als Maske, nicht als Bild. Die Posen stammen aus dem
// Manhwa-Kit (a) und derselben Figurensprache (b), nicht aus einem zweiten Cast.
export const GUILD_FIGURES = Object.freeze(['shinon', 'vannon', 'lhytaria', 'lillith'])

// Jenova hat einen Runtime-Agenten, aber noch keinen Gilden-Riss. Die Halle
// zeigt fuer sie einen ehrlichen Platzhalter statt eines geliehenen Gesichts.
export function hasGuildArt(id) {
  return GUILD_FIGURES.includes(String(id))
}
export const GUILD_POSES = Object.freeze(['a', 'b'])

// Bilder werden eine Stunde lang aus dem Cache bedient. Wer eine Pose neu
// zeichnet, aendert die Version mit — sonst zeigt der Browser die alte Form
// und niemand versteht, warum die Abnahme nicht stimmt.
export const GUILD_ASSET_VERSION = '3'

function guildFile(id, suffix) {
  const figure = GUILD_FIGURES.includes(String(id)) ? String(id) : GUILD_FIGURES[0]
  return `guild-${figure}-${suffix}.png`
}

export function guildFigureSrc(id, pose = 'a') {
  const stance = GUILD_POSES.includes(String(pose)) ? String(pose) : 'a'
  return `${UI_ROOT}/${guildFile(id, stance)}?v=${GUILD_ASSET_VERSION}`
}

// Das Portraet der Figur, wie es im Kit liegt: Farbe und Gesicht. Es steht in
// der Akte neben dem Schattenriss, nicht an der Wand.
export function guildPhotoSrc(id) {
  return `${UI_ROOT}/${guildFile(id, 'photo')}?v=${GUILD_ASSET_VERSION}`
}

// Jede Datei, die die Buehne anfordern kann. `factory/test/ui-modules.mjs`
// prueft, dass sie im Baum liegt — ein Tippfehler im Manifest faellt dort auf,
// nicht erst als stilles 404 im Browser.
export function stageAssetPaths() {
  return [
    ...SITUATIONS.map((id) => roomSrc(id)),
    ...SITUATIONS.map((id) => roomFullSrc(id)),
    ...STAGE_PROPS.map((prop) => propSrc(prop.id)),
    ...CORE_STATE_AGENTS.flatMap((agent) => STAGE_STATES.map((state) => stateCutForPool(agent, state))),
    ...guildAssetPaths(),
  ]
}

// Die Motive der Gilden-Halle: vier Figuren in zwei Posen plus ihr Portraet.
// Die Dateipruefung im Test braucht nackte Pfade, keine Cache-Parameter.
export function guildAssetPaths() {
  return GUILD_FIGURES.flatMap((id) => [
    `${UI_ROOT}/${guildFile(id, 'a')}`,
    `${UI_ROOT}/${guildFile(id, 'b')}`,
    `${UI_ROOT}/${guildFile(id, 'photo')}`,
  ])
}
