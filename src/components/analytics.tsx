"use client"

import Script from "next/script"
import { sendWaitingEvents } from "@/lib/analytics"

export function Analytics() {
  return (
    <Script
      src="https://analytics.radomski.co.nz/script.js"
      data-website-id="c108aa3f-1b6c-4a43-9fd6-5e5229479720"
      // Only count the live site, not previews or local development
      data-domains="photos.radomski.co.nz"
      // Opening and closing a photo changes the #hash, which isn't a new page view
      data-exclude-hash="true"
      strategy="afterInteractive"
      onLoad={sendWaitingEvents}
    />
  )
}
