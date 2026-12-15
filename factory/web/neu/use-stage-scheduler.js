// Verdrahtung zwischen echter Runtime-Wahrheit und dem einen UI-Scheduler.
// Leitet aus Status, Progression, Level und Chat-Zeilen nur echte Änderungen
// ab (events.mjs), übergibt sie dem Scheduler und gleicht laufende Zustände
// ab. Komponenten timern keine Ereignisse selbst. Ton und Haptik folgen dem
// selben Ereignis wie die Animation, nie allein.
import { useCallback, useEffect, useRef } from 'react'
import { createFeed, deriveEvents, messageEvents, agentStates, fusionEvent } from './events.mjs'
import { useScheduler } from './use-scheduler.js'
import { playSound } from './sound.mjs'
import { vibrate } from './settings.mjs'

export function useStageScheduler({
  status = null,
  jobs = null,
  progression = null,
  messages = null,
  level = null,
  reduced = false,
  lowPower = false,
  settings = null,
}) {
  const { scheduler, animations } = useScheduler({ reduced, lowPower })
  const feed = useRef(null)
  if (!feed.current) feed.current = createFeed()

  useEffect(() => {
    const events = [
      ...deriveEvents(feed.current, { jobs, progression, level }),
      ...messageEvents(feed.current, messages),
    ]
    if (events.length) {
      const accepted = scheduler.ingest(events)
      if (accepted.length) {
        for (const event of events) {
          if (event.kind) playSound(event.kind, { enabled: Boolean(settings?.sound), reduced })
          vibrate(event.kind || event.class, settings)
        }
      }
    }
    scheduler.reconcile(agentStates(status))
  }, [scheduler, jobs, progression, level, messages, status, reduced, settings])

  // Fusion: die direkte API-Antwort ist ein echtes Ereignis. Die stabile ID
  // ist dieselbe wie die des Progression-Impulses, damit der Scheduler die
  // Fusion nicht zweimal spielt.
  const pushFusion = useCallback((payload) => {
    const event = fusionEvent(payload?.result, { role: payload?.role })
    if (!event) return false
    const accepted = scheduler.ingest(event)
    if (!accepted.length) return false
    playSound(event.kind, { enabled: Boolean(settings?.sound), reduced })
    vibrate(event.kind, settings)
    return true
  }, [scheduler, settings, reduced])

  return { scheduler, animations, pushFusion }
}
