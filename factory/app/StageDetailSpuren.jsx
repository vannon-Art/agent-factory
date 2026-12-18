import { figureProgressView } from './client/honest.mjs'

// Spuren-Abschnitt der Detailakte: nutzt dieselbe ehrliche Normalisierung wie
// die Figurenansicht. Echte Level/XP/Skills werden gezeigt, fehlende Werte
// bleiben leer; nichts wird erfunden oder als Kampfwert ausgegeben.
export function StageDetailSpuren({ progress }) {
  const view = figureProgressView(progress)
  return (
    <section className="detail-section">
      <h3>Spuren</h3>
      <p className="detail-honest-note">{view.note}</p>
      {!view.hasProgress ? (
        <p className="detail-empty">Noch keine Spuren.</p>
      ) : (
        <>
          {view.level !== null || view.xp !== null ? (
            <div className="detail-grid" data-testid="stage-detail-progress">
              {view.level !== null ? (
                <div className="detail-row">
                  <span className="detail-label">Level</span>
                  <span className="detail-value">{view.level}</span>
                </div>
              ) : null}
              {view.xp !== null ? (
                <div className="detail-row">
                  <span className="detail-label">XP</span>
                  <span className="detail-value">{view.xp}</span>
                </div>
              ) : null}
            </div>
          ) : null}
          {view.skills.length === 0 ? (
            <p className="detail-empty">Noch keine Skill-Spuren.</p>
          ) : (
            <ul className="detail-skills">
              {view.skills.map((skill) => (
                <li key={skill.id}>
                  <span>{skill.id}</span>
                  <span className="skill-meta">
                    Lv {skill.level ?? '—'} · {skill.xp ?? '—'} XP
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  )
}
