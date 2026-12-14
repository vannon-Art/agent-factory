import React, { useEffect, useRef, useState } from 'react'
import { CORE, nameFor, portraitSrc } from '/ui/cast.js'

// Onboarding als Spiel-Einstieg: Figuren stellen sich vor, der erste Auftrag
// ist eine geführte Quest in unter einer Minute. Überspringbar, wiederholbar,
// kein Zwang. Der Text landet im einen Chat-Feld — kein zweiter Eingabeweg.
const STORE_KEY = 'factory.ui.onboarding.done'
const QUEST = 'Prüfe die Ablage und nenne in drei Sätzen den Stand der Oberfläche.'

export function onboardingDone(storage = null) {
  try {
    const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null)
    return store?.getItem(STORE_KEY) === '1'
  } catch {
    return false
  }
}

export function setOnboardingDone(done, storage = null) {
  try {
    ;(storage || (typeof localStorage !== 'undefined' ? localStorage : null))?.setItem(STORE_KEY, done ? '1' : '0')
  } catch {
    // Privater Modus: gilt nur fuer diese Sitzung.
  }
}

export function Onboarding({ onPrefill, onClose }) {
  const [step, setStep] = useState(0)
  const closeRef = useRef(null)
  const figure = CORE[step]

  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (event) => { if (event.key === 'Escape') { event.preventDefault(); finish(false) } }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const finish = (withQuest) => {
    setOnboardingDone(true)
    onClose?.()
    if (withQuest) onPrefill?.(QUEST)
  }

  if (!figure) return null
  const last = step >= CORE.length - 1
  return (
    <div className="n-card-veil" role="presentation" onPointerDown={(event) => { if (event.target === event.currentTarget) finish(false) }}>
      <section className="n-onboard" role="dialog" aria-modal="true" aria-label="Einführung">
        <div className="n-onboard-figure">
          <img src={portraitSrc(figure.role)} alt="" width={96} height={96} />
          <h2>{figure.name}</h2>
          <p className="n-card-role">{figure.perspective} · {figure.role}</p>
          <p>
            {figure.id === 'shinon' && 'Ich plane und verteile die Arbeit. Schreib deinen Auftrag unten in normaler Sprache — ich sorge dafür, dass er ankommt.'}
            {figure.id === 'vannon' && 'Ich halte den Betrieb am Laufen: Queue, Zeiten, Kosten. Was läuft, siehst du auf der Bühne.'}
            {figure.id === 'lhytaria' && 'Ich mache die präzisen Änderungen. Nichts geht ohne Beleg durch.'}
            {figure.id === 'lillith' && 'Ich prüfe gegen. Was nicht hält, sage ich laut — mit Veto, wenn es sein muss.'}
            {figure.id === 'jenova' && 'Ich gleiche ab, was behauptet wird, mit dem, was belegt ist. Fertig heißt bei mir: belegt.'}
          </p>
        </div>
        <div className="n-onboard-bar">
          <span>{step + 1} / {CORE.length}</span>
          <div className="n-row">
            <button type="button" className="n-ghost" onClick={() => finish(false)}>Überspringen</button>
            {!last ? (
              <button type="button" className="n-primary" onClick={() => setStep(step + 1)}>Weiter</button>
            ) : (
              <button type="button" className="n-primary" ref={closeRef} onClick={() => finish(true)}>Erste Quest starten</button>
            )}
          </div>
        </div>
        {last ? <p className="n-hint">Die Quest landet im Chat-Feld. Du kannst sie dort ändern, bevor du sendest.</p> : null}
        <p className="n-hint">Name für diese Figur: {nameFor(figure.role)}</p>
      </section>
    </div>
  )
}
