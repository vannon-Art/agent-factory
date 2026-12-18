// Ehrliche Anzeige-Helfer: echte Werte zeigen, fehlende Werte leer lassen und
// Spuren klar von wirksamen Spieldaten trennen. Keine erfundenen Level, XP,
// Auftraege oder Event-Labels.
import { eventDetail, eventLabel } from './leitstand.mjs'

const cleanText = (value) => (typeof value === 'string' ? value.trim() : '')

export const HONEST_PROGRESS_NOTE =
  'Spuren aus echten Events. Sie zeigen Fortschritt an und steuern noch keine Ausfuehrung.'

function cleanSkills(skills) {
  if (!skills || typeof skills !== 'object' || Array.isArray(skills)) return []
  return Object.entries(skills)
    .filter(([id, skill]) => cleanText(id) && skill && typeof skill === 'object' && !Array.isArray(skill))
    .map(([id, skill]) => ({
      id: cleanText(id),
      level: Number.isInteger(skill.level) && skill.level >= 0 ? skill.level : null,
      xp: Number.isInteger(skill.xp) && skill.xp >= 0 ? skill.xp : null,
    }))
}

export function figureProgressView(progress) {
  const source = progress && typeof progress === 'object' && !Array.isArray(progress) ? progress : null
  if (!source) return { hasProgress: false, level: null, xp: null, skills: [], note: HONEST_PROGRESS_NOTE }
  const level = Number.isInteger(source.level) && source.level >= 0 ? source.level : null
  const xp = Number.isInteger(source.xp) && source.xp >= 0 ? source.xp : null
  const skills = cleanSkills(source.skills)
  return {
    hasProgress: level !== null || xp !== null || skills.length > 0,
    level,
    xp,
    skills,
    note: HONEST_PROGRESS_NOTE,
  }
}

export function extraProgressRoles(figures, knownRoles = []) {
  const source = figures && typeof figures === 'object' && !Array.isArray(figures) ? figures : {}
  const known = new Set((Array.isArray(knownRoles) ? knownRoles : []).map(cleanText).filter(Boolean))
  return Object.keys(source).filter((role) => {
    const id = cleanText(role)
    return id && !known.has(id) && figureProgressView(source[role]).hasProgress
  })
}

export function questGoalLabel(goal) {
  const text = cleanText(goal)
  return text || 'Ohne Auftrag'
}

export function eventDisplay(event) {
  const type = cleanText(event?.type)
  const label = type ? eventLabel(type) : 'unbekannt'
  const known = Boolean(type && label !== type)
  const detail = eventDetail(event)
  return {
    type,
    known,
    label: known ? label : (type ? 'Unbekanntes Ereignis' : 'unbekannt'),
    rawType: known ? null : (type || null),
    detail: known ? detail : [detail, type ? `Typ ${type}` : ''].filter(Boolean).join(' · '),
  }
}
