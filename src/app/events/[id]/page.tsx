import { requireApproved } from "@/lib/session"
import { HAS_JOINED } from "@/lib/members"
import { getSettings } from "@/lib/settings"
import { db } from "@/lib/db"
import { EventName } from "@/components/analytics"
import { Nav } from "@/components/nav"
import { PhotoGrid } from "./photo-grid"
import { PendingEventEditForm } from "./pending-event-edit-form"
import { TagSuggestion } from "./tag-suggestion"
import { UserPhotoUpload } from "@/components/user-photo-upload"
import { notFound } from "next/navigation"
import Link from "next/link"
import { EMOJIS } from "@/lib/emojis"

export default async function EventPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const session = await requireApproved()
  const isAdmin = session.user.role === "ADMIN"
  const settings = await getSettings()

  const [event, members] = await Promise.all([
    db.event.findUnique({
      where: { id },
      include: {
        photos: {
          where: { status: "VISIBLE" },
          orderBy: { sortOrder: "asc" },
          include: {
            uploader: { select: { name: true } },
            comments: {
              orderBy: { createdAt: "asc" },
              include: { user: { select: { id: true, name: true } } },
            },
            reactions: { select: { emoji: true, userId: true, user: { select: { name: true } } } },
          },
        },
        creator: { select: { id: true, name: true } },
        tags: { include: { tag: true } },
      },
    }),
    db.user.findMany({
      where: HAS_JOINED,
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
  ])

  if (!event) notFound()
  const isCreator = event.createdBy === session.user.id
  if (event.status !== "PUBLISHED" && !isAdmin && !isCreator) notFound()

  const photos = event.photos.map((p) => ({
    id: p.id,
    thumbnailUrl: p.thumbnailUrl,
    midSizeUrl: p.midSizeUrl,
    caption: p.caption,
    uploaderName: p.uploader.name,
    comments: p.comments.map((c) => ({
      id: c.id,
      content: c.content,
      createdAt: c.createdAt.toISOString(),
      userId: c.user.id,
      userName: c.user.name,
    })),
    reactions: EMOJIS.map((emoji) => {
      const reactors = p.reactions.filter((r) => r.emoji === emoji)
      return {
        emoji,
        count: reactors.length,
        userReacted: reactors.some((r) => r.userId === session.user.id),
        users: reactors.map((r) => r.userId === session.user.id ? "You" : r.user.name),
      }
    }),
  }))

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950">
      <EventName id={id} title={event.title} date={event.date} />
      <Nav session={session} />

      <main className="max-w-5xl mx-auto px-4 py-10">
        <div className="mb-8">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <Link
                  href="/"
                  className="text-sm text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 transition-colors"
                >
                  Home
                </Link>
                <span className="text-zinc-300 dark:text-zinc-600">/</span>
                <span className="text-sm text-zinc-500 dark:text-zinc-400 truncate">
                  {event.title}
                </span>
              </div>
              <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-50">
                {event.title}
              </h1>
              <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
                {new Date(event.date).toLocaleDateString("en-NZ", {
                  year: "numeric",
                  month: "long",
                  day: "numeric",
                })}
                {" · "}
                {event.photos.length}{" "}
                {event.photos.length === 1 ? "photo" : "photos"}
                {event.status === "DRAFT" && (
                  <span className="ml-2 text-xs bg-zinc-200 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300 px-2 py-0.5 rounded">
                    Draft
                  </span>
                )}
              </p>
              {event.description && (
                <p className="mt-3 text-zinc-600 dark:text-zinc-300 text-sm max-w-prose">
                  {event.description}
                </p>
              )}

              {event.status === "PUBLISHED" && (
                <TagSuggestion
                  eventId={id}
                  initialTags={event.tags.map((t) => ({
                    id: t.tag.id,
                    name: t.tag.name,
                    slug: t.tag.slug,
                  }))}
                />
              )}
            </div>

            {isAdmin && (
              <Link
                href={`/events/${id}/edit`}
                className="shrink-0 text-sm px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
              >
                Edit
              </Link>
            )}
          </div>
        </div>

        {/* Pending event: show edit form + notice to creator */}
        {event.status === "PENDING" && isCreator && !isAdmin && (
          <div className="mb-8 p-4 rounded-xl border border-amber-200 dark:border-amber-800/50 bg-amber-50 dark:bg-amber-950/20 space-y-4">
            <p className="text-sm text-amber-800 dark:text-amber-300 font-medium">
              Your event is pending admin approval. You can still edit the details below.
            </p>
            <PendingEventEditForm
              event={{
                id: event.id,
                title: event.title,
                date: event.date.toISOString().split("T")[0],
                description: event.description ?? "",
              }}
            />
          </div>
        )}

        {event.status === "DRAFT" && !event.firstPublishedAt && isCreator && !isAdmin && (
          <p className="mb-8 p-4 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-900/20 text-sm font-medium text-emerald-700 dark:text-emerald-300">
            Your event has been approved. Everyone will be able to see it once an admin publishes it.
          </p>
        )}

        {event.photos.length === 0 ? (
          <p className="text-center text-zinc-400 dark:text-zinc-500 py-20">
            No photos yet.
          </p>
        ) : (
          <PhotoGrid
            event={{ title: event.title, year: event.date.getUTCFullYear() }}
            photos={photos}
            currentUserId={session.user.id}
            isAdmin={isAdmin}
            users={members}
          />
        )}

        {!isAdmin && settings.userPhotosEnabled && event.status === "PUBLISHED" && (
          <UserPhotoUpload eventId={id} />
        )}
      </main>
    </div>
  )
}
