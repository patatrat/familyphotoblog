import { del } from "@vercel/blob"
import { db } from "./db"

// Database rows go first, all or nothing, then the image files. If the database step fails
// nothing has changed; if the file step fails the worst case is unused files in storage,
// never a photo pointing at a missing image.

/** Permanently delete photos with their comments, reactions, removal requests and image files. */
export async function deletePhotos(photoIds: string[]): Promise<void> {
  const photos = await findPhotoFiles({ id: { in: photoIds } })
  await db.$transaction(photoDeletes(photos.map((p) => p.id)))
  await deletePhotoFiles(photos)
}

/** Permanently delete an event with its tags and all of its photos. */
export async function deleteEvent(eventId: string): Promise<void> {
  const photos = await findPhotoFiles({ eventId })
  await db.$transaction([
    ...photoDeletes(photos.map((p) => p.id)),
    db.eventTag.deleteMany({ where: { eventId } }),
    db.event.deleteMany({ where: { id: eventId } }),
  ])
  await deletePhotoFiles(photos)
}

/** Best effort: a failure is logged, since the files are no longer referenced by anything. */
export async function deleteFiles(urls: string[]): Promise<void> {
  if (urls.length === 0) return
  try {
    await del(urls)
  } catch (err) {
    console.error(`[delete] failed to delete ${urls.length} file(s) from storage:`, urls, err)
  }
}

type PhotoFiles = { blobUrl: string | null; thumbnailUrl: string; midSizeUrl: string }

function findPhotoFiles(where: { eventId: string } | { id: { in: string[] } }) {
  return db.photo.findMany({
    where,
    select: { id: true, blobUrl: true, thumbnailUrl: true, midSizeUrl: true },
  })
}

// Child rows first: these relations have no cascade
function photoDeletes(ids: string[]) {
  return [
    db.reaction.deleteMany({ where: { photoId: { in: ids } } }),
    db.comment.deleteMany({ where: { photoId: { in: ids } } }),
    db.removalRequest.deleteMany({ where: { photoId: { in: ids } } }),
    db.photo.deleteMany({ where: { id: { in: ids } } }),
  ]
}

function deletePhotoFiles(photos: PhotoFiles[]) {
  return deleteFiles(
    photos
      .flatMap((p) => [p.blobUrl, p.thumbnailUrl, p.midSizeUrl])
      .filter((url): url is string => url !== null)
  )
}
