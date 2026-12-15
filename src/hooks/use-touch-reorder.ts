"use client"

import { useEffect, useRef, useState } from "react"

const EDGE = 90 // px from the top or bottom of the screen where dragging scrolls the page
const SCROLL_STEP = 12

/**
 * Drag to reorder by touch, which HTML drag events don't support. Spread `handleProps(i)`
 * on a drag handle inside each item, and put `data-reorder-index={i}` on the item itself.
 */
export function useTouchReorder(onMove: (from: number, to: number) => void) {
  const [drag, setDrag] = useState<{ from: number; over: number } | null>(null)
  const current = useRef<{ from: number; over: number; x: number; y: number } | null>(null)
  const frame = useRef(0)

  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  function updateTarget() {
    const d = current.current
    if (!d) return
    const item = document.elementFromPoint(d.x, d.y)?.closest<HTMLElement>("[data-reorder-index]")
    const over = item ? Number(item.dataset.reorderIndex) : d.over
    if (over !== d.over) {
      d.over = over
      setDrag({ from: d.from, over })
    }
  }

  function scrollNearEdge() {
    const d = current.current
    if (!d) return
    const step = d.y < EDGE ? -SCROLL_STEP : d.y > window.innerHeight - EDGE ? SCROLL_STEP : 0
    if (step) {
      window.scrollBy(0, step)
      updateTarget()
    }
    frame.current = requestAnimationFrame(scrollNearEdge)
  }

  function stop() {
    cancelAnimationFrame(frame.current)
    const d = current.current
    current.current = null
    setDrag(null)
    return d
  }

  const handleProps = (index: number) => ({
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (current.current) return // a second finger
      e.currentTarget.setPointerCapture(e.pointerId)
      current.current = { from: index, over: index, x: e.clientX, y: e.clientY }
      setDrag({ from: index, over: index })
      frame.current = requestAnimationFrame(scrollNearEdge)
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      if (!current.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return
      current.current.x = e.clientX
      current.current.y = e.clientY
      updateTarget()
    },
    onPointerUp: (e: React.PointerEvent<HTMLElement>) => {
      if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
      const d = stop()
      if (d && d.over !== d.from) onMove(d.from, d.over)
    },
    onPointerCancel: () => { stop() },
  })

  return { drag, handleProps }
}
