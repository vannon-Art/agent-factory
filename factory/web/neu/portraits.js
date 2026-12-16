// Bildvorrat für die Bühne: Büste (rund) und Ganzkörper (Cutout). Jedes Bild
// wird einmal geladen und wiederverwendet. Keine neuen Objekte pro Frame.
import { portraitSrc, poolIdFor } from '/ui/cast.js'

// Nur diese Rollen haben freigegebene Zustandsposen im Store. Jenova hat
// keine Kern-4-Zustandsposen; ihre Bilder liefert cast.js bzw. die
// Jenova-Cuts unten (Store-Prototyp per Eigentümer-Entscheidung).
const FIGURE_ART = new Set(['shinon', 'vannon', 'lhytaria', 'lillith'])
// Pose folgt dem echten Zustand: kein Bild zeigt etwas, das nicht gilt.
const POSE = {
  laeuft: 'work', wartet: 'waiting', blockiert: 'review', fehler: 'failed',
  fertig: 'done', idle: 'idle', sonstig: 'idle',
}
// Emotion folgt demselben Zustand (runde Porträts, nur Kern-4 mit keep).
// Fehlt eine Variante, fällt die Büste auf neutral zurück — nie erfunden.
// Die Allowlist spiegelt exakt die Dateien im Store (factory/ui/agent-<id>-<e>.png):
// shinon/lhytaria haben kein angry, lillith hat kein concerned. Wer eine
// Variante ergaenzt, traegt sie hier ein — sonst zeigt die Buehne eine 404.
const EMOTION = {
  laeuft: 'focused', wartet: 'wary', blockiert: 'concerned', fehler: 'angry',
  fertig: 'heroic', idle: 'neutral', sonstig: 'neutral',
}
const EMOTION_ART = new Set(['shinon', 'vannon', 'lhytaria', 'lillith'])
const EMOTIONS = Object.freeze({
  shinon: new Set(['neutral', 'focused', 'wary', 'concerned', 'heroic', 'skeptical']),
  vannon: new Set(['neutral', 'focused', 'wary', 'concerned', 'angry', 'heroic', 'skeptical']),
  lhytaria: new Set(['neutral', 'focused', 'wary', 'concerned', 'heroic', 'skeptical']),
  lillith: new Set(['neutral', 'focused', 'wary', 'angry', 'amused', 'heroic', 'skeptical']),
})

export function emotionSrc(role, state = 'idle') {
  const id = poolIdFor(role)
  if (!EMOTION_ART.has(id)) return portraitSrc(role)
  const wanted = EMOTION[state] || 'neutral'
  const available = EMOTIONS[id]
  const emotion = available && available.has(wanted) ? wanted : 'neutral'
  return '/ui/agent-' + id + '-' + emotion + '.png'
}

const makeCache = () => {
  const rows = new Map()
  return {
    get(role, state = 'idle') {
      const src = this.src(role, state)
      if (!src) return null
      if (rows.has(src)) return rows.get(src)
      const image = new Image()
      image.decoding = 'async'
      image.src = src
      rows.set(src, image)
      return image
    },
  }
}

export const portraitCache = {
  ...makeCache(),
  src: (role) => portraitSrc(role),
  // Vorladen der Figuren, die gleich auf der Buehne stehen.
  warm(roles = []) {
    for (const role of roles) this.get(role)
  },
}

// Emotionale Büste nach Zustand (runde Close-ups). Fallback neutral.
export const emotionCache = {
  ...makeCache(),
  src: emotionSrc,
  warm(roles = []) {
    for (const role of roles) this.get(role)
  },
}

export const hasFigureArt = (role) => FIGURE_ART.has(poolIdFor(role))

// Ganzkoerper-Cuts je Pool-ID (agent-<id>-cut.png vorhanden). Kern-4
// behalten ihre Zustandsposen (FIGURE_ART oben); alle anderen Rollen
// bekommen hier ihr Cutout statt der Buste — vorher zeigten 26 Rollen
// nur die Buste, obwohl die Cuts im Referenz-Bestand lagen.
const CUT_ART = new Set(['atomizer', 'basher', 'code-researcher', 'code-searcher', 'compress', 'department-manager', 'distill', 'export-mapper', 'file-picker', 'function-mapper', 'gate', 'harden', 'harvest', 'jenova', 'kontext', 'lhytaria', 'lillith', 'post-commit', 'preflight', 'publish', 'reason', 'red-team', 'runner', 'shinon', 'static-analyst', 'synthesize', 'team-lead', 'test-agent', 'thinker', 'vannon'])
// Jenova-Posen heissen im Bestand active/waiting/review/... statt
// work/waiting/... der Kern-4; eigene Abbildung statt neuer Dateien.
const JENOVA_POSE = { laeuft: 'active', wartet: 'waiting', blockiert: 'review', fehler: 'failed', fertig: 'done', idle: 'idle', sonstig: 'idle' }

export const hasCutArt = (role) => { const id = poolIdFor(role); return id === 'jenova' || CUT_ART.has(id) }

export function figureSrc(role, state = 'idle') {
  // Der Rollenname (orchestrator) ist nicht die Pool-ID (shinon): erst
  // aufloesen, sonst bekommt Shinon nie ihr Cutout.
  const id = poolIdFor(role)
  if (id === 'jenova') return '/ui/state-jenova-' + (JENOVA_POSE[state] || 'idle') + '-cut.png'
  if (FIGURE_ART.has(id)) {
    const pose = POSE[state] || 'idle'
    return '/ui/state-' + id + '-' + pose + '-cut.png'
  }
  if (CUT_ART.has(id)) return '/ui/agent-' + id + '-cut.png'
  return portraitSrc(role)
}

export const figureCache = {
  ...makeCache(),
  src: figureSrc,
  warm(roles = []) {
    for (const role of roles) this.get(role)
  },
}
