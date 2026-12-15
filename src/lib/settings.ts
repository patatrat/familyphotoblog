import { cache } from "react"
import { db } from "./db"
import type { SiteSettings } from "@/generated/prisma/client"

const where = { id: "global" }

/** Read once per render. The row is only written the first time, to create it with schema defaults. */
export const getSettings = cache(async (): Promise<SiteSettings> => {
  return (
    (await db.siteSettings.findUnique({ where })) ??
    (await db.siteSettings.upsert({ where, update: {}, create: where }))
  )
})
