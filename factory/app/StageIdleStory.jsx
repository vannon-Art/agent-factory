import { useEffect, useState } from 'react'
import { roleName } from './cast.mjs'
import { figureImageFor } from './assetMap.mjs'
import { idleStoryFor } from './client/idle-story.mjs'

// Leerlauf-Erzaehlung: reine Unterhaltung, sichtbar als Pausenlager markiert.
// Sie behauptet keine echten Events und keinen Fortschritt; sie schaltet sich
// aus, sobald ein Job arbeitet.
export function useIdleStory(jobs) {
  const [elapsed, setElapsed] = useState(0)
  useEffect(() => {
    const start = performance.now()
    const timer = setInterval(() => setElapsed(performance.now() - start), 500)
    return () => clearInterval(timer)
  }, [])
  return idleStoryFor(jobs, elapsed)
}

export function StageIdleStory({ story }) {
  if (!story) return null
  const speakerName = roleName(story.speaker)
  const image = figureImageFor(story.speaker, 'idle')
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
          {story.text}
        </p>
      </div>
      <div className="stage-idle-dots" aria-hidden="true">
        {Array.from({ length: story.lineCount }, (_, index) => (
          <span key={index} className={`stage-idle-dot${index === story.lineIndex ? ' is-on' : ''}`} />
        ))}
      </div>
    </div>
  )
}
