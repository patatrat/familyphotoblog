"use client"

import { useEffect } from "react"
import Script from "next/script"
import { nameEventInPayload, sendWaitingEvents, setEventName } from "@/lib/analytics"

// Umami looks this up by name each time it sends something (data-before-send)
if (typeof window !== "undefined") window.nameEventInPayload = nameEventInPayload

export function Analytics() {
  return (
    <Script
      src="https://analytics.radomski.co.nz/script.js"
      data-website-id="c108aa3f-1b6c-4a43-9fd6-5e5229479720"
      // Only count the live site, not previews or local development
      data-domains="photos.radomski.co.nz"
      // Opening and closing a photo changes the #hash, which isn't a new page view
      data-exclude-hash="true"
      data-before-send="nameEventInPayload"
      strategy="afterInteractive"
      onLoad={sendWaitingEvents}
    />
  )
}

/** Goes on every page under /events/<id>, so analytics can show the event's title. */
export function EventName({ id, title, date }: { id: string; title: string; date: Date }) {
  const year = date.getUTCFullYear()
  useEffect(() => setEventName(id, title, year), [id, title, year])
  return null
}
