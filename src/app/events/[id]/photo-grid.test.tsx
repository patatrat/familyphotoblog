import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"

vi.mock("@/app/actions/photos", () => ({ requestRemovalAction: vi.fn() }))
vi.mock("@/app/actions/interactions", () => ({
  addCommentAction: vi.fn(),
  deleteCommentAction: vi.fn(),
  toggleReactionAction: vi.fn(),
}))

import { PhotoGrid } from "./photo-grid"

const photos = ["a", "b", "c"].map((id) => ({
  id,
  thumbnailUrl: `https://x/${id}-thumb`,
  midSizeUrl: `https://x/${id}-mid`,
  caption: null,
  uploaderName: "Someone",
  comments: [],
  reactions: [],
}))

const renderAt = (hash: string) => {
  window.history.replaceState(null, "", `/events/e1${hash}`)
  render(<PhotoGrid event={{ title: "Beach day", year: 2025 }} photos={photos} currentUserId="u" isAdmin={false} users={[]} />)
}

beforeEach(() => { Element.prototype.scrollIntoView = vi.fn() })
afterEach(cleanup)

it("opens the photo named in the link", () => {
  renderAt("#photo-b")
  expect(screen.getByText("2 / 3")).toBeTruthy()
})

it("clears the link when the photo is closed", () => {
  renderAt("#photo-b")
  fireEvent.click(screen.getByLabelText("Close"))
  expect(screen.queryByText("2 / 3")).toBeNull()
  expect(window.location.hash).toBe("")
  expect(window.location.pathname).toBe("/events/e1")
})

it.each(["", "#photo-gone", "#other"])("shows only the grid for %j", (hash) => {
  renderAt(hash)
  expect(screen.queryByLabelText("Close")).toBeNull()
})
