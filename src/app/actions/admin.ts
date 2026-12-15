"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { after } from "next/server"
import { db } from "@/lib/db"
import { deleteEvent, deletePhotos } from "@/lib/delete-content"
import { sendApprovedEmail, sendDecisionEmail } from "@/lib/email"
import { requireAdmin } from "@/lib/session"

export async function approveUserAction(formData: FormData) {
  await requireAdmin()
  const userId = formData.get("userId") as string

  // Only matches while they're unapproved, so a double click can't send two emails
  const { count } = await db.user.updateMany({
    where: { id: userId, approved: false },
    data: { approved: true },
  })
  revalidatePath("/admin")
  if (count === 0) return

  const user = await db.user.findUnique({
    where: { id: userId },
    select: { email: true, name: true },
  })
  if (user) after(() => sendApprovedEmail(user))
}

export async function revokeUserAction(formData: FormData) {
  await requireAdmin()
  const userId = formData.get("userId") as string

  await db.user.update({ where: { id: userId }, data: { approved: false } })

  // Delete all sessions for this user so they're kicked out
  await db.session.deleteMany({ where: { userId } })

  revalidatePath("/admin")
}

export async function deleteUserAction(formData: FormData) {
  await requireAdmin()
  const userId = formData.get("userId") as string

  // Photo.uploadedBy and Event.createdBy have no onDelete rule, so deleting a
  // user who owns content fails with a FK error — surface it instead
  const [photoCount, eventCount] = await Promise.all([
    db.photo.count({ where: { uploadedBy: userId } }),
    db.event.count({ where: { createdBy: userId } }),
  ])
  if (photoCount > 0 || eventCount > 0) {
    redirect("/admin?error=user-has-content")
  }

  // Their interaction rows also block the delete (no cascade on these relations)
  // Sessions, accounts, notifications cascade via Prisma schema onDelete: Cascade
  await db.$transaction([
    db.reaction.deleteMany({ where: { userId } }),
    db.comment.deleteMany({ where: { userId } }),
    db.user.delete({ where: { id: userId } }),
  ])

  revalidatePath("/admin")
}

export async function setRoleAction(formData: FormData) {
  await requireAdmin()
  const userId = formData.get("userId") as string
  const role = formData.get("role") as "USER" | "MODERATOR" | "ADMIN"

  if (!["USER", "MODERATOR", "ADMIN"].includes(role)) return

  await db.user.update({ where: { id: userId }, data: { role } })
  revalidatePath("/admin")
}

// ─── Pending events and photos ────────────────────────────────────────────────
// These only touch what is still pending, so a double click can't send two emails or
// delete something that has already been approved.

export async function approveEventAction(eventId: string): Promise<void> {
  const session = await requireAdmin()
  const event = await findPendingEvent(eventId)
  const { count } = await db.event.updateMany({
    where: { id: eventId, status: "PENDING" },
    data: { status: "DRAFT" },
  })
  revalidatePath("/admin")
  revalidatePath("/")
  if (event && count > 0) emailDecision(event.creator, session, { approved: true, event })
}

export async function rejectEventAction(eventId: string): Promise<void> {
  const session = await requireAdmin()
  const event = await findPendingEvent(eventId)
  if (event) await deleteEvent(eventId)
  revalidatePath("/admin")
  revalidatePath("/")
  if (event) emailDecision(event.creator, session, { approved: false, event })
}

export async function approvePhotosAction(photoIds: string[]): Promise<void> {
  const session = await requireAdmin()
  const batches = await findPendingPhotos(photoIds)
  for (const { ids, uploader, event } of batches) {
    const { count } = await db.photo.updateMany({
      where: { id: { in: ids }, status: "PENDING" },
      data: { status: "VISIBLE" },
    })
    revalidatePath(`/events/${event.id}`)
    if (count > 0) emailDecision(uploader, session, { approved: true, event, photoCount: count })
  }
  revalidatePath("/admin")
}

export async function rejectPhotosAction(photoIds: string[]): Promise<void> {
  const session = await requireAdmin()
  const batches = await findPendingPhotos(photoIds)
  for (const { ids, uploader, event } of batches) {
    await deletePhotos(ids)
    revalidatePath(`/events/${event.id}`)
    emailDecision(uploader, session, { approved: false, event, photoCount: ids.length })
  }
  revalidatePath("/admin")
}

const person = { select: { id: true, name: true, email: true, approved: true } }
type Person = { id: string; name: string; email: string; approved: boolean }

function findPendingEvent(eventId: string) {
  return db.event.findFirst({
    where: { id: eventId, status: "PENDING" },
    select: { id: true, title: true, creator: person },
  })
}

/** The photos that are still pending, grouped by who added them and to which event. */
async function findPendingPhotos(photoIds: string[]) {
  const photos = await db.photo.findMany({
    where: { id: { in: photoIds }, status: "PENDING" },
    select: { id: true, uploader: person, event: { select: { id: true, title: true } } },
  })
  const batches = new Map<string, { ids: string[]; uploader: Person; event: { id: string; title: string } }>()
  for (const { id, uploader, event } of photos) {
    const key = `${uploader.id} ${event.id}`
    const batch = batches.get(key) ?? { ids: [], uploader, event }
    batch.ids.push(id)
    batches.set(key, batch)
  }
  return [...batches.values()]
}

function emailDecision(
  to: Person,
  admin: { user: { id: string; name?: string | null } },
  decision: Omit<Parameters<typeof sendDecisionEmail>[1], "adminName">
) {
  // Not to someone whose access was revoked, or an admin deciding on their own
  if (!to.approved || to.id === admin.user.id) return
  after(() => sendDecisionEmail(to, { ...decision, adminName: admin.user.name ?? "an admin" }))
}
