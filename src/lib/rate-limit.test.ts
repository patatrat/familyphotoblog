import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

type Row = { id: string; identifier: string; createdAt: Date }
const { rows, state } = vi.hoisted(() => ({ rows: [] as Row[], state: { ip: "10.0.0.1" } }))

vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": state.ip }) }))
vi.mock("./db", () => ({
  db: {
    magicLinkRequest: {
      create: async ({ data }: { data: { identifier: string } }) => {
        const row = { id: crypto.randomUUID(), createdAt: new Date(), ...data }
        rows.push(row)
        return row
      },
      count: async ({ where }: { where: { identifier: string; createdAt: { gte: Date } } }) =>
        rows.filter((r) => r.identifier === where.identifier && r.createdAt >= where.createdAt.gte).length,
      deleteMany: async ({ where }: { where: { id?: string; createdAt?: { lt: Date } } }) => {
        const keep = rows.filter((r) => (where.id ? r.id !== where.id : r.createdAt >= where.createdAt!.lt))
        rows.splice(0, rows.length, ...keep)
      },
    },
  },
}))

import {
  allowMagicLinkSend, checkRateLimit, forgetAttempt, startCodeAttempt, startPassphraseAttempt,
} from "./rate-limit"

const times = <T>(n: number, action: (i: number) => Promise<T>) => Promise.all(Array.from({ length: n }, (_, i) => action(i)))
const minutesPass = (minutes: number) => vi.setSystemTime(Date.now() + minutes * 60 * 1000)

beforeEach(() => {
  rows.length = 0
  state.ip = "10.0.0.1"
  vi.useFakeTimers({ toFake: ["Date"] })
})
afterEach(() => { vi.useRealTimers() })

describe("allowMagicLinkSend", () => {
  it("allows 5 sends per address, then blocks without recording the blocked attempt", async () => {
    for (let i = 0; i < 5; i++) expect(await allowMagicLinkSend("a@example.com")).toBe(true)
    expect(await allowMagicLinkSend("a@example.com")).toBe(false)
    expect(rows).toHaveLength(5)
    expect(await allowMagicLinkSend("b@example.com")).toBe(true)
  })

  it("never allows more than 5 concurrent sends", async () => {
    const results = await times(20, () => allowMagicLinkSend("a@example.com"))
    expect(results.filter(Boolean).length).toBeLessThanOrEqual(5)
  })
})

describe("checkRateLimit", () => {
  const attempt = (i: number) => checkRateLimit(`${i}@example.com`)

  it("allows 10 attempts per IP address, then more after 15 minutes", async () => {
    for (let i = 0; i < 10; i++) expect(await attempt(i)).toEqual({ limited: false })
    expect(await attempt(10)).toMatchObject({ limited: true, message: expect.stringContaining("network") })
    expect(rows.some((r) => r.identifier.includes("10@example.com"))).toBe(false)
    state.ip = "10.0.0.2"
    expect(await attempt(10)).toEqual({ limited: false })
    state.ip = "10.0.0.1"
    minutesPass(16)
    expect(await attempt(11)).toEqual({ limited: false })
  })

  it("never allows more than 10 at once from one IP address", async () => {
    const results = await times(60, attempt)
    expect(results.filter((r) => !r.limited).length).toBeLessThanOrEqual(10)
  })

  it("limits one email address across IP addresses", async () => {
    for (let i = 0; i < 6; i++) {
      state.ip = `10.0.1.${i}`
      expect((await checkRateLimit("a@example.com")).limited).toBe(i === 5)
    }
  })
})

describe("startCodeAttempt", () => {
  it("allows 5 wrong codes every 15 minutes, and 20 a day", async () => {
    let allowed = 0
    for (let quarterHour = 0; quarterHour < 20; quarterHour++) {
      for (let i = 0; i < 10; i++) if (await startCodeAttempt("a@example.com")) allowed++
      if (quarterHour === 0) expect(allowed).toBe(5)
      await checkRateLimit("b@example.com") // its cleanup mustn't forget them early
      minutesPass(16)
    }
    expect(allowed).toBe(20)
    minutesPass(24 * 60)
    expect(await startCodeAttempt("a@example.com")).toBeTruthy()
  })
})

describe("startPassphraseAttempt", () => {
  it("allows 100 wrong passphrases a day in total, not counting right ones", async () => {
    for (let i = 0; i < 200; i++) await forgetAttempt((await startPassphraseAttempt())!)
    for (let i = 0; i < 100; i++) expect(await startPassphraseAttempt()).toBeTruthy()
    expect(await startPassphraseAttempt()).toBeNull()
    minutesPass(24 * 60 + 1)
    expect(await startPassphraseAttempt()).toBeTruthy()
  })
})
