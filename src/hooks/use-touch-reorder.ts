"use client"

import { useCallback, useEffect, useRef, useState } from "react"

const HOLD_MS = 300 // press this long on an item to pick it up
const HOLD_SLOP = 10 // px of movement that means scrolling rather than holding
const EDGE = 90 // px from the top or bottom of the screen where dragging scrolls the page
const SCROLL_STEP = 12

/**
 * Drag to reorder by touch, which HTML drag events don't support. Put `listRef` on the
 * list, `data-reorder-index={i}` on each item and `data-reorder-handle` on an optional
 * handle, which picks the item up without waiting. `ghostRef` goes on a fixed element,
 * shown while `drag` is set, that follows the finger.
 *
 * Items must not be `draggable` for touch: the browser's own drag also starts on a long
 * press, and takes over.
 */
export function useTouchReorder(onMove: (from: number, to: number) => void) {
  const [drag, setDrag] = useState<{ from: number; over: number } | null>(null)
  const ghost = useRef<HTMLElement | null>(null)
  const point = useRef({ x: 0, y: 0 })
  const latestOnMove = useRef(onMove)
  useEffect(() => { latestOnMove.current = onMove }, [onMove])

  const placeGhost = useCallback(() => {
    const { x, y } = point.current
    if (ghost.current) {
      ghost.current.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`
    }
  }, [])

  const ghostRef = useCallback((el: HTMLElement | null) => {
    ghost.current = el
    placeGhost()
  }, [placeGhost])

  const listRef = useCallback((list: HTMLElement | null) => {
    if (!list) return
    let active: { from: number; over: number } | null = null
    let hold: ReturnType<typeof setTimeout> | undefined
    let frame = 0

    const itemAt = (el: Element | null | undefined) =>
      el?.closest<HTMLElement>("[data-reorder-index]") ?? null

    function updateTarget() {
      if (!active) return
      const item = itemAt(document.elementFromPoint(point.current.x, point.current.y))
      const over = item ? Number(item.dataset.reorderIndex) : active.over
      if (over !== active.over) {
        active.over = over
        setDrag({ ...active })
      }
    }

    function scrollNearEdge() {
      const { y } = point.current
      const step = y < EDGE ? -SCROLL_STEP : y > window.innerHeight - EDGE ? SCROLL_STEP : 0
      if (step) {
        window.scrollBy(0, step)
        updateTarget()
      }
      frame = requestAnimationFrame(scrollNearEdge)
    }

    function pickUp(index: number) {
      active = { from: index, over: index }
      setDrag({ ...active })
      frame = requestAnimationFrame(scrollNearEdge)
    }

    function stop() {
      clearTimeout(hold)
      hold = undefined
      cancelAnimationFrame(frame)
      const ended = active
      active = null
      if (ended) setDrag(null)
      return ended
    }

    function onTouchStart(e: TouchEvent) {
      if (e.touches.length > 1) { stop(); return }
      const target = e.target as Element
      const item = itemAt(target)
      if (!item) return
      const index = Number(item.dataset.reorderIndex)
      point.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }
      if (target.closest("[data-reorder-handle]")) {
        e.preventDefault()
        pickUp(index)
      } else if (!target.closest("button, input")) {
        hold = setTimeout(() => pickUp(index), HOLD_MS)
      }
    }

    function onTouchMove(e: TouchEvent) {
      const { clientX: x, clientY: y } = e.touches[0]
      if (!active) {
        if (Math.hypot(x - point.current.x, y - point.current.y) > HOLD_SLOP) clearTimeout(hold)
        return
      }
      e.preventDefault() // or the page scrolls instead
      point.current = { x, y }
      placeGhost()
      updateTarget()
    }

    function onTouchEnd(e: TouchEvent) {
      const ended = stop()
      if (!ended) return
      e.preventDefault()
      if (ended.over !== ended.from) latestOnMove.current(ended.from, ended.over)
    }

    const onTouchCancel = () => { stop() }
    // Android opens a menu on a long press, which would end the drag
    const onContextMenu = (e: Event) => { if (active) e.preventDefault() }

    // React's own touch listeners are passive, so they can't stop the page scrolling
    list.addEventListener("touchstart", onTouchStart, { passive: false })
    list.addEventListener("touchmove", onTouchMove, { passive: false })
    list.addEventListener("touchend", onTouchEnd)
    list.addEventListener("touchcancel", onTouchCancel)
    list.addEventListener("contextmenu", onContextMenu)
    return () => {
      stop()
      list.removeEventListener("touchstart", onTouchStart)
      list.removeEventListener("touchmove", onTouchMove)
      list.removeEventListener("touchend", onTouchEnd)
      list.removeEventListener("touchcancel", onTouchCancel)
      list.removeEventListener("contextmenu", onContextMenu)
    }
  }, [placeGhost])

  return { drag, listRef, ghostRef }
}
