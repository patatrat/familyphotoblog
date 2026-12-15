import { beforeEach, describe, expect, it, vi } from "vitest"

const { rows } = vi.hoisted(() => ({ rows: [] as { id: string; identifier: string }[] }))

vi.mock("next/headers", () => ({ headers: vi.fn() }))
vi.mock("./db", () => ({
  db: {
    magicLinkRequest: {
      create: async ({ data }: { data: { identifier: string } }) => {
        const row = { id: crypto.randomUUID(), ...data }
        rows.push(row)
        return row
      },
      count: async ({ where }: { where: { identifier: string } }) =>
        rows.filter((r) => r.identifier === where.identifier).length,
      deleteMany: async ({ where }: { where: { id: string } }) => {
        rows.splice(rows.findIndex((r) => r.id === where.id), 1)
      },
    },
  },
}))

import { allowMagicLinkSend } from "./rate-limit"

describe("allowMagicLinkSend", () => {
  beforeEach(() => { rows.length = 0 })

  it("allows 5 sends per address, then blocks without recording the blocked attempt", async () => {
    for (let i = 0; i < 5; i++) expect(await allowMagicLinkSend("a@example.com")).toBe(true)
    expect(await allowMagicLinkSend("a@example.com")).toBe(false)
    expect(rows).toHaveLength(5)
    expect(await allowMagicLinkSend("b@example.com")).toBe(true)
  })

  it("never allows more than 5 concurrent sends", async () => {
    const results = await Promise.all(Array.from({ length: 20 }, () => allowMagicLinkSend("a@example.com")))
    expect(results.filter(Boolean).length).toBeLessThanOrEqual(5)
  })
})
