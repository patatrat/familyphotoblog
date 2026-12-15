"use client"

import { useActionState, useCallback, useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import {
  updateEventAction,
  publishEventAction,
  unpublishEventAction,
  deleteEventAction,
  deletePhotoAction,
  setFeaturedPhotoAction,
  reorderPhotosAction,
} from "@/app/actions/events"
import { updatePhotoCaptionAction } from "@/app/actions/photos"
import { blobProxy } from "@/lib/blob-url"
import { usePhotoUpload } from "@/hooks/use-photo-upload"
import { useTouchReorder } from "@/hooks/use-touch-reorder"
import Link from "next/link"

type Photo = { id: string; thumbnailUrl: string; caption: string | null }

type EventData = {
  id: string
  title: string
  date: string
  description: string
  tags: string
  status: "DRAFT" | "PENDING" | "PUBLISHED"
  photos: Photo[]
  featuredPhotoId: string | null
}

export function EventEditForm({ event }: { event: EventData }) {
  const router = useRouter()
  const [state, action, pending] = useActionState(updateEventAction, undefined)
  const [photos, setPhotos] = useState<Photo[]>(event.photos)
  const [featuredPhotoId, setFeaturedPhotoId] = useState<string | null>(event.featuredPhotoId)
  const [saved, setSaved] = useState(false)
  const submitted = useRef(false)
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [dragOver, setDragOver] = useState<number | null>(null)
  const [reorderSaving, setReorderSaving] = useState(false)
  const [reorderFailed, setReorderFailed] = useState(false)

  const { handleUpload, cancel, isUploading, progress, errors: uploadErrors, skipped } = usePhotoUpload(
    event.id,
    (photo) =>
      setPhotos((prev) => [
        ...prev,
        { id: photo.photoId, thumbnailUrl: photo.thumbnailUrl, caption: null },
      ])
  )

  useEffect(() => {
    if (submitted.current && !pending && !state?.error) {
       
      setSaved(true)
    }
  }, [pending, state])
  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault()
      if (e.dataTransfer.files.length > 0) {
        handleUpload(e.dataTransfer.files)
      }
    },
    [handleUpload]
  )

  const handleFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      if (e.target.files && e.target.files.length > 0) {
        handleUpload(e.target.files)
      }
    },
    [handleUpload]
  )

  const handleDelete = useCallback(
    async (photoId: string) => {
      if (!confirm("Delete this photo?")) return
      await deletePhotoAction(photoId, event.id)
      setPhotos((prev) => prev.filter((p) => p.id !== photoId))
      if (featuredPhotoId === photoId) setFeaturedPhotoId(null)
    },
    [event.id, featuredPhotoId]
  )

  const handleSetFeatured = useCallback(
    async (photoId: string) => {
      await setFeaturedPhotoAction(event.id, photoId)
      setFeaturedPhotoId(photoId)
    },
    [event.id]
  )

  const handlePhotoDragStart = useCallback((i: number) => {
    setDragIndex(i)
  }, [])

  const handlePhotoDragOver = useCallback((e: React.DragEvent, i: number) => {
    e.preventDefault()
    setDragOver(i)
  }, [])

  const handlePhotoDragEnd = useCallback(() => {
    setDragIndex(null)
    setDragOver(null)
  }, [])

  const movePhoto = useCallback(
    async (from: number, to: number) => {
      const reordered = [...photos]
      const [moved] = reordered.splice(from, 1)
      reordered.splice(to, 0, moved)
      setPhotos(reordered)
      setReorderSaving(true)
      setReorderFailed(false)
      try {
        const result = await reorderPhotosAction(event.id, reordered.map((p) => p.id))
        setReorderFailed(!!result.error)
      } catch {
        setReorderFailed(true)
      }
      setReorderSaving(false)
    },
    [photos, event.id]
  )

  const { drag: touchDrag, listRef, ghostRef } = useTouchReorder(movePhoto)
  const [hasMouse, setHasMouse] = useState(false)

  const handlePhotoDrop = useCallback(
    async (e: React.DragEvent, i: number) => {
      e.preventDefault()
      setDragOver(null)
      if (dragIndex === null || dragIndex === i) {
        setDragIndex(null)
        return
      }
      setDragIndex(null)
      await movePhoto(dragIndex, i)
    },
    [dragIndex, movePhoto]
  )

  const handlePublish = useCallback(async () => {
    if (!confirm("Publish this event? It will be visible to all family members.")) return
    await publishEventAction(event.id)
  }, [event.id])

  const handleUnpublish = useCallback(async () => {
    if (!confirm("Unpublish this event? It will no longer be visible to family members.")) return
    await unpublishEventAction(event.id)
  }, [event.id])

  const handleDeleteEvent = useCallback(async () => {
    if (!confirm(`Permanently delete "${event.title}" and all its photos? This cannot be undone.`)) return
    await deleteEventAction(event.id)
    router.push("/")
  }, [event.id, event.title, router])

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950">
      <header className="border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
        <div className="max-w-5xl mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Link
              href="/"
              className="text-sm text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-50 transition-colors"
            >
              ← Home
            </Link>
            <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
              {event.status === "DRAFT" ? "Edit draft" : "Edit event"}
            </h1>
            {event.status === "PUBLISHED" && (
              <span className="text-xs bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 rounded">
                Published
              </span>
            )}
          </div>
          {event.status === "PUBLISHED" && (
            <Link
              href={`/events/${event.id}`}
              className="text-sm text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-50 transition-colors"
            >
              View →
            </Link>
          )}
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-10 space-y-10">
        {/* Details form */}
        <section>
          <h2 className="text-sm font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-widest mb-4">
            Details
          </h2>
          <form
            action={(fd) => {
              setSaved(false)
              submitted.current = true
              action(fd)
            }}
            className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 p-6 space-y-5 max-w-lg"
          >
            <input type="hidden" name="id" value={event.id} />

            {state?.error && (
              <p className="text-sm text-red-600 dark:text-red-400">{state.error}</p>
            )}
            {saved && (
              <p className="text-sm text-emerald-600 dark:text-emerald-400">Saved.</p>
            )}

            <div>
              <label
                htmlFor="title"
                className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1"
              >
                Title
              </label>
              <input
                id="title"
                name="title"
                type="text"
                required
                defaultValue={event.title}
                className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-50 focus:outline-none focus:ring-2 focus:ring-zinc-500"
              />
            </div>

            <div>
              <label
                htmlFor="date"
                className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1"
              >
                Date
              </label>
              <input
                id="date"
                name="date"
                type="date"
                required
                defaultValue={event.date}
                className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-50 focus:outline-none focus:ring-2 focus:ring-zinc-500"
              />
            </div>

            <div>
              <label
                htmlFor="description"
                className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1"
              >
                Description{" "}
                <span className="text-zinc-400 font-normal">(optional)</span>
              </label>
              <textarea
                id="description"
                name="description"
                rows={3}
                defaultValue={event.description}
                className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-50 focus:outline-none focus:ring-2 focus:ring-zinc-500 resize-none"
              />
            </div>

            <div>
              <label
                htmlFor="tags"
                className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1"
              >
                Tags{" "}
                <span className="text-zinc-400 font-normal">(comma-separated, optional)</span>
              </label>
              <input
                id="tags"
                name="tags"
                type="text"
                defaultValue={event.tags}
                placeholder="Christmas, Family, Auckland"
                className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-50 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-500"
              />
            </div>

            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={pending}
                className="px-4 py-2 rounded-lg bg-zinc-900 dark:bg-zinc-50 text-white dark:text-zinc-900 text-sm font-medium hover:bg-zinc-700 dark:hover:bg-zinc-200 transition-colors disabled:opacity-50"
              >
                {pending ? "Saving…" : "Save details"}
              </button>

              {event.status === "DRAFT" && (
                <button
                  type="button"
                  onClick={handlePublish}
                  className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 transition-colors"
                >
                  Publish
                </button>
              )}

              {event.status === "PUBLISHED" && (
                <button
                  type="button"
                  onClick={handleUnpublish}
                  className="px-4 py-2 rounded-lg border border-zinc-300 dark:border-zinc-600 text-zinc-700 dark:text-zinc-300 text-sm font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                >
                  Unpublish
                </button>
              )}
            </div>
          </form>
        </section>

        {/* Photo upload */}
        <section>
          <h2 className="text-sm font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-widest mb-4">
            Photos
          </h2>

          {/* Drop zone */}
          <div
            onDrop={handleDrop}
            onDragOver={(e) => e.preventDefault()}
            onClick={!isUploading ? () => fileInputRef.current?.click() : undefined}
            className={`border-2 border-dashed border-zinc-300 dark:border-zinc-700 rounded-xl p-10 text-center transition-colors mb-3 ${isUploading ? "cursor-default" : "cursor-pointer hover:border-zinc-400 dark:hover:border-zinc-500"}`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,.heic,.heif"
              multiple
              className="hidden"
              onChange={handleFileChange}
            />
            {isUploading ? (
              <p className="text-zinc-500 dark:text-zinc-400">
                {progress
                  ? `Uploading ${progress.done} of ${progress.total}…`
                  : "Uploading…"}
              </p>
            ) : (
              <>
                <p className="text-zinc-500 dark:text-zinc-400 text-sm">
                  Add photos
                  <span className="pointer-coarse:hidden">: drop them here or click to browse</span>
                </p>
                <p className="text-zinc-400 dark:text-zinc-500 text-xs mt-1">
                  Location data is removed automatically
                </p>
              </>
            )}
          </div>

          {isUploading && (
            <div className="mb-4">
              <button
                type="button"
                onClick={cancel}
                className="text-xs text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 underline"
              >
                Cancel upload
              </button>
            </div>
          )}

          {skipped > 0 && (
            <p className="text-sm text-zinc-500 dark:text-zinc-400 mb-4">
              {skipped} already uploaded, skipped.
            </p>
          )}

          {uploadErrors.length > 0 && (
            <div className="text-sm text-red-600 dark:text-red-400 mb-4">
            <p>{uploadErrors.length} failed:</p>
            <ul className="list-disc pl-5">
              {uploadErrors.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          </div>
          )}

          {photos.length > 0 && (
            <>
              <div className="flex items-center justify-between mb-2">
                {photos.length > 1 && (
                  <p className="text-xs text-zinc-400 dark:text-zinc-500">
                    <span className="pointer-coarse:hidden">Drag to reorder</span>
                    <span className="hidden pointer-coarse:inline">
                      Hold a photo, then drag to reorder
                    </span>
                  </p>
                )}
                {reorderFailed && (
                  <p className="text-xs text-red-600 dark:text-red-400 ml-auto">
                    Couldn&apos;t save the new order. Reload the page and try again.
                  </p>
                )}
                {reorderSaving && (
                  <p className="text-xs text-zinc-400 dark:text-zinc-500 ml-auto">
                    Saving order…
                  </p>
                )}
              </div>

              {touchDrag && (
                <div
                  ref={ghostRef}
                  aria-hidden="true"
                  className="fixed top-0 left-0 z-50 w-28 h-28 rounded-lg bg-cover bg-center shadow-2xl ring-2 ring-white pointer-events-none"
                  style={{ backgroundImage: `url("${blobProxy(photos[touchDrag.from].thumbnailUrl)}")` }}
                />
              )}

              <div
                ref={listRef}
                onPointerOver={(e) => setHasMouse(e.pointerType === "mouse")}
                className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3"
              >
                {photos.map((photo, i) => {
                  const isCover = photo.id === featuredPhotoId
                  const isDragging = dragIndex === i || touchDrag?.from === i
                  const isTarget =
                    (dragOver === i && dragIndex !== null && dragIndex !== i) ||
                    (touchDrag?.over === i && touchDrag.from !== i)
                  return (
                    <div
                      key={photo.id}
                      data-reorder-index={i}
                      draggable={hasMouse}
                      onDragStart={() => handlePhotoDragStart(i)}
                      onDragOver={(e) => handlePhotoDragOver(e, i)}
                      onDrop={(e) => handlePhotoDrop(e, i)}
                      onDragEnd={handlePhotoDragEnd}
                      className={`group flex flex-col cursor-grab active:cursor-grabbing rounded-lg overflow-hidden border border-zinc-200 dark:border-zinc-700 transition-opacity ${
                        isDragging ? "opacity-40" : "opacity-100"
                      } ${isTarget ? "ring-2 ring-blue-500" : ""}`}
                    >
                      {/* Thumbnail */}
                      <div className="relative aspect-square select-none [-webkit-touch-callout:none]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={blobProxy(photo.thumbnailUrl)}
                          alt={photo.caption ?? "Photo"}
                          loading="lazy"
                          className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                          draggable={false}
                        />

                        {/* Picks the photo up straight away. Elsewhere on it, press and hold */}
                        {photos.length > 1 && (
                          <div
                            data-reorder-handle
                            aria-hidden="true"
                            className="hidden pointer-coarse:flex absolute top-1 left-1 z-10 w-10 h-10 items-center justify-center rounded-full bg-black/60 text-white text-lg touch-none"
                          >
                            ⠿
                          </div>
                        )}

                        {/* Cover badge */}
                        {isCover && (
                          <span className="absolute bottom-1 left-1 text-xs bg-amber-500 text-white px-1.5 py-0.5 rounded font-medium pointer-events-none">
                            Cover
                          </span>
                        )}

                        {/* Hover controls */}
                        <div className="absolute inset-0 hidden group-hover:flex pointer-coarse:flex flex-col items-end justify-between p-1 bg-black/10 pointer-coarse:bg-transparent">
                          <button
                            type="button"
                            onClick={() => handleDelete(photo.id)}
                            className="w-6 h-6 pointer-coarse:w-10 pointer-coarse:h-10 pointer-coarse:text-lg rounded-full bg-black/60 text-white text-xs flex items-center justify-center hover:bg-red-600 transition-colors"
                            aria-label="Delete photo"
                          >
                            ×
                          </button>
                          {!isCover && (
                            <button
                              type="button"
                              onClick={() => handleSetFeatured(photo.id)}
                              className="text-xs bg-black/60 text-white px-1.5 py-0.5 pointer-coarse:px-3 pointer-coarse:py-2.5 rounded hover:bg-amber-500 transition-colors"
                            >
                              Set cover
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Caption input */}
                      <input
                        type="text"
                        defaultValue={photo.caption ?? ""}
                        placeholder="Add caption…"
                        maxLength={200}
                        onMouseDown={(e) => e.stopPropagation()}
                        onBlur={(e) => {
                          const val = e.target.value
                          if (val !== (photo.caption ?? "")) {
                            updatePhotoCaptionAction(photo.id, val)
                          }
                        }}
                        className="px-2 py-1.5 text-xs border-t border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 placeholder-zinc-400 focus:outline-none focus:ring-1 focus:ring-inset focus:ring-zinc-400 dark:focus:ring-zinc-500 w-full cursor-text"
                      />
                    </div>
                  )
                })}
              </div>
            </>
          )}
        </section>

        {/* Danger zone */}
        <section>
          <h2 className="text-sm font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-widest mb-4">
            Danger zone
          </h2>
          <div className="bg-white dark:bg-zinc-900 rounded-xl border border-red-200 dark:border-red-900/50 p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-zinc-900 dark:text-zinc-50">Delete this event</p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Permanently removes the event and all its photos. Cannot be undone.
                </p>
              </div>
              <button
                type="button"
                onClick={handleDeleteEvent}
                className="px-4 py-2 rounded-lg bg-red-600 text-white text-sm font-medium hover:bg-red-700 transition-colors shrink-0 ml-6"
              >
                Delete event
              </button>
            </div>
          </div>
        </section>
      </main>
    </div>
  )
}
