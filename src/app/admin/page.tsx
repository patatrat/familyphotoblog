import { requireAdmin } from "@/lib/session"
import { db } from "@/lib/db"
import { Nav } from "@/components/nav"
import {
  approveUserAction,
  revokeUserAction,
  deleteUserAction,
  approveEventAction,
  rejectEventAction,
  approvePhotoAction,
  rejectPhotoAction,
} from "@/app/actions/admin"
import { resolveRemovalAction } from "@/app/actions/photos"
import { getSettings } from "@/lib/settings"
import { blobProxy } from "@/lib/blob-url"
import { ActionButton } from "./action-button"
import { RoleSelect } from "./role-select"
import Link from "next/link"

const userRow =
  "grid-cols-[1fr_auto] sm:grid-cols-[1fr_1.5fr_8rem_5rem_10rem] gap-x-4 items-center px-4"

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>
}) {
  const { error } = await searchParams
  const session = await requireAdmin()
  const settings = await getSettings()

  const pendingEvents = await db.event.findMany({
    where: { status: "PENDING" },
    orderBy: { createdAt: "asc" },
    include: { creator: { select: { name: true } } },
  })

  const pendingPhotos = await db.photo.findMany({
    where: { status: "PENDING" },
    orderBy: { createdAt: "asc" },
    include: {
      event: { select: { id: true, title: true } },
      uploader: { select: { name: true } },
    },
  })

  const removalRequests = await db.removalRequest.findMany({
    where: { status: "PENDING" },
    orderBy: { createdAt: "asc" },
    include: {
      photo: { select: { thumbnailUrl: true, eventId: true } },
    },
  })

  const requesterIds = [...new Set(removalRequests.map((r) => r.requestedBy))]
  const requesters = await db.user.findMany({
    where: { id: { in: requesterIds } },
    select: { id: true, name: true },
  })
  const requesterMap = Object.fromEntries(requesters.map((u) => [u.id, u.name]))
  const requestsWithNames = removalRequests.map((r) => ({
    ...r,
    requesterName: requesterMap[r.requestedBy] ?? "Unknown",
  }))

  const users = await db.user.findMany({
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      approved: true,
      emailVerified: true,
      createdAt: true,
    },
  })

  const pending = users.filter((u) => !u.approved)
  const approved = users.filter((u) => u.approved)

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950">
      <Nav session={session} />

      <main className="max-w-5xl mx-auto px-4 py-10 space-y-10">

        {error === "user-has-content" && (
          <div className="px-4 py-3 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-sm text-red-700 dark:text-red-300">
            That user has uploaded photos or created events, so their account can&apos;t be
            deleted. Revoke their access instead, or delete their content first.
          </div>
        )}

        {/* Pending approval queue */}
        {settings.approvalRequired && pending.length > 0 && (
          <section>
            <h2 className="text-sm font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-widest mb-4">
              Pending approval ({pending.length})
            </h2>
            <div className="bg-white dark:bg-zinc-900 rounded-xl border border-amber-200 dark:border-amber-900 overflow-hidden">
              <table className="w-full text-sm">
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {pending.map((user) => (
                    <tr key={user.id}>
                      <td className="px-4 py-3 text-zinc-900 dark:text-zinc-100 font-medium">
                        {user.name}
                      </td>
                      <td className="px-4 py-3 text-zinc-500 dark:text-zinc-400 hidden sm:table-cell">
                        {user.email}
                      </td>
                      <td className="px-4 py-3 text-zinc-400 dark:text-zinc-500 text-xs hidden md:table-cell">
                        {new Date(user.createdAt).toLocaleDateString("en-NZ")}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end -mr-3">
                          <form action={approveUserAction}>
                            <input type="hidden" name="userId" value={user.id} />
                            <ActionButton tone="approve">Approve</ActionButton>
                          </form>
                          <form action={deleteUserAction}>
                            <input type="hidden" name="userId" value={user.id} />
                            <ActionButton tone="danger" confirm={`Delete ${user.name}'s account? This cannot be undone.`}>Delete</ActionButton>
                          </form>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Pending events queue (AD5) */}
        {pendingEvents.length > 0 && (
          <section>
            <h2 className="text-sm font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-widest mb-4">
              Pending events ({pendingEvents.length})
            </h2>
            <div className="bg-white dark:bg-zinc-900 rounded-xl border border-amber-200 dark:border-amber-900 overflow-hidden">
              <table className="w-full text-sm">
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {pendingEvents.map((event) => (
                    <tr key={event.id}>
                      <td className="px-4 py-3 text-zinc-900 dark:text-zinc-100 font-medium">
                        {event.title}
                      </td>
                      <td className="px-4 py-3 text-zinc-500 dark:text-zinc-400 hidden sm:table-cell">
                        {event.creator.name}
                      </td>
                      <td className="px-4 py-3 text-zinc-400 dark:text-zinc-500 text-xs hidden md:table-cell">
                        {new Date(event.date).toLocaleDateString("en-NZ")}
                      </td>
                      <td className="px-4 py-3 text-zinc-400 dark:text-zinc-500 text-xs hidden md:table-cell">
                        Submitted {new Date(event.createdAt).toLocaleDateString("en-NZ")}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end -mr-3">
                          <form action={approveEventAction.bind(null, event.id)}>
                            <ActionButton tone="approve">Approve</ActionButton>
                          </form>
                          <form action={rejectEventAction.bind(null, event.id)}>
                            <ActionButton tone="danger" confirm={`Reject "${event.title}"? It will be deleted.`}>Reject</ActionButton>
                          </form>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Pending photos queue (AD6) */}
        {pendingPhotos.length > 0 && (
          <section>
            <h2 className="text-sm font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-widest mb-4">
              Pending photos ({pendingPhotos.length})
            </h2>
            <div className="bg-white dark:bg-zinc-900 rounded-xl border border-amber-200 dark:border-amber-900 divide-y divide-zinc-100 dark:divide-zinc-800 overflow-hidden">
              {pendingPhotos.map((photo) => (
                <div key={photo.id} className="flex items-center gap-4 px-4 py-3">
                  <Link href={`/events/${photo.event.id}`} className="shrink-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={blobProxy(photo.thumbnailUrl)}
                      alt="Pending photo"
                      className="w-16 h-16 object-cover rounded-lg"
                    />
                  </Link>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-zinc-900 dark:text-zinc-100">
                      <span className="font-medium">{photo.uploader.name}</span>
                      {" → "}
                      <Link
                        href={`/events/${photo.event.id}`}
                        className="hover:underline text-zinc-600 dark:text-zinc-300"
                      >
                        {photo.event.title}
                      </Link>
                    </p>
                    <p className="text-xs text-zinc-400 dark:text-zinc-500 mt-0.5">
                      {new Date(photo.createdAt).toLocaleDateString("en-NZ")}
                    </p>
                  </div>
                  <div className="flex items-center shrink-0 -mr-3 max-sm:flex-col">
                    <form action={approvePhotoAction.bind(null, photo.id)}>
                      <ActionButton tone="approve">Approve</ActionButton>
                    </form>
                    <form action={rejectPhotoAction.bind(null, photo.id)}>
                      <ActionButton tone="danger" confirm="Reject this photo? It will be deleted.">Reject</ActionButton>
                    </form>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Photo removal queue */}
        {requestsWithNames.length > 0 && (
          <section>
            <h2 className="text-sm font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-widest mb-4">
              Photo removal requests ({requestsWithNames.length})
            </h2>
            <div className="bg-white dark:bg-zinc-900 rounded-xl border border-red-200 dark:border-red-900 divide-y divide-zinc-100 dark:divide-zinc-800 overflow-hidden">
              {requestsWithNames.map((r) => (
                <div key={r.id} className="flex items-center gap-4 px-4 py-3">
                  {/* Thumbnail */}
                  <Link href={`/events/${r.photo.eventId}`} className="shrink-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={blobProxy(r.photo.thumbnailUrl)}
                      alt="Reported photo"
                      className="w-16 h-16 object-cover rounded-lg"
                    />
                  </Link>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-zinc-900 dark:text-zinc-100">
                      Reported by <span className="font-medium">{r.requesterName}</span>
                    </p>
                    {r.reason && (
                      <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
                        &ldquo;{r.reason}&rdquo;
                      </p>
                    )}
                    <p className="text-xs text-zinc-400 dark:text-zinc-500 mt-0.5">
                      {new Date(r.createdAt).toLocaleDateString("en-NZ")}
                    </p>
                  </div>
                  <div className="flex items-center shrink-0 -mr-3 max-sm:flex-col">
                    <form action={resolveRemovalAction.bind(null, r.id, "restore")}>
                      <ActionButton tone="approve">Restore</ActionButton>
                    </form>
                    <form action={resolveRemovalAction.bind(null, r.id, "delete")}>
                      <ActionButton tone="danger" confirm="Delete this photo permanently? This cannot be undone.">Delete</ActionButton>
                    </form>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* All users */}
        <section>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-widest">
              Users ({approved.length} approved{pending.length > 0 ? `, ${pending.length} pending` : ""})
            </h2>
            <div className="flex items-center gap-4">
              <Link
                href="/admin/invite"
                className="text-sm text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-50 transition-colors"
              >
                Invite people
              </Link>
              <Link
                href="/admin/settings"
                className="text-sm text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-50 transition-colors"
              >
                Settings →
              </Link>
            </div>
          </div>

          {/* On a phone each user takes three lines: name and status, email, then role and actions */}
          <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-100 dark:divide-zinc-800 text-sm">
            <div className={`${userRow} hidden sm:grid py-3 font-medium text-zinc-500 dark:text-zinc-400`}>
              <span>Name</span>
              <span>Email</span>
              <span>Role</span>
              <span>Status</span>
            </div>
            {users.map((user) => (
              <div key={user.id} className={`${userRow} grid py-2`}>
                <span className="min-w-0 break-words font-medium sm:font-normal text-zinc-900 dark:text-zinc-100">
                  {user.name}
                </span>
                <span className="order-3 col-span-2 sm:order-none sm:col-span-1 min-w-0 truncate text-zinc-500 dark:text-zinc-400">
                  {user.email}
                </span>
                <div className="order-4 sm:order-none">
                  {user.id === session.user.id ? (
                    <span className="text-zinc-500 dark:text-zinc-400">{user.role}</span>
                  ) : (
                    <RoleSelect userId={user.id} role={user.role} />
                  )}
                </div>
                <span
                  className={`order-2 text-right sm:order-none sm:text-left ${
                    user.approved && user.emailVerified ? "text-emerald-600 dark:text-emerald-400" : "text-amber-500"
                  }`}
                >
                  {!user.approved ? "Pending" : user.emailVerified ? "Approved" : "Not joined"}
                </span>
                <div className="order-5 sm:order-none flex items-center justify-end -mr-3">
                  {user.id !== session.user.id && (
                    <>
                      {user.approved ? (
                        <form action={revokeUserAction}>
                          <input type="hidden" name="userId" value={user.id} />
                          <ActionButton tone="warn" confirm={`Revoke access for ${user.name}? They will be signed out.`}>
                            Revoke
                          </ActionButton>
                        </form>
                      ) : (
                        <form action={approveUserAction}>
                          <input type="hidden" name="userId" value={user.id} />
                          <ActionButton tone="approve">Approve</ActionButton>
                        </form>
                      )}
                      <form action={deleteUserAction}>
                        <input type="hidden" name="userId" value={user.id} />
                        <ActionButton tone="danger" confirm={`Delete ${user.name}'s account? This cannot be undone.`}>
                          Delete
                        </ActionButton>
                      </form>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  )
}
