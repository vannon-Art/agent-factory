import React, { useEffect, useMemo, useState } from 'react'
import { shallowEqual } from '/ui/store-selectors.js'
import { projectBureau } from '/ui/bureau-projection.js'
import { situationFor } from '../assets.js'
import { viewById } from '/ui/bureau-views.js'
import { useStoreSelector } from '../../useStoreSelector.js'
import { BureauStage } from './BureauStage.jsx'
import { BureauContext } from './BureauContext.jsx'
import { useBureauMotion } from './useBureauMotion.js'

function useClock() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000)
    return () => clearInterval(timer)
  }, [])
  return now
}

// Komposition des Büros: Szene, Variante, Auswahl und Kontext. Die Bühne
// zeichnet; dieses Modul hält nur lokale Ansicht (Variante, Fokus, Auswahl)
// und ruft die reine Projektion auf. Keine Runtime wird hier verändert.
export function BureauWorkspace({ store, stageBridge, schedulerSteps = [] }) {
  const view = useStoreSelector(store, store.selectors.stage, shallowEqual)
  const reducedMotion = useStoreSelector(store, (s) => Boolean(s.reducedMotion))
  const now = useClock()
  const [focusRoom, setFocusRoom] = useState(() => (
    typeof window !== 'undefined' && window.matchMedia?.('(max-width: 620px)')?.matches ? 'office' : null
  ))
  const [selectedId, setSelectedId] = useState(null)
  const [variantId, setVariantId] = useState('theater')
  const [contextOpen, setContextOpen] = useState(false)

  const status = view.status || { jobs: [], agents: [] }
  const scene = useMemo(() => projectBureau({
    status,
    routing: view.routing || { keys: [] },
    board: view.board || { threads: [] },
    connection: view.connection || {},
    focusZone: focusRoom,
    now,
  }), [status, view.routing, view.board, view.connection, focusRoom, now])

  const variant = viewById(variantId)
  // Die Canvas-Bühne setzt ihre Figuren selbst in Szene. Ein Bewegungs-Ticker
  // über React würde dort nur jeden Frame einen Render auslösen.
  const positions = useBureauMotion(variant.canvas ? [] : scene.agents, variant.motion && !reducedMotion)
  const situation = situationFor(new Date(now), status.jobs || [])
  const selected = scene.agents.find((agent) => agent.id === selectedId) || null

  useEffect(() => {
    if (selectedId && !scene.agents.some((agent) => agent.id === selectedId)) setSelectedId(null)
  }, [scene.agents, selectedId])

  const openAgent = (id) => {
    if (!id) return
    store.openAgentDossier(id, null).catch((error) => store.showToast('Agent nicht lesbar: ' + error.message))
  }
  const openJob = (id) => {
    if (!id) return
    store.openJobDossier(id).catch((error) => store.showToast('Job nicht lesbar: ' + error.message))
  }
  const selectAgent = (id) => {
    setSelectedId((current) => (current === id ? null : id))
    setContextOpen(true)
  }
  const changeVariant = (id) => {
    setVariantId(id)
    if (id === 'focus' && selected) setFocusRoom(selected.zone)
    if (id === 'compact') setContextOpen(true)
  }

  return (
    <div className="bureau-workspace" data-variant={variant.id}>
      <BureauStage
        scene={scene}
        variant={variant}
        selectedId={selectedId}
        positions={positions}
        situation={situation}
        schedulerSteps={schedulerSteps}
        onSelect={selectAgent}
        onOpen={openAgent}
        onFocusRoom={(id) => setFocusRoom((current) => (current === id ? null : id))}
        onVariant={changeVariant}
        stageBridge={stageBridge}
        now={now}
        status={status}
        progression={view.progression}
        recentEvents={view.recentEvents}
        reducedMotion={reducedMotion}
        store={store}
        board={view.board}
      />
      <BureauContext
        scene={scene}
        selected={selected}
        open={contextOpen}
        onClose={() => setContextOpen(false)}
        onOpenAgent={openAgent}
        onOpenJob={openJob}
        recentEvents={view.recentEvents}
        progression={view.progression}
      />
    </div>
  )
}
