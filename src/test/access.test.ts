// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest"

// Who may do what. Every server action must be listed here: adding one without
// deciding who can call it fails the first test.
const ADMIN_ONLY = [
  "approveUserAction", "revokeUserAction", "deleteUserAction", "setRoleAction",
  "approveEventAction", "rejectEventAction", "approvePhotosAction", "rejectPhotosAction",
  "publishEventAction", "unpublishEventAction", "deleteEventAction", "deletePhotoAction",
  "reorderPhotosAction", "setFeaturedPhotoAction", "updatePhotoCaptionAction",
  "resolveRemovalAction", "deleteCommentAction", "updateSettingsAction", "inviteUsersAction",
]
const APPROVED_ONLY = [
  "createEventAction", "updateEventAction", "addEventTagAction", "addCommentAction",
  "toggleReactionAction", "requestRemovalAction", "updateAccountAction",
  "getNotificationsAction", "getUnreadCountAction", "markAllReadAction",
]
const PUBLIC = ["loginAction", "signupAction", "verifyCodeAction", "logoutAction"]

const state = vi.hoisted(() => ({
  session: null as unknown,
  calls: [] as { op: string; args: unknown }[],
  rows: {} as Record<string, unknown>,
}))

vi.mock("@/auth", () => ({ auth: async () => state.session, signIn: vi.fn(), signOut: vi.fn() }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`)
  },
}))
vi.mock("next/server", async (original) => ({ ...(await original<object>()), after: vi.fn() }))
vi.mock("@vercel/blob", () => ({ get: vi.fn(), put: vi.fn(), del: vi.fn() }))
vi.mock("@/lib/email", () => ({
  sendApprovedEmail: vi.fn(), sendDecisionEmail: vi.fn(), sendInviteEmails: vi.fn(), sendMentionEmail: vi.fn(), sendNewEventEmails: vi.fn(),
}))
// Records every database call and answers from state.rows
vi.mock("@/lib/db", () => ({
  db: new Proxy({}, {
    get: (_, model: string) =>
      new Proxy({}, {
        get: (_, method: string) => async (args: unknown) => {
          const op = `${model}.${method}`
          state.calls.push({ op, args })
          return state.rows[op] ?? null
        },
      }),
  }),
}))

type Action = (...args: unknown[]) => Promise<unknown>
const modules = import.meta.glob<Record<string, Action>>("../app/actions/*.ts", { eager: true })
const actions: Record<string, Action> = Object.assign({}, ...Object.values(modules))

const as = (role: string, approved = true, id = "me") => ({ user: { id, role, approved, name: "Me" } })
const writes = () =>
  state.calls.map((c) => c.op).filter((op) => !/\.(find|count)/.test(op))

beforeEach(() => {
  state.session = null
  state.calls = []
  state.rows = {}
})

it("lists every server action under exactly one access level", () => {
  expect([...ADMIN_ONLY, ...APPROVED_ONLY, ...PUBLIC].sort()).toEqual(Object.keys(actions).sort())
})

describe("server actions turn people away before touching the database", () => {
  const denied = async (name: string, session: unknown, destination: string) => {
    state.session = session
    await expect(actions[name](new FormData(), new FormData())).rejects.toThrow(`REDIRECT ${destination}`)
    expect(state.calls).toEqual([])
  }

  it.each([...ADMIN_ONLY, ...APPROVED_ONLY])("%s: logged out", (name) => denied(name, null, "/login"))
  it.each([...ADMIN_ONLY, ...APPROVED_ONLY])("%s: unapproved", (name) =>
    denied(name, as("USER", false), "/pending"))
  it.each(ADMIN_ONLY)("%s: regular user", (name) => denied(name, as("USER"), "/"))
  it.each(ADMIN_ONLY)("%s: moderator", (name) => denied(name, as("MODERATOR"), "/"))
  it.each(ADMIN_ONLY)("%s: revoked admin", (name) => denied(name, as("ADMIN", false), "/pending"))
})

describe("approved users can't reach beyond their own or published content", () => {
  beforeEach(() => {
    state.session = as("USER")
  })

  const eventForm = () => {
    const form = new FormData()
    form.set("id", "e1")
    form.set("title", "Title")
    form.set("date", "2026-12-25")
    return form
  }

  it.each([
    ["someone else's pending event", { createdBy: "other", status: "PENDING" }],
    ["their own published event", { createdBy: "me", status: "PUBLISHED" }],
    ["a missing event", null],
  ])("can't edit %s", async (_, event) => {
    state.rows["event.findUnique"] = event
    expect(await actions.updateEventAction(undefined, eventForm())).toHaveProperty("error")
    expect(writes()).toEqual([])
  })

  it("can edit their own pending event", async () => {
    state.rows["event.findUnique"] = { createdBy: "me", status: "PENDING" }
    expect(await actions.updateEventAction(undefined, eventForm())).toBeUndefined()
    expect(writes()).toEqual(["event.update"])
  })

  it("can't create events while submissions are off", async () => {
    state.rows["siteSettings.findUnique"] = { userEventsEnabled: false }
    expect(await actions.createEventAction(undefined, eventForm())).toHaveProperty("error")
    expect(writes()).toEqual([])
  })

  it.each([
    ["HIDDEN", "PUBLISHED"],
    ["PENDING", "PUBLISHED"],
    ["VISIBLE", "DRAFT"],
  ])("can't comment or react on a %s photo in a %s event", async (status, eventStatus) => {
    state.rows["photo.findUnique"] = { eventId: "e1", status, event: { status: eventStatus } }
    expect(await actions.addCommentAction("p1", "hi")).toHaveProperty("error")
    await actions.toggleReactionAction("p1", "👍")
    expect(writes()).toEqual([])
  })

  it("can't tag or request removals in unpublished events", async () => {
    state.rows["event.findUnique"] = { status: "DRAFT" }
    state.rows["photo.findUnique"] = { status: "VISIBLE", event: { status: "DRAFT" } }
    expect(await actions.addEventTagAction("e1", "tag")).toHaveProperty("error")
    expect(await actions.requestRemovalAction("p1", "why")).toHaveProperty("error")
    expect(writes()).toEqual([])
  })

  it("only reads and updates their own account and notifications", async () => {
    await actions.getNotificationsAction()
    await actions.getUnreadCountAction()
    await actions.markAllReadAction()
    await actions.updateAccountAction(new FormData())
    expect(state.calls).toHaveLength(4)
    for (const { args } of state.calls) {
      const { where } = args as { where: { userId?: string; id?: string } }
      expect(where.userId ?? where.id).toBe("me")
    }
  })
})

it("rejecting only ever deletes what is still pending", async () => {
  state.session = as("ADMIN")
  state.rows["photo.findMany"] = []
  await actions.rejectPhotosAction(["p1"])
  await actions.rejectEventAction("e1")
  expect(state.calls.map((c) => c.args)).toEqual([
    expect.objectContaining({ where: { id: { in: ["p1"] }, status: "PENDING" } }),
    expect.objectContaining({ where: { id: "e1", status: "PENDING" } }),
  ])
})

describe("photo proxy", () => {
  const get = async () => {
    const { GET } = await import("@/app/api/blob/route")
    const { NextRequest } = await import("next/server")
    return (await GET(new NextRequest("http://localhost/api/blob?url=https://x/y.webp"))).status
  }
  const photo = (status: string) => ({ status, event: { status: "PUBLISHED", createdBy: "other" } })

  it.each([
    ["logged out", null, 401],
    ["unapproved", as("USER", false), 403],
    ["revoked admin", as("ADMIN", false), 403],
  ])("%s is refused before any lookup", async (_, session, status) => {
    state.session = session
    expect(await get()).toBe(status)
    expect(state.calls).toEqual([])
  })

  it("never fetches hidden photos, or URLs that aren't ours, for a regular user", async () => {
    const { get: fetchBlob } = await import("@vercel/blob")
    state.session = as("USER")
    state.rows["photo.findFirst"] = photo("HIDDEN")
    expect(await get()).toBe(404)
    state.rows = {}
    expect(await get()).toBe(404)
    expect(fetchBlob).not.toHaveBeenCalled()
  })
})

describe("photo upload", () => {
  const post = async () => {
    const { POST } = await import("@/app/api/events/[id]/upload/route")
    const { NextRequest } = await import("next/server")
    const req = new NextRequest("http://localhost/api/events/e1/upload", { method: "POST" })
    return (await POST(req, { params: Promise.resolve({ id: "e1" }) })).status
  }

  it.each([
    ["logged out", null],
    ["unapproved", as("USER", false)],
    ["revoked admin", as("ADMIN", false)],
  ])("%s is refused before any lookup", async (_, session) => {
    state.session = session
    expect(await post()).toBe(401)
    expect(state.calls).toEqual([])
  })

  it("is refused for regular users when uploads are off or the event isn't published", async () => {
    state.session = as("USER")
    state.rows["siteSettings.findUnique"] = { userPhotosEnabled: false }
    expect(await post()).toBe(403)
    state.rows = {
      "siteSettings.findUnique": { userPhotosEnabled: true },
      "event.findUnique": { status: "DRAFT" },
    }
    expect(await post()).toBe(404)
    expect(writes()).toEqual([])
  })
})
