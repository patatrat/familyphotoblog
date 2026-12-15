"use client"

import { useCallback, useRef, useState } from "react"

const MAX_SCALE = 4
const DOUBLE_TAP_SCALE = 2.5

type Point = { x: number; y: number }

const middle = (t: TouchList): Point =>
  t.length > 1
    ? { x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2 }
    : { x: t[0].clientX, y: t[0].clientY }
const spread = (t: TouchList) =>
  t.length > 1 ? Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) : 0

/**
 * Pinch or double tap to zoom a photo, and drag to move around it, without zooming the
 * page. Put `areaRef` on the area that listens for touches and `imgRef` on the image,
 * whose parent must clip it. Each new image starts unzoomed.
 */
export function usePinchZoom() {
  const [zoomed, setZoomed] = useState(false)
  const image = useRef<HTMLImageElement | null>(null)
  const view = useRef({ scale: 1, x: 0, y: 0 })

  const apply = useCallback((scale: number, x: number, y: number, animate = false) => {
    const img = image.current
    if (!img?.parentElement) return
    if (scale <= 1.01) {
      view.current = { scale: 1, x: 0, y: 0 }
    } else {
      // Keep the photo's edges outside the pane, or centred if it is smaller than the pane
      const pane = img.parentElement
      const limit = (pos: number, size: number, offset: number, room: number) => {
        const centre = offset + size / 2
        const half = (size * scale) / 2
        return half * 2 <= room ? 0 : Math.min(half - centre, Math.max(room - centre - half, pos))
      }
      view.current = {
        scale,
        x: limit(x, img.offsetWidth, img.offsetLeft, pane.clientWidth),
        y: limit(y, img.offsetHeight, img.offsetTop, pane.clientHeight),
      }
    }
    const v = view.current
    img.style.transition = animate ? "transform 0.2s ease" : ""
    img.style.transform = v.scale === 1 ? "" : `translate(${v.x}px, ${v.y}px) scale(${v.scale})`
    // In style, not className: a className change would drop the "loaded" class that shows the image
    img.style.zIndex = v.scale === 1 ? "" : "10"
    setZoomed(v.scale > 1)
  }, [])

  const imgRef = useCallback((img: HTMLImageElement | null) => {
    image.current = img
    if (!img?.parentElement) return
    apply(1, 0, 0)
    // Turning the phone or opening comments changes the space, so start again
    const observer = new ResizeObserver(() => apply(1, 0, 0))
    observer.observe(img.parentElement)
    return () => observer.disconnect()
  }, [apply])

  const areaRef = useCallback((area: HTMLElement | null) => {
    if (!area) return
    let start: { mid: Point; spread: number; scale: number; x: number; y: number } | null = null
    let lastTouch = -Infinity

    // If the page itself is zoomed, leave touches alone so it can be zoomed back out
    const pageZoomed = () => (window.visualViewport?.scale ?? 1) > 1.05

    const begin = (touches: TouchList) => {
      start = touches.length
        ? { mid: middle(touches), spread: spread(touches), ...view.current }
        : null
    }

    // Zoom so that whatever was under `from` ends up under `to`
    const zoomTo = (scale: number, from: Point, to: Point, animate = false) => {
      const img = image.current
      if (!img?.parentElement || !start) return
      const pane = img.parentElement.getBoundingClientRect()
      const cx = pane.left + img.offsetLeft + img.offsetWidth / 2
      const cy = pane.top + img.offsetTop + img.offsetHeight / 2
      const ratio = scale / start.scale
      apply(
        scale,
        to.x - cx - (from.x - cx - start.x) * ratio,
        to.y - cy - (from.y - cy - start.y) * ratio,
        animate
      )
    }

    function onTouchStart(e: TouchEvent) {
      lastTouch = e.timeStamp
      if (pageZoomed()) { start = null; return }
      begin(e.touches)
      if (e.touches.length > 1) e.preventDefault()
    }

    function onTouchMove(e: TouchEvent) {
      if (!start) return
      const mid = middle(e.touches)
      if (e.touches.length > 1 && start.spread) {
        e.preventDefault()
        const scale = start.scale * (spread(e.touches) / start.spread)
        zoomTo(Math.min(MAX_SCALE, Math.max(1, scale)), start.mid, mid)
      } else if (view.current.scale > 1) {
        e.preventDefault()
        zoomTo(view.current.scale, start.mid, mid)
      }
    }

    // Lifting one finger of two carries on as a drag
    const onTouchEnd = (e: TouchEvent) => begin(e.touches)
    const onTouchCancel = () => { start = null }

    // Safari doesn't report the second tap as a touch, only as a double click
    function onDoubleClick(e: MouseEvent) {
      if (e.target !== image.current || e.timeStamp - lastTouch > 1000 || pageZoomed()) return
      const at = { x: e.clientX, y: e.clientY }
      start = { mid: at, spread: 0, ...view.current }
      zoomTo(view.current.scale > 1 ? 1 : DOUBLE_TAP_SCALE, at, at, true)
      start = null
    }

    // React's own touch listeners are passive, so they can't stop the page zooming
    area.addEventListener("touchstart", onTouchStart, { passive: false })
    area.addEventListener("touchmove", onTouchMove, { passive: false })
    area.addEventListener("touchend", onTouchEnd)
    area.addEventListener("touchcancel", onTouchCancel)
    area.addEventListener("dblclick", onDoubleClick)
    return () => {
      area.removeEventListener("touchstart", onTouchStart)
      area.removeEventListener("touchmove", onTouchMove)
      area.removeEventListener("touchend", onTouchEnd)
      area.removeEventListener("touchcancel", onTouchCancel)
      area.removeEventListener("dblclick", onDoubleClick)
    }
  }, [apply])

  return { zoomed, areaRef, imgRef }
}
