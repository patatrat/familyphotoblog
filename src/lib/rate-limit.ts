import { headers } from "next/headers"
import { db } from "./db"

const MAX_EMAIL_ATTEMPTS = 5
const MAX_IP_ATTEMPTS = 10
const WINDOW_MS = 15 * 60 * 1000 // 15 minutes
const CLEANUP_AFTER_MS = 60 * 60 * 1000 // clean up attempts older than 1 hour

export async function checkRateLimit(
  email: string
): Promise<{ limited: boolean; message?: string }> {
  const headersList = await headers()
  const forwarded = headersList.get("x-forwarded-for")
  const ip = forwarded ? forwarded.split(",")[0].trim() : null

  const windowStart = new Date(Date.now() - WINDOW_MS)

  // Opportunistic cleanup of old attempts
  await db.magicLinkRequest.deleteMany({
    where: { createdAt: { lt: new Date(Date.now() - CLEANUP_AFTER_MS) } },
  })

  // Per-email limit
  const emailCount = await db.magicLinkRequest.count({
    where: { identifier: email, createdAt: { gte: windowStart } },
  })
  if (emailCount >= MAX_EMAIL_ATTEMPTS) {
    return {
      limited: true,
      message: "Too many requests for this email. Please wait 15 minutes.",
    }
  }

  // Per-IP limit
  if (ip) {
    const ipCount = await db.magicLinkRequest.count({
      where: { identifier: ip, createdAt: { gte: windowStart } },
    })
    if (ipCount >= MAX_IP_ATTEMPTS) {
      return {
        limited: true,
        message: "Too many requests from your network. Please wait 15 minutes.",
      }
    }
  }

  // Record this attempt
  await db.magicLinkRequest.createMany({
    data: [
      { identifier: email },
      ...(ip ? [{ identifier: ip }] : []),
    ],
  })

  return { limited: false }
}

/** Caps magic link emails per address, however the send was triggered. */
export const allowMagicLinkSend = (email: string) => allowAttempt(`send:${email}`)

/** Caps guesses at the 6-digit login code, which is short enough to guess otherwise. */
export const allowCodeAttempt = (email: string) => allowAttempt(`code:${email}`)

/**
 * Counted separately from checkRateLimit so a form login isn't counted twice.
 * Records first, then counts, so concurrent requests can't all slip under the limit.
 */
async function allowAttempt(identifier: string): Promise<boolean> {
  const { id } = await db.magicLinkRequest.create({ data: { identifier } })
  const count = await db.magicLinkRequest.count({
    where: { identifier, createdAt: { gte: new Date(Date.now() - WINDOW_MS) } },
  })
  if (count <= MAX_EMAIL_ATTEMPTS) return true

  // Don't let blocked attempts extend the lockout
  await db.magicLinkRequest.deleteMany({ where: { id } })
  return false
}
