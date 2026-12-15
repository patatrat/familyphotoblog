"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { photoLabel, track } from "@/lib/analytics"
import { blobProxy } from "@/lib/blob-url"
import { savePhoto } from "@/lib/save-photo"
import { usePinchZoom } from "@/hooks/use-pinch-zoom"
import { requestRemovalAction } from "@/app/actions/photos"
import {
  addCommentAction,
  deleteCommentAction,
  toggleReactionAction,
} from "@/app/actions/interactions"

type UserSummary = {
  id: string
  name: string
}

type Comment = {
  id: string
  content: string
  createdAt: string
  userId: string
  userName: string
}

type ReactionGroup = {
  emoji: string
  count: number
  userReacted: boolean
  users: string[]
}

type Photo = {
  id: string
  thumbnailUrl: string
  midSizeUrl: string
  caption: string | null
  uploaderName: string
  comments: Comment[]
  reactions: ReactionGroup[]
}

export function PhotoGrid({
  event,
  photos: initial,
  currentUserId,
  isAdmin,
  users,
}: {
  event: { title: string; year: number }
  photos: Photo[]
  currentUserId: string
  isAdmin: boolean
  users: UserSummary[]
}) {
  const [photos, setPhotos] = useState(initial)
  const [index, setIndex] = useState<number | null>(null)
  const [reporting, setReporting] = useState<string | null>(null)
  const [commentsOpen, setCommentsOpen] = useState(false) // phones only: always shown from lg up

  // Links in notifications and emails end in #photo-<id>: open that photo on arrival
  useEffect(() => {
    const id = window.location.hash.match(/^#photo-(.+)$/)?.[1]
    if (!id) return
    const i = initial.findIndex((p) => p.id === id)
    if (i === -1) return
    // The server never sees the hash, so this can't be the initial state
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIndex(i)
    setCommentsOpen(true) // these links are about a comment or reaction
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on arrival
  }, [])

  const close = useCallback(() => {
    setIndex(null)
    // Otherwise a refresh would reopen the photo
    if (window.location.hash) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search)
    }
  }, [])
  const prev = useCallback(
    () => setIndex((i) => (i !== null ? (i - 1 + photos.length) % photos.length : null)),
    [photos.length]
  )
  const next = useCallback(
    () => setIndex((i) => (i !== null ? (i + 1) % photos.length : null)),
    [photos.length]
  )

  const handleReported = useCallback((photoId: string) => {
    setPhotos((prev) => prev.filter((p) => p.id !== photoId))
    close()
    setReporting(null)
  }, [close])

  useEffect(() => {
    if (index === null) return
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === "Escape") { close(); setReporting(null) }
      if (e.key === "ArrowLeft") prev()
      if (e.key === "ArrowRight") next()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [index, close, prev, next])

  useEffect(() => {
    document.body.style.overflow = index !== null ? "hidden" : ""
    return () => { document.body.style.overflow = "" }
  }, [index])

  if (photos.length === 0) {
    return (
      <p className="text-center text-zinc-400 dark:text-zinc-500 py-20">No photos yet.</p>
    )
  }

  return (
    <>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
        {photos.map((photo, i) => {
          const totalComments = photo.comments.length
          const totalReactions = photo.reactions.reduce((sum, r) => sum + r.count, 0)
          const topEmoji = [...photo.reactions].sort((a, b) => b.count - a.count).find((r) => r.count > 0)?.emoji ?? "❤️"
          return (
            <div key={photo.id} className="group relative aspect-square">
              <button
                onClick={() => setIndex(i)}
                className="w-full h-full overflow-hidden rounded-lg bg-zinc-100 dark:bg-zinc-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-500"
                aria-label={photo.caption ?? `Photo ${i + 1}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={blobProxy(photo.thumbnailUrl)}
                  alt={photo.caption ?? `Photo ${i + 1}`}
                  loading={i < 8 ? "eager" : "lazy"}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                />
              </button>

              {(totalComments > 0 || totalReactions > 0) && (
                <div className="absolute bottom-1.5 left-1.5 flex gap-1 pointer-events-none">
                  {totalReactions > 0 && (
                    <span className="text-xs bg-black/60 text-white px-1.5 py-0.5 rounded-full leading-none">
                      {totalReactions} {topEmoji}
                    </span>
                  )}
                  {totalComments > 0 && (
                    <span className="text-xs bg-black/60 text-white px-1.5 py-0.5 rounded-full leading-none">
                      {totalComments} 💬
                    </span>
                  )}
                </div>
              )}

              <button
                onClick={(e) => { e.stopPropagation(); setReporting(photo.id) }}
                className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-black/50 text-white/80 hidden group-hover:flex items-center justify-center hover:bg-black/70 transition-colors"
                aria-label="Report photo"
                title="Report this photo"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                </svg>
              </button>
            </div>
          )
        })}
      </div>

      {index !== null && (
        <Lightbox
          photo={photos[index]}
          label={photoLabel(event, index)}
          index={index}
          total={photos.length}
          currentUserId={currentUserId}
          isAdmin={isAdmin}
          users={users}
          commentsOpen={commentsOpen}
          onToggleComments={() => setCommentsOpen((open) => !open)}
          onClose={close}
          onPrev={prev}
          onNext={next}
          onReport={(photoId) => setReporting(photoId)}
        />
      )}

      {reporting && (
        <ReportModal
          photoId={reporting}
          onDone={handleReported}
          onCancel={() => setReporting(null)}
        />
      )}
    </>
  )
}

function Lightbox({
  photo,
  label,
  index,
  total,
  currentUserId,
  isAdmin,
  users,
  commentsOpen,
  onToggleComments,
  onClose,
  onPrev,
  onNext,
  onReport,
}: {
  photo: Photo
  label: string
  index: number
  total: number
  currentUserId: string
  isAdmin: boolean
  users: UserSummary[]
  commentsOpen: boolean
  onToggleComments: () => void
  onClose: () => void
  onPrev: () => void
  onNext: () => void
  onReport: (photoId: string) => void
}) {
  const touchStart = useRef<{ x: number; y: number } | null>(null)
  const { zoomed, areaRef, imgRef } = usePinchZoom()

  useEffect(() => { track("photo-view", { photo: label }) }, [label])

  const [saving, setSaving] = useState(false)
  const handleDownload = async () => {
    setSaving(true)
    try {
      if (await savePhoto(blobProxy(photo.midSizeUrl), label)) track("photo-download", { photo: label })
    } catch {
      alert("Couldn't download the photo. Please try again.")
    }
    setSaving(false)
  }

  const handleTouchEnd = (e: React.TouchEvent) => {
    const start = touchStart.current
    touchStart.current = null
    if (!start || total < 2 || (window.visualViewport?.scale ?? 1) > 1.05) return
    const dx = e.changedTouches[0].clientX - start.x
    const dy = e.changedTouches[0].clientY - start.y
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy)) return
    if (dx < 0) onNext()
    else onPrev()
  }

  // Below lg the photo gets the screen, and comments open on demand: under the photo,
  // or beside it when the phone is turned sideways
  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col lg:flex-row bg-black ${
        commentsOpen ? "landscape:flex-row" : ""
      }`}
    >
      {/* Photo pane */}
      <div ref={areaRef} className="flex-1 min-w-0 min-h-0 flex flex-col">
        <div className="shrink-0 flex items-center justify-between h-12 pl-4 pr-1 text-white/70">
          <span className="text-sm tabular-nums">
            {index + 1} / {total}
          </span>
          <div className="flex items-center">
            <button
              onClick={handleDownload}
              disabled={saving}
              className="p-3 hover:text-white transition-colors disabled:opacity-40"
              aria-label="Download photo"
              title="Download photo"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5 5-5M12 15V4" />
              </svg>
            </button>
            <button
              onClick={() => onReport(photo.id)}
              className="flex items-center gap-1.5 p-3 text-sm text-white/50 hover:text-white transition-colors"
              aria-label="Report photo"
              title="Report this photo"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
            </svg>
              Report
            </button>
            <button
              onClick={onClose}
              className="p-3 hover:text-white transition-colors"
              aria-label="Close"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
            </button>
          </div>
        </div>

        <div
          className="relative flex-1 min-h-0 overflow-hidden flex flex-col items-center justify-center gap-2 pb-3 lg:px-16 lg:pb-8"
          onClick={onClose}
          onTouchStart={(e) => {
            // While zoomed, a swipe moves around the photo
            touchStart.current =
              e.touches.length === 1 && !zoomed ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null
          }}
          onTouchEnd={handleTouchEnd}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            key={photo.id}
            ref={imgRef}
            src={blobProxy(photo.midSizeUrl)}
            alt={photo.caption ?? ""}
            onClick={(e) => e.stopPropagation()}
            className="min-h-0 max-w-full object-contain"
          />
          <div className="shrink-0 px-4 text-center" onClick={(e) => e.stopPropagation()}>
            {photo.caption && <p className="text-white/80 text-sm">{photo.caption}</p>}
            <p className="text-white/50 text-xs">Photo by {photo.uploaderName}</p>
          </div>

          {total > 1 && !zoomed && (
            <>
              <button
                onClick={(e) => { e.stopPropagation(); onPrev() }}
                className="absolute left-1 lg:left-3 top-1/2 -translate-y-1/2 text-white/70 hover:text-white transition-colors p-2 drop-shadow-[0_0_2px_black]"
                aria-label="Previous photo"
              >
                <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
              </button>
              <button
                onClick={(e) => { e.stopPropagation(); onNext() }}
                className="absolute right-1 lg:right-3 top-1/2 -translate-y-1/2 text-white/70 hover:text-white transition-colors p-2 drop-shadow-[0_0_2px_black]"
                aria-label="Next photo"
              >
                <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Interaction panel */}
      <div
        className={`shrink-0 lg:h-auto lg:w-80 ${
          commentsOpen ? "h-[45dvh] landscape:h-auto landscape:w-80" : ""
        } bg-white dark:bg-zinc-900 border-t lg:border-t-0 lg:border-l border-zinc-200 dark:border-zinc-800 flex flex-col overflow-hidden`}
      >
        <InteractionPanel
          key={photo.id}
          photo={photo}
          label={label}
          currentUserId={currentUserId}
          isAdmin={isAdmin}
          users={users}
          commentsOpen={commentsOpen}
          onToggleComments={onToggleComments}
        />
      </div>
    </div>
  )
}

function InteractionPanel({
  photo,
  label,
  currentUserId,
  isAdmin,
  users,
  commentsOpen,
  onToggleComments,
}: {
  photo: Photo
  label: string
  currentUserId: string
  isAdmin: boolean
  users: UserSummary[]
  commentsOpen: boolean
  onToggleComments: () => void
}) {
  const [comments, setComments] = useState(photo.comments)
  const [reactions, setReactions] = useState(photo.reactions)
  const [commentText, setCommentText] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [commentError, setCommentError] = useState<string | null>(null)
  const [mentionQuery, setMentionQuery] = useState<string | null>(null)
  const [mentionStart, setMentionStart] = useState(-1)
  // Maps display name → userId for mentions inserted via autocomplete
  const pendingMentions = useRef<Map<string, string>>(new Map())
  const commentsEndRef = useRef<HTMLDivElement>(null)
  const commentInputRef = useRef<HTMLInputElement>(null)

  const filteredMentions = mentionQuery !== null
    ? users.filter((u) => u.name.toLowerCase().includes(mentionQuery.toLowerCase())).slice(0, 6)
    : []

  function handleCommentInput(e: React.ChangeEvent<HTMLInputElement>) {
    const val = e.target.value
    const cursor = e.target.selectionStart ?? val.length
    setCommentText(val)
    const textBeforeCursor = val.slice(0, cursor)
    const atIdx = textBeforeCursor.lastIndexOf("@")
    if (atIdx !== -1) {
      const query = textBeforeCursor.slice(atIdx + 1)
      if (!query.includes(" ") && query.length <= 50) {
        setMentionQuery(query)
        setMentionStart(atIdx)
        return
      }
    }
    setMentionQuery(null)
    setMentionStart(-1)
  }

  function handleSelectMention(user: UserSummary) {
    const before = commentText.slice(0, mentionStart)
    const after = commentText.slice(mentionStart + 1 + (mentionQuery?.length ?? 0))
    // Show clean @Name in the input; store userId mapping for submit
    setCommentText(before + `@${user.name} ` + after)
    pendingMentions.current.set(user.name, user.id)
    setMentionQuery(null)
    setMentionStart(-1)
    setTimeout(() => commentInputRef.current?.focus(), 0)
  }

  // Converts display text like "@TVS nice shot" → "@[TVS](userId) nice shot"
  function buildRawContent(displayText: string): string {
    if (pendingMentions.current.size === 0) return displayText
    return displayText.replace(/@([^\s@]+)/g, (match, name) => {
      const userId = pendingMentions.current.get(name)
      return userId ? `@[${name}](${userId})` : match
    })
  }

  const handleReaction = async (emoji: string) => {
    const current = reactions.find((r) => r.emoji === emoji)
    const wasReacted = current?.userReacted ?? false
    setReactions((prev) =>
      prev.map((r) =>
        r.emoji === emoji
          ? {
              ...r,
              count: r.count + (wasReacted ? -1 : 1),
              userReacted: !wasReacted,
              users: wasReacted ? r.users.filter((u) => u !== "You") : ["You", ...r.users],
            }
          : r
      )
    )
    await toggleReactionAction(photo.id, emoji)
    if (!wasReacted) track("reaction-add", { photo: label, emoji })
  }

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault()
    const displayText = commentText.trim()
    if (!displayText || submitting) return
    const rawContent = buildRawContent(displayText)
    setSubmitting(true)
    setCommentError(null)
    // eslint-disable-next-line react-hooks/purity
    const tempId = `temp-${Date.now()}`
    const tempComment: Comment = {
      id: tempId,
      content: rawContent,
      createdAt: new Date().toISOString(),
      userId: currentUserId,
      userName: "You",
    }
    setComments((prev) => [...prev, tempComment])
    setCommentText("")
    pendingMentions.current.clear()
    setTimeout(() => commentsEndRef.current?.scrollIntoView({ behavior: "smooth" }), 50)
    const result = await addCommentAction(photo.id, rawContent)
    if (result.error) {
      setComments((prev) => prev.filter((c) => c.id !== tempId))
      setCommentError(result.error)
      setCommentText(displayText)
    } else {
      track("comment-add", {
        photo: label,
        mentions: rawContent.match(/@\[[^\]]+\]\([^)]+\)/g)?.length ?? 0,
      })
    }
    setSubmitting(false)
  }

  const handleDeleteComment = async (commentId: string) => {
    if (!confirm("Delete this comment?")) return
    setComments((prev) => prev.filter((c) => c.id !== commentId))
    await deleteCommentAction(commentId)
  }

  return (
    <div className="flex flex-col h-full">
      {/* Reactions, and on phones the button that opens the comments */}
      <div className="p-2 lg:p-3 border-b border-zinc-100 dark:border-zinc-800 flex-shrink-0">
        <div className="flex items-center gap-2">
          <div className="flex flex-1 min-w-0 gap-1.5 max-lg:overflow-x-auto [scrollbar-width:none] lg:flex-wrap">
            {reactions.map(({ emoji, count, userReacted, users }) => (
              <div key={emoji} className="relative shrink-0 group/reaction">
                <button
                  onClick={() => handleReaction(emoji)}
                  className={`flex items-center gap-1 px-2 py-1 pointer-coarse:px-2.5 pointer-coarse:py-2 rounded-full text-sm transition-colors ${
                    userReacted
                      ? "bg-blue-100 dark:bg-blue-900/40 border border-blue-300 dark:border-blue-600"
                      : "bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-200 dark:hover:bg-zinc-700"
                  }`}
                >
                  <span>{emoji}</span>
                  {count > 0 && (
                    <span className="text-xs text-zinc-600 dark:text-zinc-300 font-medium">{count}</span>
                  )}
                </button>

                {users.length > 0 && (
                  <div className="max-lg:hidden absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 z-20 pointer-events-none opacity-0 group-hover/reaction:opacity-100 transition-opacity duration-150">
                    <div className="bg-zinc-900 dark:bg-zinc-700 text-white text-xs rounded-md px-2 py-1 whitespace-nowrap shadow-lg max-w-[180px]">
                      <span className="block truncate">
                        {users.slice(0, 5).join(", ")}
                        {users.length > 5 && ` +${users.length - 5} more`}
                      </span>
                    </div>
                    <div className="w-2 h-1.5 mx-auto overflow-hidden">
                      <div className="w-2 h-2 bg-zinc-900 dark:bg-zinc-700 rotate-45 translate-y-[-50%] mx-auto" />
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={onToggleComments}
            aria-expanded={commentsOpen}
            aria-label={`${commentsOpen ? "Hide" : "Show"} comments (${comments.length})`}
            className={`lg:hidden shrink-0 flex items-center gap-1 px-2.5 py-2 rounded-full text-sm border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 ${
              commentsOpen ? "bg-zinc-200 dark:bg-zinc-700" : ""
            }`}
          >
            💬 {comments.length}
          </button>
        </div>
        {/* Touch screens can't hover to see who reacted */}
        {reactions.some((r) => r.users.length > 0) && (
          <p className={`hidden ${commentsOpen ? "max-lg:block" : ""} lg:pointer-coarse:block mt-2 text-xs text-zinc-500 dark:text-zinc-400 truncate`}>
            {reactions
              .filter((r) => r.users.length > 0)
              .map((r) => `${r.emoji} ${r.users.join(", ")}`)
              .join("  ")}
          </p>
        )}
      </div>

      {/* Comments list */}
      <div className={`${commentsOpen ? "" : "max-lg:hidden"} flex-1 overflow-y-auto min-h-0 p-3 space-y-3`}>
        {comments.length === 0 && (
          <p className="text-xs text-zinc-400 dark:text-zinc-500 text-center py-4">
            No comments yet
          </p>
        )}
        {comments.map((comment) => (
          <div key={comment.id} className="group flex gap-2 items-start">
            <div className="flex-1 min-w-0">
              <div className="flex items-baseline gap-1.5 flex-wrap">
                <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-50">
                  {comment.userId === currentUserId ? "You" : comment.userName}
                </span>
                <span className="text-xs text-zinc-400 dark:text-zinc-500">
                  {formatRelativeTime(comment.createdAt)}
                </span>
              </div>
              <p className="text-sm text-zinc-700 dark:text-zinc-300 break-words leading-snug mt-0.5">
                {renderMentions(comment.content)}
              </p>
            </div>
            {isAdmin && !comment.id.startsWith("temp-") && (
              <button
                onClick={() => handleDeleteComment(comment.id)}
                className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100 p-3 -m-3 mt-[-0.625rem] text-zinc-400 hover:text-red-500 dark:text-zinc-600 dark:hover:text-red-400 transition-colors flex-shrink-0"
                aria-label="Delete comment"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            )}
          </div>
        ))}
        <div ref={commentsEndRef} />
      </div>

      {/* Add comment */}
      <form
        onSubmit={handleAddComment}
        className={`${commentsOpen ? "" : "max-lg:hidden"} p-3 border-t border-zinc-100 dark:border-zinc-800 flex-shrink-0`}
      >
        {commentError && (
          <p className="text-xs text-red-500 mb-2">{commentError}</p>
        )}
        <div className="relative flex gap-2">
          {filteredMentions.length > 0 && (
            <div className="absolute bottom-full left-0 right-12 mb-1 bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg shadow-lg overflow-hidden z-10">
              {filteredMentions.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onMouseDown={(e) => { e.preventDefault(); handleSelectMention(u) }}
                  className="w-full text-left px-3 py-2 text-sm text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 transition-colors"
                >
                  @{u.name}
                </button>
              ))}
            </div>
          )}
          <input
            ref={commentInputRef}
            type="text"
            value={commentText}
            onChange={handleCommentInput}
            placeholder="Add a comment…"
            maxLength={1000}
            className="flex-1 min-w-0 px-3 py-2 rounded-lg text-sm border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-50 placeholder-zinc-400 focus:outline-none focus:ring-1 focus:ring-zinc-400 dark:focus:ring-zinc-500"
          />
          <button
            type="submit"
            disabled={submitting || !commentText.trim()}
            className="px-3 py-2 rounded-lg bg-zinc-900 dark:bg-zinc-50 text-white dark:text-zinc-900 text-sm font-medium hover:bg-zinc-700 dark:hover:bg-zinc-200 transition-colors disabled:opacity-40"
          >
            Post
          </button>
        </div>
      </form>
    </div>
  )
}

function renderMentions(content: string) {
  const parts = content.split(/(@\[[^\]]+\]\([^)]+\))/g)
  return parts.map((part, i) => {
    const match = part.match(/^@\[([^\]]+)\]\(([^)]+)\)$/)
    if (match) {
      return (
        <span key={i} className="text-blue-600 dark:text-blue-400 font-medium">
          @{match[1]}
        </span>
      )
    }
    return part
  })
}

function formatRelativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return "just now"
  if (mins < 60) return `${mins}m`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h`
  const days = Math.floor(hrs / 24)
  if (days < 7) return `${days}d`
  return new Date(iso).toLocaleDateString("en-NZ", { month: "short", day: "numeric" })
}

function ReportModal({
  photoId,
  onDone,
  onCancel,
}: {
  photoId: string
  onDone: (photoId: string) => void
  onCancel: () => void
}) {
  const [reason, setReason] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => { inputRef.current?.focus() }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    const result = await requestRemovalAction(photoId, reason)
    if (result.error) {
      setError(result.error)
      setSubmitting(false)
    } else {
      onDone(photoId)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 px-4"
      onClick={onCancel}
    >
      <div
        className="bg-white dark:bg-zinc-900 rounded-xl shadow-xl w-full max-w-sm p-6 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-50">Report photo</h2>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          This photo will be hidden immediately. An admin will review and either remove it permanently or restore it.
        </p>
        <form onSubmit={handleSubmit} className="space-y-3">
          <textarea
            ref={inputRef}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason (optional)"
            rows={3}
            className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-50 text-sm placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-500 resize-none"
          />
          {error && <p className="text-sm text-red-500">{error}</p>}
          <div className="flex gap-3">
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 py-2 rounded-lg bg-red-600 text-white text-sm font-medium hover:bg-red-700 transition-colors disabled:opacity-50"
            >
              {submitting ? "Reporting…" : "Report"}
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="flex-1 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 text-sm hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
