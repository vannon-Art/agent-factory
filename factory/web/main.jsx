import React from 'react'
import { createRoot } from 'react-dom/client'
import { NeuApp } from './neu/NeuApp.jsx'

let activeRoot = null

export function mountL4App(container) {
  if (!container) throw new Error('Mount-Container fehlt')
  if (activeRoot) {
    // Aufraeumen: ein bereits abgebauter Root ist kein Fehler.
    try { activeRoot.unmount() } catch {}
  }
  container.innerHTML = ''
  activeRoot = createRoot(container)
  activeRoot.render(<NeuApp />)
  return {
    unmount: () => {
      // Aufraeumen: ein bereits abgebauter Root ist kein Fehler.
      try { activeRoot?.unmount() } catch {}
      activeRoot = null
    },
  }
}

export { NeuApp }
