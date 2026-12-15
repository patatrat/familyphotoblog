import { describe, expect, it } from "vitest"
import { toSlug } from "./tag-slug"

describe("toSlug", () => {
  it.each([
    ["Christmas", "christmas"],
    ["  Big  head! ", "big-head"],
    ["2016", "2016"],
    ["Māori", "maori"],
    ["Māori", "maori"], // same word, accent stored as a separate character
    ["Whānau & Friends", "whanau-friends"],
    ["สงกรานต์", "สงกรานต์"],
    ["🎉", "🎉"],
    ["️", ""],
    ["   ", ""],
  ])("%j → %j", (name, slug) => {
    expect(toSlug(name)).toBe(slug)
  })

  it("keeps different emoji apart, and matches both styles of the same one", () => {
    expect(toSlug("🎉")).not.toBe(toSlug("🎂"))
    expect(toSlug("❤️")).not.toBe(toSlug("☀️"))
    expect(toSlug("❤️")).toBe(toSlug("❤"))
  })
})
