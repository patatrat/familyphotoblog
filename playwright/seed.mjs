// Starting data for the browser tests. Tests that change things should create their own
// event, or use one that nothing else does.
import sharp from "sharp"
import { SERVICES_URL } from "./ports.mjs"

const COLOURS = ["#7fb3d5", "#e0a96d", "#88b88a", "#c98a8a", "#9a8fc4", "#d8c27a"]

export async function seed(pg, files) {
  const sql = (text, values) => pg.query(text, values)

  for (const [id, name, role] of [["admin", "Alex Admin", "ADMIN"], ["member", "Mia Member", "USER"], ["leaver", "Lee Leaver", "USER"], ["invited", "Una Unjoined", "USER"]]) {
    await sql(
      `INSERT INTO "User"(id, name, email, role, approved, "emailVerified") VALUES ($1, $2, $3, $4::"Role", true, $5)`,
      // Never logged in, like someone who has only been invited
      [id, name, `${id}@example.com`, role, id === "invited" ? null : new Date()]
    )
    // The session token is the user's id: see signedInAs() in helpers.ts
    await sql(
      `INSERT INTO "Session"(id, "sessionToken", "userId", expires) VALUES ($1, $1, $1, now() + interval '1 day')`,
      [id]
    )
  }
  await sql(`INSERT INTO "SiteSettings"(id, "userEventsEnabled", "userPhotosEnabled") VALUES ('global', true, true)`)

  for (const [id, title] of [["viewing", "Beach day"], ["reordering", "Camping trip"], ["reporting", "School concert"], ["reviewing", "Garden party"]]) {
    await sql(
      `INSERT INTO "Event"(id, title, date, status, "createdBy", "updatedAt")
       VALUES ($1, $2, '2025-12-25', 'PUBLISHED', 'admin', now())`,
      [id, title]
    )
    for (const [i, colour] of COLOURS.entries()) {
      const body = await sharp({ create: { width: 1200, height: 900, channels: 3, background: colour } })
        .webp()
        .toBuffer()
      const url = `${SERVICES_URL}/photos/${id}-${i + 1}.webp`
      files.set(url, { type: "image/webp", body })
      await sql(
        `INSERT INTO "Photo"(id, "eventId", "uploadedBy", "thumbnailUrl", "midSizeUrl", "sortOrder", caption)
         VALUES ($1, $2, 'admin', $3, $3, $4, $5)`,
        [`${id}-${i + 1}`, id, url, i, `${title} ${i + 1}`]
      )
    }
  }
}
