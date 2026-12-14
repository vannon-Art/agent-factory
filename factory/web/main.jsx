import React from 'react'
import { createRoot } from 'react-dom/client'
import { NeuApp } from './neu/NeuApp.jsx'

class Boundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="l4-boot-error" role="alert">
        <b>Die Oberfläche konnte diese Ansicht nicht zeichnen.</b>
        <span>{String(this.state.error?.message || this.state.error)}</span>
        <span>Seite neu laden. Bleibt der Fehler, steht er in der Browser-Konsole.</span>
      </div>
    )
  }
}

let activeRoot = null

export function mountL4App(container) {
  if (!container) throw new Error('Mount-Container fehlt')
  if (activeRoot) {
    // Aufraeumen: ein bereits abgebauter Root ist kein Fehler.
    try { activeRoot.unmount() } catch { /* bereits abgebaut */ }
  }
  container.innerHTML = ''
  activeRoot = createRoot(container)
  activeRoot.render(<Boundary><NeuApp /></Boundary>)
  return {
    unmount: () => {
      // Aufraeumen: ein bereits abgebauter Root ist kein Fehler.
      try { activeRoot?.unmount() } catch { /* bereits abgebaut */ }
      activeRoot = null
    },
  }
}

export { NeuApp }
