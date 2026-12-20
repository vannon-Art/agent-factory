// Leerer Chatzustand mit Sog: statt nur zu erklaeren, was fehlt, bietet er
// den naechsten Schritt direkt an - einen echten Thread bei Shinon starten.
export function ChatStartHint({ busy = false, onCreate }) {
  return (
    <div className="chat-start-hint" data-testid="chat-start-hint">
      <p className="empty">Noch kein Chat. Starte ein Kommando und sprich mit dem Team.</p>
      <button type="button" className="primary" disabled={Boolean(busy)} onClick={() => onCreate?.()}>
        Chat mit Shinon starten
      </button>
    </div>
  )
}
