// Leerlauf-Geschichten der Buehne: reine Unterhaltung in der Universumssprache,
// klar als Pausenlager markiert. Sie erfinden keine Jobs, Events, XP oder Drops
// und laufen nur, wenn kein Job in Arbeit ist. Die Figuren sind echte Rollen.
export const STORY_BEAT_MS = 2500
export const STORY_SCENE_MS = 7500

const BUSY_STATES = new Set(['queued', 'running', 'waiting', 'review'])

export const STORY_SCENES = Object.freeze([
  Object.freeze({
    id: 'wache', kind: 'talk', title: 'Wache am Fadenfeuer', actors: ['orchestrator', 'editor'],
    lines: [
      { role: 'orchestrator', text: 'Das Feuer knistert. Kein Auftrag liegt auf der Werkbank.' },
      { role: 'editor', text: 'Dann schleife ich die Klingen fuer den naechsten Bug.' },
      { role: 'orchestrator', text: 'Die Faden sind ruhig. Wir halten die Stellung.' },
    ],
  }),
  Object.freeze({
    id: 'jagd', kind: 'fight', title: 'Bug-Jagd im Keller', actors: ['evil-twin', 'crosscheck'],
    lines: [
      { role: 'evil-twin', text: 'Da! Ein Bug huscht hinter die Werkbank. Ich schlage zu!' },
      { role: 'crosscheck', text: 'Links! Er zappelt. Ich halte den Faden, du triffst.' },
      { role: 'evil-twin', text: 'Erwischt. Der Bug zerfaellt zu Staub.' },
    ],
  }),
  Object.freeze({
    id: 'schmiede', kind: 'talk', title: 'Nachtschicht der Schmiede', actors: ['main', 'orchestrator'],
    lines: [
      { role: 'main', text: 'Das Eisen ist heiss, die Werkstatt still.' },
      { role: 'orchestrator', text: 'Dann schmieden wir aus der Ruhe einen Plan.' },
      { role: 'main', text: 'Funken fliegen. Der naechste Auftrag kann kommen.' },
    ],
  }),
  Object.freeze({
    id: 'pruefstand', kind: 'talk', title: 'Der Pruefstand wartet', actors: ['crosscheck', 'editor'],
    lines: [
      { role: 'crosscheck', text: 'Ich lege das Werkstueck auf den Pruefstand.' },
      { role: 'editor', text: 'Zwei Blicke, eine Wahrheit: Es haelt.' },
      { role: 'crosscheck', text: 'Dann lassen wir es ziehen, bevor der Sturm kommt.' },
    ],
  }),
  Object.freeze({
    id: 'sturm', kind: 'fight', title: 'Sturm ueber der Buehne', actors: ['evil-twin', 'main'],
    lines: [
      { role: 'evil-twin', text: 'Ein Schwarm Bugs kriecht ueber den Faden!' },
      { role: 'main', text: 'Halt die Linie! Ich zerschlage die Spitze.' },
      { role: 'evil-twin', text: 'Der Schwarm bricht. Die Buehne atmet auf.' },
    ],
  }),
])

export function isStageIdle(jobs) {
  const list = Array.isArray(jobs) ? jobs : (jobs && typeof jobs === 'object' ? Object.values(jobs) : [])
  return !list.some((job) => job && BUSY_STATES.has(job.state))
}

export function idleStoryFor(jobs, elapsedMs = 0) {
  if (!isStageIdle(jobs)) return null
  const raw = Number(elapsedMs)
  const elapsed = Number.isFinite(raw) && raw > 0 ? raw : 0
  const sceneIndex = Math.floor(elapsed / STORY_SCENE_MS) % STORY_SCENES.length
  const scene = STORY_SCENES[sceneIndex]
  const local = elapsed % STORY_SCENE_MS
  const lineIndex = Math.min(scene.lines.length - 1, Math.floor(local / STORY_BEAT_MS))
  const line = scene.lines[lineIndex]
  return {
    ambient: true,
    sceneId: scene.id,
    kind: scene.kind,
    title: scene.title,
    actors: scene.actors,
    speaker: line.role,
    text: line.text,
    lineIndex,
    lineCount: scene.lines.length,
    sceneIndex,
  }
}
