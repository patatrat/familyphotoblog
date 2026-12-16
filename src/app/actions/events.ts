"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { after } from "next/server"
import { db } from "@/lib/db"
import { deleteEvent, deletePhotos } from "@/lib/delete-content"
import { HAS_JOINED } from "@/lib/members"
import { requireApproved, requireAdmin } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { setEventTags } from "@/lib/tags"
import { toSlug } from "@/lib/tag-slug"
import { sendNewEventEmails } from "@/lib/email"

const MAX_TITLE_LENGTH = 200
const MAX_DESCRIPTION_LENGTH = 5000

export type EventFormState = { error?: string } | undefined

export async function createEventAction(
  prevState: EventFormState,
  formData: FormData
): Promise<EventFormState> {
  const session = await requireApproved()
  const isAdmin = session.user.role === "ADMIN"

  if (!isAdmin) {
    const settings = await getSettings()
    if (!settings.userEventsEnabled) return { error: "Event submissions are not enabled." }
  }

  const title = (formData.get("title") as string)?.trim()
  const dateStr = formData.get("date") as string
  const description = (formData.get("description") as string)?.trim() || null

  if (!title) return { error: "Title is required." }
  if (title.length > MAX_TITLE_LENGTH) {
    return { error: `Title too long (max ${MAX_TITLE_LENGTH} characters).` }
  }
  if (description && description.length > MAX_DESCRIPTION_LENGTH) {
    return { error: `Description too long (max ${MAX_DESCRIPTION_LENGTH} characters).` }
  }
  if (!dateStr) return { error: "Date is required." }

  const date = new Date(dateStr)
  if (isNaN(date.getTime())) return { error: "Invalid date." }

  const event = await db.event.create({
    data: {
      title,
      date,
      description,
      createdBy: session.user.id,
      status: isAdmin ? "DRAFT" : "PENDING",
    },
  })

  if (isAdmin) {
    redirect(`/events/${event.id}/edit`)
  } else {
    redirect("/?submitted=event")
  }
}

export async function updateEventAction(
  prevState: EventFormState,
  formData: FormData
): Promise<EventFormState> {
  const session = await requireApproved()
  const isAdmin = session.user.role === "ADMIN"

  const id = formData.get("id") as string
  const title = (formData.get("title") as string)?.trim()
  const dateStr = formData.get("date") as string
  const description = (formData.get("description") as string)?.trim() || null

  if (!title) return { error: "Title is required." }
  if (title.length > MAX_TITLE_LENGTH) {
    return { error: `Title too long (max ${MAX_TITLE_LENGTH} characters).` }
  }
  if (description && description.length > MAX_DESCRIPTION_LENGTH) {
    return { error: `Description too long (max ${MAX_DESCRIPTION_LENGTH} characters).` }
  }
  if (!dateStr) return { error: "Date is required." }

  const date = new Date(dateStr)
  if (isNaN(date.getTime())) return { error: "Invalid date." }

  if (!isAdmin) {
    const event = await db.event.findUnique({
      where: { id },
      select: { createdBy: true, status: true },
    })
    if (!event || event.createdBy !== session.user.id || event.status !== "PENDING") {
      return { error: "Not authorized to edit this event." }
    }
  }

  await db.event.update({
    where: { id },
    data: { title, date, description },
  })

  if (isAdmin) {
    const tagsRaw = (formData.get("tags") as string) ?? ""
    await setEventTags(id, tagsRaw)
  }

  revalidatePath("/")
  revalidatePath(`/events/${id}`)
  revalidatePath(`/events/${id}/edit`)
  return undefined
}

/** In-app NEW_EVENT notifications for everyone who has joined, except the publisher. */
async function notifyNewEvent(eventId: string, publisherId: string): Promise<void> {
  const users = await db.user.findMany({
    where: { ...HAS_JOINED, NOT: { id: publisherId } },
    select: { id: true },
  })
  await db.notification.createMany({
    data: users.map((u) => ({
      userId: u.id,
      type: "NEW_EVENT" as const,
      actorId: publisherId,
      eventId,
    })),
    skipDuplicates: true,
  })
}

async function emailNewEvent(
  event: Parameters<typeof sendNewEventEmails>[0],
  publisherId: string
): Promise<void> {
  const settings = await getSettings()
  if (!settings.eventEmailsEnabled) return

  const recipients = await db.user.findMany({
    where: { ...HAS_JOINED, emailNewEvents: true, NOT: { id: publisherId } },
    select: { email: true, name: true },
  })
  await sendNewEventEmails(event, recipients)
}

export async function publishEventAction(eventId: string): Promise<void> {
  const session = await requireAdmin()

  const event = await db.event.update({
    where: { id: eventId },
    data: { status: "PUBLISHED" },
  })
  // Only matches the first time, so publishing again after a fix doesn't tell everyone twice
  const { count: firstTime } = await db.event.updateMany({
    where: { id: eventId, firstPublishedAt: null },
    data: { firstPublishedAt: new Date() },
  })

  revalidatePath("/")
  revalidatePath(`/events/${eventId}`)
  revalidatePath(`/events/${eventId}/edit`)

  if (!firstTime) return

  // after() responds immediately but keeps the function alive until these finish;
  // a bare unawaited promise can be frozen mid-send once the response has gone out
  after(async () => {
    const results = await Promise.allSettled([
      notifyNewEvent(eventId, session.user.id),
      emailNewEvent(event, session.user.id),
    ])
    for (const result of results) {
      if (result.status === "rejected") {
        console.error("[publishEvent] notification failed:", result.reason)
      }
    }
  })
}

export async function deletePhotoAction(photoId: string, eventId: string): Promise<void> {
  await requireAdmin()

  await deletePhotos([photoId])

  revalidatePath(`/events/${eventId}/edit`)
  revalidatePath(`/events/${eventId}`)
}

export async function unpublishEventAction(eventId: string): Promise<void> {
  await requireAdmin()

  await db.event.update({
    where: { id: eventId },
    data: { status: "DRAFT" },
  })

  revalidatePath("/")
  revalidatePath(`/events/${eventId}`)
  revalidatePath(`/events/${eventId}/edit`)
}

export async function deleteEventAction(eventId: string): Promise<void> {
  await requireAdmin()

  await deleteEvent(eventId)

  revalidatePath("/")
  redirect("/")
}

export async function reorderPhotosAction(
  eventId: string,
  orderedPhotoIds: string[]
): Promise<{ error?: string }> {
  await requireAdmin()

  const photos = await db.photo.findMany({
    where: { eventId, id: { in: orderedPhotoIds } },
    select: { id: true },
  })

  if (photos.length !== orderedPhotoIds.length) {
    return { error: "Some photos do not belong to this event." }
  }

  await db.$transaction(
    orderedPhotoIds.map((id, index) =>
      db.photo.update({ where: { id }, data: { sortOrder: index } })
    )
  )

  revalidatePath(`/events/${eventId}`)
  revalidatePath(`/events/${eventId}/edit`)
  return {}
}

export async function setFeaturedPhotoAction(eventId: string, photoId: string): Promise<void> {
  await requireAdmin()

  await db.event.update({
    where: { id: eventId },
    data: { featuredPhotoId: photoId },
  })

  revalidatePath("/")
  revalidatePath(`/events/${eventId}`)
  revalidatePath(`/events/${eventId}/edit`)
}

export async function addEventTagAction(
  eventId: string,
  tagName: string
): Promise<{ error?: string }> {
  await requireApproved()

  const name = tagName.trim()
  if (!name) return { error: "Tag name is required." }
  if (name.length > 50) return { error: "Tag name too long." }
  const slug = toSlug(name)
  if (!slug) return { error: "Tag name is required." }

  const event = await db.event.findUnique({
    where: { id: eventId },
    select: { status: true },
  })
  if (!event || event.status !== "PUBLISHED") return { error: "Event not found." }

  const tag = await db.tag.upsert({
    where: { slug },
    update: {},
    create: { name, slug },
  })

  await db.eventTag.upsert({
    where: { eventId_tagId: { eventId, tagId: tag.id } },
    update: {},
    create: { eventId, tagId: tag.id },
  })

  revalidatePath(`/events/${eventId}`)
  revalidatePath("/")
  return {}
}
