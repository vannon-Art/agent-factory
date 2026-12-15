import React from 'react'

// Sprechblasen der Bühne: nur echte Nachrichten aus dem Ereignis-Katalog
// (Scheduler-Records mit bubble). Höchstens zwei gleichzeitig, nach Priorität
// und Alter sortiert, damit keine Blase eine andere verdeckt. Der Text bleibt
// nach Ablauf im Chat-Feed nachvollziehbar; hier verschwindet nur die Blase.
export function StageBubbles({ animations = [] }) {
  const bubbles = animations
    .filter((entry) => entry.bubble && entry.text && !entry.cancelledAt)
    .slice()
    .sort((a, b) => b.priority - a.priority || b.startedAt - a.startedAt)
    .slice(0, 2)
  if (!bubbles.length) return null
  return (
    <div className="n-bubbles" aria-live="polite">
      {bubbles.map((bubble) => (
        <div key={bubble.eventId} className="n-bubble" data-agent={bubble.target} data-event-class={bubble.class}>
          <b>{bubble.target}</b>
          <span>{String(bubble.text).slice(0, 140)}</span>
        </div>
      ))}
    </div>
  )
}
