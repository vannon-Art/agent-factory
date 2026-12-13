import { useRef, useSyncExternalStore } from 'react'
import { shallowEqual } from '/ui/store-selectors.js'

export function useStoreSelector(store, selector, equalityFn = shallowEqual) {
  const cacheRef = useRef({ initialized: false, value: undefined })

  const getSnapshot = () => {
    const next = selector(store.getState())
    if (cacheRef.current.initialized && equalityFn(cacheRef.current.value, next)) {
      return cacheRef.current.value
    }
    cacheRef.current = { initialized: true, value: next }
    return next
  }

  return useSyncExternalStore(store.subscribe, getSnapshot, getSnapshot)
}
