import { useEffect, useMemo, useState } from 'react'
import { roleName } from './cast.mjs'
import { figureImageFor } from './assetMap.mjs'
import { idleStoryFor, isStageIdle, STORY_BEAT_MS } from './client/idle-story.mjs'

// Leerlauf-Erzaehlung: reine Unterhaltung, sichtbar als Pausenlager markiert.
// Sie behauptet keine echten Events und keinen Fortschritt; sie schaltet sich
// aus, sobald ein Job arbeitet. Der Timer weckt nur zum naechsten Takt, nicht
// dauerhaft alle 500 ms.
export function useIdleStory(jobs) {
  const idle = isStageIdle(jobs)
  const [elapsed, setElapsed] = useState(0)
  useEffect(() => {
    if (!idle) return undefined
    const start = performance.now()
    let timer = 0
    const schedule = () => {
      const since = performance.now() - start
      const rest = STORY_BEAT_MS - (since % STORY_BEAT_MS)
      timer = setTimeout(() => {
        setElapsed(performance.now() - start)
        schedule()
      }, Math.max(16, rest + 12))
    }
    setElapsed(0)
    schedule()
    return () => clearTimeout(timer)
  }, [idle])
  return useMemo(() => (idle ? idleStoryFor([], elapsed) : null), [idle, elapsed])
}

export function StageIdleStory({ story }) {
  if (!story || typeof story !== 'object') return null
  const speaker = typeof story.speaker === 'string' ? story.speaker : ''
  const speakerName = roleName(speaker)
  const image = speaker ? figureImageFor(speaker, 'idle') : null
  const lineCount = Number.isFinite(Number(story.lineCount)) ? Math.max(0, Math.min(12, Math.trunc(Number(story.lineCount)))) : 0
  return (
    <div
      className="stage-idle-story"
      data-testid="stage-idle-story"
      data-story-kind={story.kind}
      data-scene={story.sceneId}
      role="status"
      aria-live="polite"
    >
      <div className="stage-idle-head">
        <span className="stage-idle-badge">Pausenlager</span>
        <strong className="stage-idle-title">{story.title}</strong>
        <span className="stage-idle-note">Leerlauf-Geschichte · keine echten Events</span>
      </div>
      <div className="stage-idle-line">
        {image ? <img className="stage-idle-avatar" src={image} alt={speakerName} draggable="false" /> : null}
        <p className="stage-idle-text">
          <span className="stage-idle-speaker">{speakerName}</span>
          {typeof story.text === 'string' ? story.text : ''}
        </p>
      </div>
      <div className="stage-idle-dots" aria-hidden="true">
        {Array.from({ length: lineCount }, (_, index) => (
          <span key={index} className={`stage-idle-dot${index === story.lineIndex ? ' is-on' : ''}`} />
        ))}
      </div>
    </div>
  )
}
