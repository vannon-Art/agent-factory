// Lage-Leiste unter der Kopfzeile: beantwortet in einem Streifen, was gerade
// live passiert, ob etwas kaputt ist und was der naechste Schritt ist. Alle
// Werte kommen aus buildLage (echte Jobs, Missionen, Threads, Verbindung).
import { useState } from 'react'
import './lage.css'

const TONE_LABEL = Object.freeze({
  work: 'Es wird gearbeitet',
  attention: 'Bitte ansehen',
  broken: 'Etwas ist kaputt',
  quiet: 'Es laeuft nichts',
})

export function LageBar({ lage = null, onOpenTab, onOpenRole }) {
  const [open, setOpen] = useState(false)
  if (!lage) return null
  const todos = Array.isArray(lage.todos) ? lage.todos : []
  const first = todos[0] || null
  const counts = lage.counts || {}
  return (
    <section className={`lage lage-${lage.tone}`} data-testid="lage-bar" data-tone={lage.tone} aria-label="Lage">
      <span className="lage-dot" aria-hidden="true" />
      <div className="lage-copy">
        <span className="lage-tone">{TONE_LABEL[lage.tone] || 'Lage'}</span>
        <strong className="lage-headline">{lage.headline}</strong>
        {lage.detail ? <span className="lage-detail">{lage.detail}</span> : null}
      </div>
      <span className="lage-counts">
        <span title="Laeuft gerade">{counts.running ?? 0} am Werk</span>
        <span title="Wartet auf einen Platz">{counts.queued ?? 0} wartet</span>
        <span title="Steckt fest">{counts.blocked ?? 0} stockt</span>
        <span title="Gescheitert">{counts.failed ?? 0} gescheitert</span>
      </span>
      {first ? (
        <span className="lage-next" data-testid="lage-next">
          <span className="lage-next-label">Naechster Schritt</span>
          <span className="lage-next-text">{first.text}</span>
          {first.tab && typeof onOpenTab === 'function' ? (
            <button type="button" onClick={() => onOpenTab(first.tab)}>Hin</button>
          ) : null}
          {first.role && typeof onOpenRole === 'function' ? (
            <button type="button" onClick={() => onOpenRole(first.role)}>Akte</button>
          ) : null}
        </span>
      ) : (
        <span className="lage-next" data-testid="lage-next"><span className="lage-next-text">{lage.note || 'Alles ruhig, kein Schritt noetig.'}</span></span>
      )}
      {todos.length > 1 ? (
        <button type="button" className="lage-toggle" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          {open ? 'Weniger' : `${todos.length} Schritte`}
        </button>
      ) : null}
      {open ? (
        <ul className="lage-todos">
          {todos.map((todo) => (
            <li key={todo.id}>
              <span>{todo.text}</span>
              {todo.tab && typeof onOpenTab === 'function' ? <button type="button" onClick={() => onOpenTab(todo.tab)}>Hin</button> : null}
              {todo.role && typeof onOpenRole === 'function' ? <button type="button" onClick={() => onOpenRole(todo.role)}>Akte</button> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
