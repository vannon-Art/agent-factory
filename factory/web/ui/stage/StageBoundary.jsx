import React from 'react'

// Eine Bühne darf die App nicht mitnehmen. Wenn das Zeichnen oder die
// Datenaufbereitung wirft, bleibt hier eine lesbare Meldung stehen statt einer
// leeren Seite — und der Fehler ist ablesbar, nicht nur im Log.
export class StageBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error) {
    console.error('Bühne gestoppt:', error)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="bureau-empty" role="alert">
        <b>Die Bühne konnte nicht zeichnen.</b>
        <span>{String(this.state.error?.message || this.state.error)}</span>
      </div>
    )
  }
}
