import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { computeVisibleWindow } from '/ui/store-selectors.js'

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

const DEFAULT_LOCK_THRESHOLD_PX = 10

export function VirtualList({
  items = [],
  itemHeight = 44,
  threshold = 40,
  overscan = 4,
  id,
  className = '',
  ariaLive,
  role,
  empty = null,
  header = null,
  renderItem,
  getKey,
  preserveScrollOnPrepend = false,
  resetKey = '',
  scrollToTopSeq = 0,
  onScrollLockChange,
  onPrependedWhileLocked,
}) {
  const containerRef = useRef(null)
  const scrollTopRef = useRef(0)
  const lockedRef = useRef(false)
  const prevFirstKeyRef = useRef(null)
  const prevResetKeyRef = useRef(resetKey)
  const prevJumpSeqRef = useRef(scrollToTopSeq)

  const [scrollTop, setScrollTop] = useState(0)
  const [viewportHeight, setViewportHeight] = useState(320)

  const keyOf = (item, idx) => (getKey ? getKey(item, idx) : (item?.id ?? idx))

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const measure = () => {
      const h = Number(el.clientHeight || 0)
      if (h > 0) setViewportHeight(h)
    }
    measure()
    if (typeof ResizeObserver === 'function') {
      const obs = new ResizeObserver(measure)
      obs.observe(el)
      return () => obs.disconnect()
    }
    return undefined
  }, [])

  useIsomorphicLayoutEffect(() => {
    const el = containerRef.current
    if (!el) return

    if (prevResetKeyRef.current !== resetKey || prevJumpSeqRef.current !== scrollToTopSeq) {
      prevResetKeyRef.current = resetKey
      prevJumpSeqRef.current = scrollToTopSeq
      el.scrollTop = 0
      scrollTopRef.current = 0
      setScrollTop(0)
      if (lockedRef.current) {
        lockedRef.current = false
        onScrollLockChange?.(false)
      }
      prevFirstKeyRef.current = items.length ? keyOf(items[0], 0) : null
      return
    }

    const firstKey = items.length ? keyOf(items[0], 0) : null
    if (
      preserveScrollOnPrepend &&
      lockedRef.current &&
      prevFirstKeyRef.current !== null &&
      firstKey !== null &&
      firstKey !== prevFirstKeyRef.current
    ) {
      const shiftIdx = items.findIndex((it, idx) => keyOf(it, idx) === prevFirstKeyRef.current)
      if (shiftIdx > 0) {
        const deltaPx = shiftIdx * itemHeight
        const nextTop = (scrollTopRef.current || el.scrollTop || 0) + deltaPx
        el.scrollTop = nextTop
        scrollTopRef.current = nextTop
        setScrollTop(nextTop)
        onPrependedWhileLocked?.(shiftIdx)
      }
    }
    prevFirstKeyRef.current = firstKey
  }, [items, itemHeight, preserveScrollOnPrepend, resetKey, scrollToTopSeq])

  const win = computeVisibleWindow({
    itemCount: items.length,
    itemHeight,
    scrollTop,
    viewportHeight,
    overscan,
    threshold,
  })

  const visibleItems = items.slice(win.startIndex, win.endIndex)

  return (
    <div
      ref={containerRef}
      id={id}
      className={className}
      aria-live={ariaLive}
      role={role}
      data-virtualized={win.virtualized ? '1' : '0'}
      data-total-items={items.length}
      onScroll={(e) => {
        const nextTop = e.currentTarget.scrollTop || 0
        scrollTopRef.current = nextTop
        if (items.length > threshold || scrollTop !== 0) {
          setScrollTop(nextTop)
        }
        if (preserveScrollOnPrepend) {
          const nextLocked = nextTop > DEFAULT_LOCK_THRESHOLD_PX
          if (nextLocked !== lockedRef.current) {
            lockedRef.current = nextLocked
            onScrollLockChange?.(nextLocked)
          }
        }
      }}
    >
      {header}
      {items.length === 0 ? empty : (
        <>
          {win.topPx > 0 ? <div className="virt-spacer" style={{ height: `${win.topPx}px` }} aria-hidden="true" /> : null}
          {visibleItems.map((item, offset) => {
            const idx = win.startIndex + offset
            const key = getKey ? getKey(item, idx) : idx
            return <React.Fragment key={key}>{renderItem(item, idx)}</React.Fragment>
          })}
          {win.bottomPx > 0 ? <div className="virt-spacer" style={{ height: `${win.bottomPx}px` }} aria-hidden="true" /> : null}
        </>
      )}
    </div>
  )
}

