import { describe, expect, it } from "vitest"
import { canViewPhoto } from "./photo-access"

const photo = (status: string, eventStatus: string) => ({
  status,
  event: { status: eventStatus, createdBy: "creator" },
})
const user = { id: "someone", role: "USER" }

describe("canViewPhoto", () => {
  it("lets any user see visible photos on published events", () => {
    expect(canViewPhoto(user, photo("VISIBLE", "PUBLISHED"))).toBe(true)
  })

  it.each(["HIDDEN", "PENDING"])("blocks %s photos for non-admins, including the creator", (status) => {
    expect(canViewPhoto(user, photo(status, "PUBLISHED"))).toBe(false)
    expect(canViewPhoto({ id: "creator", role: "USER" }, photo(status, "PUBLISHED"))).toBe(false)
  })

  it.each(["DRAFT", "PENDING"])("limits %s events to their creator", (eventStatus) => {
    expect(canViewPhoto(user, photo("VISIBLE", eventStatus))).toBe(false)
    expect(canViewPhoto({ id: "creator", role: "USER" }, photo("VISIBLE", eventStatus))).toBe(true)
  })

  it("lets admins see everything", () => {
    expect(canViewPhoto({ id: "a", role: "ADMIN" }, photo("HIDDEN", "DRAFT"))).toBe(true)
  })
})
