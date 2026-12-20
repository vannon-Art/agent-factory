// Training-Panel der Werkstatt: zeigt die Learnings aus der History-Pipeline
// als Liste mit Rolle, Gewicht und Herkunft. Grundlage sind echte Bausteine
// mit source "history" und die Notizen der Routine.
import { trainingSummary } from './client/training.mjs'

export function TrainingView({ view }) {
  const training = trainingSummary(view)
  return (
    <section className="evo-section card" data-testid="training-view" aria-label="Training">
      <div className="evo-section-head">
        <h3>Training</h3>
        <span className="evo-count">{training.count}</span>
      </div>
      <p className="evo-hint">
        Learnings aus archivierten Chats. Die History-Pipeline liest sie nach 30 Tagen
        und legt sie als Prompt-Bausteine ab; jeder neue Lauf nutzt sie mit.
      </p>
      {training.learnings.length === 0 ? (
        <p className="evo-empty">Noch kein Training. Archivierte Chats wandern nach ihrer Frist in die History-Pipeline.</p>
      ) : (
        <ul className="evo-card-list">
          {training.learnings.map((entry) => (
            <li key={entry.id} className="evo-block" data-training-id={entry.id}>
              <div className="evo-block-head">
                <strong>{entry.title}</strong>
                <span className="evo-badge">{entry.role}{entry.weight ? ` · Gewicht ${entry.weight}` : ''}</span>
              </div>
              {entry.body ? <p>{entry.body}</p> : null}
              {entry.evidence ? <p className="evo-evidence">Herkunft: {entry.evidence}</p> : null}
            </li>
          ))}
        </ul>
      )}
      {training.notes.length > 0 ? (
        <p className="evo-hint">{training.notes.length} History-Lauf{training.notes.length === 1 ? '' : 'e'} in der Routine.</p>
      ) : null}
    </section>
  )
}
