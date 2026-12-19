// FX-Baustein-Pool: jeder Teilbaustein (Skill, Ereignis, Zustand) liefert
// einen kleinen visuellen Baustein; Normalizer und deterministischer Shuffler
// kombinieren sie zu einem emergenten Effekt. Kein Zufall, keine erfundenen
// Ereignisse: unbekannte Typen bekommen null, gleiche Eingaben denselben Look.
const clean = (value) => (typeof value === 'string' ? value.trim() : '')

export const FX_TONES = Object.freeze(['info', 'good', 'warn', 'bad', 'loot', 'level', 'skill'])

export const FX_BLOCKS = Object.freeze([
  Object.freeze({ id: 'rain', tone: 'bad', asset: 'rain-heavy', glyph: '☂' }),
  Object.freeze({ id: 'fog', tone: 'warn', asset: 'fog-vignette', glyph: '≋' }),
  Object.freeze({ id: 'sparks', tone: 'good', asset: 'fx-sparks', glyph: '✧' }),
  Object.freeze({ id: 'scan', tone: 'info', asset: 'scanlines', glyph: '▤' }),
  Object.freeze({ id: 'rune', tone: 'skill', asset: 'fx-rune', glyph: 'ᛉ' }),
  Object.freeze({ id: 'crown', tone: 'level', asset: 'fx-crown', glyph: '♛' }),
  Object.freeze({ id: 'loot', tone: 'loot', asset: 'fx-sparks', glyph: '◆' }),
  Object.freeze({ id: 'bubble', tone: 'info', asset: null, glyph: '◌' }),
  Object.freeze({ id: 'shards', tone: 'bad', asset: 'fx-shards', glyph: '✸' }),
  Object.freeze({ id: 'bolt', tone: 'warn', asset: 'fx-bolt', glyph: 'ϟ' }),
  Object.freeze({ id: 'bloom', tone: 'skill', asset: 'fx-bloom', glyph: '❋' }),
  Object.freeze({ id: 'smoke', tone: 'warn', asset: 'fx-smoke', glyph: '≈' }),
  Object.freeze({ id: 'ember', tone: 'warn', asset: 'fx-ember', glyph: '♨' }),
  Object.freeze({ id: 'frost', tone: 'info', asset: 'fx-frost', glyph: '❄' }),
  Object.freeze({ id: 'ward', tone: 'good', asset: 'fx-ward', glyph: '⬡' }),
])

export const FX_MUTATORS = Object.freeze(['shimmer', 'drift', 'pulse', 'tilt', 'flicker', 'orbit', 'crack', 'bloom'])
export const FX_ANIMATIONS = Object.freeze(['slip-in', 'pop', 'dash', 'wave', 'shatter'])
export const FX_SHADERS = Object.freeze(['scanline', 'chroma', 'frost', 'heat', 'noir', 'bloomline'])
export const FX_LENSES = Object.freeze(['prism', 'vignette', 'halo', 'fisheye', 'split', 'soft'])
const pickFrom = (allowed, seed, shift = 0) => allowed[(Math.floor((seed >>> 0) / (shift || 1))) % allowed.length ] || ''
const cleanPick = (value, allowed) => {
  const raw = clean(value).toLowerCase()
  return allowed.includes(raw) ? raw : ''
}

const BLOCK_BY_ID = new Map(FX_BLOCKS.map((block) => [block.id, block]))

// Ereignistyp -> Baustein. Unbekannte Typen bleiben leer (ehrliche FX).
const BLOCK_BY_EVENT = Object.freeze({
  'job.failed': 'rain',
  'job.blocked': 'fog',
  'job.completed': 'sparks',
  'delivery.created': 'loot',
  'delivery.applied': 'loot',
  'skill.activated': 'scan',
  'skill.learned': 'rune',
  'skill.upgraded': 'rune',
  'progression.level_up': 'crown',
  'thread.message': 'bubble',
})

const TONE_BY_EVENT = Object.freeze({
  'job.failed': 'bad',
  'job.blocked': 'warn',
  'job.completed': 'good',
  'delivery.created': 'loot',
  'delivery.applied': 'loot',
  'skill.activated': 'info',
  'skill.learned': 'skill',
  'skill.upgraded': 'skill',
  'progression.level_up': 'level',
  'thread.message': 'info',
})

// djb2: stabile, plattformunabhaengige Zahl aus Text.
export function fxSeed(text) {
  const source = String(text ?? '')
  let hash = 5381
  for (let index = 0; index < source.length; index += 1) {
    hash = ((hash << 5) + hash + source.charCodeAt(index)) >>> 0
  }
  return hash >>> 0
}

function uniqueSorted(list, allowed, max) {
  const wanted = new Set(Array.isArray(list) ? list.map((entry) => clean(entry).toLowerCase()).filter(Boolean) : [])
  const out = allowed.filter((entry) => wanted.has(entry))
  return max ? out.slice(0, max) : out
}

// Normalizer: bringt jede FX-Beschreibung auf eine feste Form. Unbekannte
// Bausteine/Mutatoren fallen weg, keine Fehler, keine erfundenen Werte.
export function normalizeFx(input) {
  const raw = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const tone = FX_TONES.includes(clean(raw.tone).toLowerCase()) ? clean(raw.tone).toLowerCase() : 'info'
  const blocks = uniqueSorted(raw.blocks, FX_BLOCKS.map((block) => block.id))
  const mutators = uniqueSorted(raw.mutators, FX_MUTATORS, 3)
  const animation = FX_ANIMATIONS.includes(clean(raw.animation).toLowerCase()) ? clean(raw.animation).toLowerCase() : 'pop'
  const shader = cleanPick(raw.shader, FX_SHADERS)
  const lens = cleanPick(raw.lens, FX_LENSES)
  const seed = Number.isInteger(raw.seed) && raw.seed >= 0 ? raw.seed : fxSeed(`${tone}|${blocks.join(',')}|${mutators.join(',')}|${shader}|${lens}`)
  return { tone, blocks, mutators, animation, shader, lens, seed }
}

// Deterministischer Shuffler: gleicher Seed -> gleiche Reihenfolge.
export function shuffleAnimations(seed, pool = FX_ANIMATIONS) {
  const list = Array.isArray(pool) ? pool.slice() : []
  let state = (Number.isInteger(seed) && seed >= 0 ? seed : 0) >>> 0
  for (let index = list.length - 1; index > 0; index -= 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    const pick = state % (index + 1)
    const swap = list[index]
    list[index] = list[pick]
    list[pick] = swap
  }
  return list
}

function pickMutators(seed, count) {
  if (count <= 0) return []
  const shuffled = shuffleAnimations(seed, FX_MUTATORS)
  return shuffled.slice(0, Math.min(count, shuffled.length))
}

function blockForEvent(type) {
  return BLOCK_BY_EVENT[clean(type)] || null
}

// Emergenz: Ereignisbaustein + Skill-Baustein + Mutatoren + gewuerfelte
// Animation ergeben zusammen einen Effekt, der pro Skill anders aussieht.
export function composeFx({ eventType = '', skillId = '', seed = null, tone = '' } = {}) {
  const type = clean(eventType).toLowerCase()
  const skill = clean(skillId).toLowerCase()
  const eventBlock = blockForEvent(type)
  if (!eventBlock && !skill) return null
  const skillSig = skill ? skillFxSignature(skill) : null
  const blocks = []
  if (eventBlock) blocks.push(eventBlock)
  if (skillSig?.blocks?.length) blocks.push(skillSig.blocks[0])
  const seedValue = Number.isInteger(seed) && seed >= 0 ? seed : fxSeed(`${type}|${skill}`)
  const baseTone = FX_TONES.includes(clean(tone)) ? clean(tone) : (TONE_BY_EVENT[type] || skillSig?.tone || 'info')
  const combo = Boolean(eventBlock && skillSig)
  // Emergenz: Ereignis und Skill steuern unterschiedliche Schichten (Shader vom
  // Skill, Linse vom Ereignis) und mischen ihre Mutatoren zu einem neuen Look.
  const eventMutators = eventBlock ? pickMutators(fxSeed(`mut:${type}`), 1) : []
  const extra = combo ? pickMutators(fxSeed(`combo:${type}|${skill}|${seedValue}`), 1) : []
  const mutators = [...eventMutators, ...(skillSig?.mutators || []), ...extra]
  if (mutators.length === 0) mutators.push(...pickMutators(fxSeed(`${seedValue}|${skill}`), 1))
  const eventShader = eventBlock ? cleanPick(FX_SHADERS[fxSeed(`shader:${type}`) % FX_SHADERS.length], FX_SHADERS) : ''
  const eventLens = eventBlock ? cleanPick(FX_LENSES[fxSeed(`lens:${type}`) % FX_LENSES.length], FX_LENSES) : ''
  const shader = skillSig?.shader || eventShader
  const lens = combo ? (eventLens || skillSig?.lens) : (skillSig?.lens || eventLens)
  const animation = shuffleAnimations(fxSeed(`${type}|${skill}|${seedValue}`))[0] || 'pop'
  return normalizeFx({ tone: baseTone, blocks, mutators, animation, shader, lens, seed: seedValue })
}

// FX fuer ein echtes Ereignis: nutzt Typ, Sequenz und (falls vorhanden) die
// Skill-ID aus dem Payload. Unbekannte Ereignisse liefern null.
export function fxForEvent(event) {
  if (!event || typeof event !== 'object' || Array.isArray(event)) return null
  const type = clean(event.type)
  if (!type || !blockForEvent(type)) return null
  const payload = event.payload && typeof event.payload === 'object' ? event.payload : {}
  const seed = Number.isInteger(event.seq) && event.seq >= 0 ? event.seq : fxSeed(type)
  return composeFx({ eventType: type, skillId: clean(payload.skillId), seed })
}

// Jeder Skill (auch ein gelernter) bekommt eine unterscheidbare Signatur.
// Unbekannte/leere Skill-IDs liefern null.
export function skillFxSignature(skillId) {
  const id = clean(skillId).toLowerCase()
  if (!id) return null
  const seed = fxSeed(`skill:${id}`)
  const tone = FX_TONES[3 + (seed % 4)] // skill, level, loot oder bad
  const block = FX_BLOCKS[seed % FX_BLOCKS.length].id
  const mutators = pickMutators(seed, 2)
  const animation = shuffleAnimations(seed)[0] || 'pop'
  const shader = pickFrom(FX_SHADERS, seed, 7)
  const lens = pickFrom(FX_LENSES, seed, 13)
  return normalizeFx({ tone, blocks: [block], mutators, animation, shader, lens, seed })
}

export function blockTone(blockId) {
  return BLOCK_BY_ID.get(clean(blockId))?.tone || 'info'
}

// Bild-Baustein (Dateiname ohne Pfad) fuer einen Block; null wenn keiner da ist.
export function fxAssetForBlock(blockId) {
  return BLOCK_BY_ID.get(clean(blockId))?.asset || null
}

// Effekt-Bild fuer ein Ereignis: der letzte Baustein mit Bild gewinnt, damit
// ein Skill-Baustein den Ereignis-Baustein sichtbar unterscheidbar macht.
export function fxAssetForEvent(event) {
  const fx = fxForEvent(event)
  if (!fx) return null
  const assets = fx.blocks.map((id) => fxAssetForBlock(id)).filter(Boolean)
  return assets.length ? assets[assets.length - 1] : null
}

export function fxGlyphFor(blockId) {
  return BLOCK_BY_ID.get(clean(blockId))?.glyph || '✦'
}
