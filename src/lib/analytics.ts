/**
 * Custom events for Umami (analytics.radomski.co.nz).
 *
 * Send IDs, counts and fixed values only: never names, emails, titles, captions,
 * tags or comment text. New events go in this list, so it stays a full record of what is sent.
 */
type AnalyticsEvents = {
  "login-request": undefined
  "signup": undefined
  "event-create": undefined // admin, starts as a draft
  "event-submit": undefined // family member, needs approval
  "photo-view": { photo: string }
  "photo-upload": { uploaded: number; duplicates: number; failed: number } // one per batch
  "reaction-add": { photo: string; emoji: string }
  "comment-add": { photo: string; mentions: number }
  "tag-add": undefined
  "notification-open": { type: string }
}

type EventArgs = {
  [K in keyof AnalyticsEvents]: undefined extends AnalyticsEvents[K]
    ? [name: K]
    : [name: K, data: AnalyticsEvents[K]]
}[keyof AnalyticsEvents]

declare global {
  interface Window {
    umami?: { track: (name: string, data?: object) => unknown }
  }
}

// Events from before the script loads, e.g. a photo opened straight from an email link.
// Capped because the script never loads for people using an ad blocker.
const MAX_WAITING = 20
let waiting: EventArgs[] = []

export function track(...args: EventArgs): void {
  if (typeof window === "undefined") return
  if (!window.umami) {
    if (waiting.length < MAX_WAITING) waiting.push(args)
    return
  }
  try {
    window.umami.track(args[0], args[1])
  } catch {
    // Analytics must never break the page
  }
}

export function sendWaitingEvents(): void {
  const events = waiting
  waiting = []
  for (const args of events) track(...args)
}

/**
 * Wrap a form action that redirects when it succeeds. Next hands the redirect to the
 * browser as an error, so that is the only moment the page learns it worked.
 */
export function trackOnRedirect<State>(
  action: (prev: State, formData: FormData) => Promise<State>,
  ...args: EventArgs
): (prev: State, formData: FormData) => Promise<State> {
  return async (prev, formData) => {
    try {
      return await action(prev, formData)
    } catch (err) {
      if (String((err as { digest?: unknown } | null)?.digest).startsWith("NEXT_REDIRECT")) {
        track(...args)
      }
      throw err
    }
  }
}
