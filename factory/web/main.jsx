import React from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.jsx'

let activeRoot = null

export function mountL4App(container, { store, stageBridge }) {
  if (!container) throw new Error('Mount-Container fehlt')
  if (activeRoot) {
    // Aufraeumen: ein bereits abgebauter Root ist kein Fehler.
    try { activeRoot.unmount() } catch {}
  }
  container.innerHTML = ''
  activeRoot = createRoot(container)
  activeRoot.render(<App store={store} stageBridge={stageBridge} />)
  return {
    unmount: () => {
      // Aufraeumen: ein bereits abgebauter Root ist kein Fehler.
      try { activeRoot?.unmount() } catch {}
      activeRoot = null
    },
  }
}

export { App }
