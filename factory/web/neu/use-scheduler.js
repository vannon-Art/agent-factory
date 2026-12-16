// React-Anschluss für den UI-Scheduler. Der Scheduler wird genau einmal je
// Oberfläche angelegt; React liest seinen Snapshot über useSyncExternalStore.
// Renders entstehen nur bei Ereignis- oder Ablaufgrenzen, nie pro Frame.
import { useEffect, useRef, useSyncExternalStore } from 'react'
import { createUiScheduler } from '/ui/scheduler.js'

export function useScheduler({ reduced = false, lowPower = false } = {}) {
  const ref = useRef(null)
  if (!ref.current) ref.current = createUiScheduler()
  const scheduler = ref.current

  useEffect(() => {
    scheduler.setEnvironment({ reduced, lowPower })
  }, [scheduler, reduced, lowPower])

  useEffect(() => () => scheduler.dispose(), [scheduler])

  const snapshot = useSyncExternalStore(
    (notify) => scheduler.subscribe(notify),
    () => scheduler.getSnapshot(),
    () => scheduler.getSnapshot(),
  )
  return { scheduler, animations: snapshot.active }
}
