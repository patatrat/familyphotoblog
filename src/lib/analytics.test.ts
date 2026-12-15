import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { sendWaitingEvents, track, trackOnRedirect } from "./analytics"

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
