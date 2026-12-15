"use client"

import { useState } from "react"
import Link from "next/link"
import { approvePhotosAction, rejectPhotosAction } from "@/app/actions/admin"
import { blobProxy } from "@/lib/blob-url"
import { ActionButton } from "./action-button"

/** One person's photos waiting to go into one event, reviewed together so they get one email. */
export function PendingPhotos({
  uploaderName,
  event,
  photos,
}: {
  uploaderName: string
  event: { id: string; title: string }
  photos: { id: string; thumbnailUrl: string }[]
}) {
  const [unticked, setUnticked] = useState<string[]>([])
  const ticked = photos.map((p) => p.id).filter((id) => !unticked.includes(id))
  const count = ticked.length === 1 ? "1 photo" : `${ticked.length} photos`

  const toggle = (id: string) =>
    setUnticked((ids) => (ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]))

  return (
    <div role="group" aria-label={`${uploaderName}, ${event.title}`} className="px-4 py-3">
      <p className="text-sm text-zinc-900 dark:text-zinc-100">
        <span className="font-medium">{uploaderName}</span>
        {" → "}
        <Link href={`/events/${event.id}`} className="hover:underline text-zinc-600 dark:text-zinc-300">
          {event.title}
        </Link>
      </p>
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 my-3">
        {photos.map((photo, i) => (
          <label key={photo.id} className="relative cursor-pointer">
            <input
              type="checkbox"
              aria-label={`Photo ${i + 1}`}
              checked={!unticked.includes(photo.id)}
              onChange={() => toggle(photo.id)}
              className="peer absolute top-2 left-2 z-10 size-5 accent-emerald-600"
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={blobProxy(photo.thumbnailUrl)}
              alt=""
              loading="lazy"
              className="w-full aspect-square object-cover rounded-lg opacity-40 peer-checked:opacity-100 transition-opacity"
            />
          </label>
        ))}
      </div>
      {ticked.length > 0 ? (
        <div className="flex items-center -ml-3">
          <form action={approvePhotosAction.bind(null, ticked)}>
            <ActionButton tone="approve">Approve {count}</ActionButton>
          </form>
          <form action={rejectPhotosAction.bind(null, ticked)}>
            <ActionButton tone="danger" confirm={`Reject ${count} from ${uploaderName}? This deletes them for good.`}>
              Reject {count}
            </ActionButton>
          </form>
        </div>
      ) : (
        <p className="py-1.5 pointer-coarse:py-3 text-sm text-zinc-500 dark:text-zinc-400">
          Tick the photos to approve or reject.
        </p>
      )}
    </div>
  )
}
