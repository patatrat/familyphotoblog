import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { nameEventInPayload, photoLabel, sendWaitingEvents, setEventName, track, trackOnRedirect } from "./analytics"

const send = vi.fn()
beforeEach(() => { send.mockReset(); window.umami = { track: send } })
afterEach(() => { delete window.umami })

it("holds events until the script loads, then sends each once", () => {
  delete window.umami
  track("photo-view", { photo: "p1" })
  window.umami = { track: send }
  sendWaitingEvents()
  sendWaitingEvents()
  expect(send.mock.calls).toEqual([["photo-view", { photo: "p1" }]])
})

it("never throws into the page", () => {
  send.mockImplementation(() => { throw new Error("broken") })
  expect(() => track("tag-add")).not.toThrow()
})

it("counts a form only when it succeeds, and still redirects", async () => {
  const form = new FormData()
  const redirect = Object.assign(new Error(), { digest: "NEXT_REDIRECT;push;/;307;" })

  const invalid = trackOnRedirect(async () => ({ error: "Title is required." }), "event-create")
  await expect(invalid({ error: "" }, form)).resolves.toEqual({ error: "Title is required." })
  const broken = trackOnRedirect(async (): Promise<undefined> => { throw new Error("server down") }, "event-create")
  await expect(broken(undefined, form)).rejects.toThrow("server down")
  expect(send).not.toHaveBeenCalled()

  const worked = trackOnRedirect(async (): Promise<undefined> => { throw redirect }, "event-create")
  await expect(worked(undefined, form)).rejects.toBe(redirect)
  expect(send.mock.calls).toEqual([["event-create", undefined]])
})

it("shows event titles instead of IDs, even when the page view comes first", async () => {
  const early = nameEventInPayload("event", { url: "https://x.nz/events/id1?a=1", referrer: "/" })
  setEventName("id1", "Gran's Birthday", 2023)
  expect(await early).toEqual({
    url: "https://x.nz/events/grans-birthday-2023?a=1",
    referrer: "/",
    title: "Gran's Birthday",
  })

  setEventName("id2", "Christmas 2024", 2024)
  expect(await nameEventInPayload("event", { url: "/events/id2/edit", referrer: "/events/id1" })).toEqual({
    url: "/events/christmas-2024/edit",
    referrer: "/events/grans-birthday-2023",
    title: "Christmas 2024",
  })
})

it("names photos by event, year and position", () => {
  expect(photoLabel({ title: "Beach day", year: 2025 }, 2)).toBe("Beach day 2025, photo 3")
  expect(photoLabel({ title: "Christmas 2024", year: 2024 }, 0)).toBe("Christmas 2024, photo 1")
})

it("leaves other pages alone, and still sends if the title never arrives", async () => {
  expect(await nameEventInPayload("event", { url: "/events/new" })).toEqual({ url: "/events/new" })
  vi.useFakeTimers()
  const missing = nameEventInPayload("event", { url: "/events/gone" })
  await vi.runAllTimersAsync()
  vi.useRealTimers()
  expect(await missing).toEqual({ url: "/events/gone" })
})
