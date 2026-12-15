import { expect, it, vi } from "vitest"

const { db } = vi.hoisted(() => ({
  db: {
    tag: { upsert: vi.fn(async ({ create }) => ({ id: create.slug })) },
    eventTag: { deleteMany: vi.fn(), createMany: vi.fn() },
  },
}))
vi.mock("./db", () => ({ db }))

import { setEventTags } from "./tags"

it("saves each tag once when two spellings match", async () => {
  await setEventTags("e1", "Zoë, zoe, ️, Beach")
  expect(db.tag.upsert.mock.calls.map(([a]) => a.create)).toEqual([
    { name: "Zoë", slug: "zoe" },
    { name: "Beach", slug: "beach" },
  ])
  expect(db.eventTag.createMany).toHaveBeenCalledWith({
    data: [
      { eventId: "e1", tagId: "zoe" },
      { eventId: "e1", tagId: "beach" },
    ],
  })
})
