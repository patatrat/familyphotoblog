import { toSlug } from "@/lib/tag-slug"

/**
 * Custom events for Umami (analytics.radomski.co.nz).
 *
 * Send counts and fixed values only: never names, emails, captions, tags or comment text.
 * New events go in this list, so it stays a full record of what is sent. The one exception
 * is event titles, which are used in page addresses (see below) and to say which photo:
 * `photo` is a photoLabel(), e.g. "Beach day 2025, photo 3".
 */
type AnalyticsEvents = {
  "login-request": undefined
  "signup": undefined
  "event-create": undefined // admin, starts as a draft
  "event-submit": undefined // family member, needs approval
  "photo-view": { photo: string }
  "photo-download": { photo: string }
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
    nameEventInPayload?: typeof nameEventInPayload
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

type Payload = { url?: string; referrer?: string; title?: string }

// Event pages report their title here, so Umami shows /events/christmas-2024 and not an ID
const eventNames = new Map<string, { slug: string; title: string }>()
const namesWanted = new Map<string, () => void>()
const NAME_TIMEOUT_MS = 3000

/** The year keeps events that share a title apart, e.g. a birthday every year. */
const titleWithYear = (title: string, year: number) =>
  title.includes(String(year)) ? title : `${title} ${year}`

/** Names a photo by its place in the event, which changes if photos are reordered or removed. */
export function photoLabel(event: { title: string; year: number }, index: number): string {
  return `${titleWithYear(event.title, event.year)}, photo ${index + 1}`
}

export function setEventName(id: string, title: string, year: number): void {
  const slug = toSlug(titleWithYear(title, year).replace(/['’]/g, "")) // "Gran's" → "grans"
  eventNames.set(id, { slug, title })
  namesWanted.get(id)?.()
  namesWanted.delete(id)
}

const EVENT_PATH = /\/events\/(?!new\b)([^/?#]+)/
const eventIdIn = (url?: string) => url?.match(EVENT_PATH)?.[1]

function withEventName(url: string): string {
  const name = eventNames.get(eventIdIn(url) ?? "")
  return name ? url.replace(EVENT_PATH, () => `/events/${encodeURIComponent(name.slug)}`) : url
}

/**
 * Umami calls this before sending anything. It sends a page view 300 ms after a link is
 * clicked, which can be before the event has loaded, so wait briefly for the title.
 */
export async function nameEventInPayload<P extends Payload>(_type: string, payload: P): Promise<P> {
  const id = eventIdIn(payload.url)
  if (id && !eventNames.has(id)) {
    await new Promise<void>((resolve) => {
      const earlier = namesWanted.get(id)
      namesWanted.set(id, () => { earlier?.(); resolve() })
      setTimeout(resolve, NAME_TIMEOUT_MS)
    })
  }
  const name = id && eventNames.get(id)
  return {
    ...payload,
    ...(payload.url && { url: withEventName(payload.url) }),
    ...(payload.referrer && { referrer: withEventName(payload.referrer) }),
    ...(name && { title: name.title }),
  }
}
