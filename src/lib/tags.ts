import { db } from "./db"
import { toSlug } from "./tag-slug"

/** Replace all tags on an event with the parsed tag string (comma-separated). */
export async function setEventTags(eventId: string, raw: string): Promise<void> {
  const names = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 20) // safety cap

  // "Zoe, Zoë" is one tag: keep the first spelling of each slug
  const bySlug = new Map<string, string>()
  for (const name of names) {
    const slug = toSlug(name)
    if (slug && !bySlug.has(slug)) bySlug.set(slug, name)
  }

  // Upsert each tag by slug
  const tags = await Promise.all(
    [...bySlug].map(([slug, name]) =>
      db.tag.upsert({ where: { slug }, update: {}, create: { name, slug } })
    )
  )

  // Replace junction rows
  await db.eventTag.deleteMany({ where: { eventId } })
  if (tags.length > 0) {
    await db.eventTag.createMany({
      data: tags.map((tag) => ({ eventId, tagId: tag.id })),
    })
  }
}
