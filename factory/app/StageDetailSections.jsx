// Detail-Sektionen der Figur-Akte: Provider, Laufdauer, Loop-Guard, Fehler,
// Lieferung und letzte Nachricht. Nur Sektionen mit echten Daten erscheinen;
// fehlende Felder buendelt die Akte in einer einzigen Zeile.
const clean = (value) => (typeof value === 'string' ? value.trim() : '')

export function Section({ title, children }) {
  return (
    <section className="detail-section">
      <h3>{title}</h3>
      {children}
    </section>
  )
}

export function Row({ label, value, clamp = false }) {
  if (value === null || value === undefined || value === '') return null
  return (
    <div className="detail-row">
      <span className="detail-label">{label}</span>
      <span className={`detail-value${clamp ? ' is-clamped' : ''}`}>{String(value)}</span>
    </div>
  )
}

export function StageDetailSections({
  provider, runEffort, guard, errorInfo, deliverable, deliverableFiles = [], message = null, role = '',
}) {
  return (
    <>
      {provider ? (
        <Section title="Provider / Modell">
          <div className="detail-grid">
            <Row label="Provider" value={provider.providerId} />
            <Row label="Modell" value={provider.model} />
            <Row label="Key-Slot" value={provider.keyName} />
          </div>
        </Section>
      ) : null}

      {runEffort ? (
        <Section title="Laufdauer">
          <div className="detail-grid" data-testid="stage-detail-effort">
            <Row label="Profil" value={runEffort.label} />
            <Row label="Modus" value={runEffort.mode} />
            <Row label="Groesse" value={runEffort.size} />
            <Row label="Schritte" value={runEffort.steps !== null ? `${runEffort.steps}${runEffort.maxSteps !== null ? ` / ${runEffort.maxSteps}` : ''}` : null} />
            <Row label="Generationen" value={runEffort.maxGenerations} />
            <Row label="Kettenbudget" value={runEffort.chainSteps} />
            <Row label="Geerbt von" value={runEffort.inheritedFrom} />
          </div>
        </Section>
      ) : null}

      {guard ? (
        <Section title="Loop-Guard">
          <div className="detail-grid" data-testid="stage-detail-loop-guard">
            <Row label="Grund" value={guard.label} />
            <Row label="Schritte" value={guard.usedSteps !== null && guard.budget !== null ? `${guard.usedSteps} / ${guard.budget}` : guard.usedSteps} />
            <Row label="Belege" value={guard.evidence.length > 0 ? guard.evidence.join(', ') : null} />
          </div>
        </Section>
      ) : null}

      {errorInfo.hasError || errorInfo.attempts.length > 0 ? (
        <Section title="Fehler">
          {errorInfo.hasError ? (
            <div className="detail-grid" data-testid="stage-detail-error">
              <Row label="Code" value={errorInfo.code} />
              <Row label="Fehlertext" value={errorInfo.error} />
            </div>
          ) : null}
          {errorInfo.attempts.length > 0 ? (
            <div className="detail-grid" data-testid="stage-detail-attempts">
              {errorInfo.attempts.map((attempt, index) => (
                <Row
                  key={`${attempt.keyName || 'slot'}-${index}`}
                  label={`Versuch ${index + 1}`}
                  value={[attempt.keyName, attempt.code, attempt.status !== null ? String(attempt.status) : null].filter(Boolean).join(' · ')}
                />
              ))}
            </div>
          ) : null}
        </Section>
      ) : null}

      {deliverable ? (
        <Section title="Lieferung">
          <div className="detail-grid">
            <Row label="Status" value={clean(deliverable.status)} />
            <Row label="Angewendet" value={deliverable.applied ? 'ja' : 'nein'} />
            <Row label="Dateien" value={deliverableFiles.length > 0 ? deliverableFiles.join(', ') : 'keine Datei'} />
          </div>
        </Section>
      ) : null}

      {message ? (
        <Section title="Letzte Nachricht">
          <div className="detail-message">
            <Row label="Autor" value={message.author === 'user' ? 'Du' : (message.role || role)} />
            <Row label="Status" value={message.status === 'error' ? 'Fehler' : 'ok'} />
            <p>{message.text}</p>
          </div>
        </Section>
      ) : null}
    </>
  )
}
