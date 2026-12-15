import { db } from "./db"
import { Prisma } from "@/generated/prisma/client"
import { EMOJIS } from "./emojis"

// Raw SQL because Prisma can't group by a parent relation (event) or pick one row per
// group in the database; the alternative is loading every photo just to render the cards.

/** Cover thumbnail per event: the featured photo if visible, otherwise the first visible photo. */
export async function getEventCovers(eventIds: string[]): Promise<Map<string, string>> {
  if (eventIds.length === 0) return new Map()

  const rows = await db.$queryRaw<{ eventId: string; thumbnailUrl: string }[]>`
    SELECT DISTINCT ON (p."eventId") p."eventId", p."thumbnailUrl"
    FROM "Photo" p
    JOIN "Event" e ON e.id = p."eventId"
    WHERE p."eventId" IN (${Prisma.join(eventIds)}) AND p.status = 'VISIBLE'
    ORDER BY p."eventId", (p.id = e."featuredPhotoId") DESC NULLS LAST, p."sortOrder", p.id`

  return new Map(rows.map((r) => [r.eventId, r.thumbnailUrl]))
}

export type EventActivity = { comments: number; reactions: number; topEmoji: string }

/** Comment and reaction totals per event, counting visible photos only. Events with neither are omitted. */
export async function getEventActivity(eventIds: string[]): Promise<Map<string, EventActivity>> {
  if (eventIds.length === 0) return new Map()

  const [comments, reactions] = await Promise.all([
    db.$queryRaw<{ eventId: string; count: number }[]>`
      SELECT p."eventId", count(*)::int AS count
      FROM "Comment" c JOIN "Photo" p ON p.id = c."photoId"
      WHERE p."eventId" IN (${Prisma.join(eventIds)}) AND p.status = 'VISIBLE'
      GROUP BY p."eventId"`,
    db.$queryRaw<{ eventId: string; emoji: string; count: number }[]>`
      SELECT p."eventId", r.emoji, count(*)::int AS count
      FROM "Reaction" r JOIN "Photo" p ON p.id = r."photoId"
      WHERE p."eventId" IN (${Prisma.join(eventIds)}) AND p.status = 'VISIBLE'
      GROUP BY p."eventId", r.emoji
      ORDER BY count DESC, r.emoji`,
  ])

  const activity = new Map<string, EventActivity>()
  const entry = (eventId: string) => {
    let value = activity.get(eventId)
    if (!value) activity.set(eventId, (value = { comments: 0, reactions: 0, topEmoji: "" }))
    return value
  }
  for (const row of comments) entry(row.eventId).comments = row.count
  for (const row of reactions) {
    const value = entry(row.eventId)
    value.topEmoji ||= row.emoji // rows arrive most-used first
    value.reactions += row.count
  }
  for (const value of activity.values()) value.topEmoji ||= EMOJIS[0]
  return activity
}
