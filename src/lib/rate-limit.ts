import { headers } from "next/headers"
import { db } from "./db"

type Limit = { max: number; minutes: number }

const DAY = 24 * 60
const PER_EMAIL: Limit = { max: 5, minutes: 15 }
const PER_IP: Limit = { max: 10, minutes: 15 }
// Every 15 minutes alone would still allow 480 guesses a day at a 6-digit code
const WRONG_CODES: Limit[] = [{ max: 5, minutes: 15 }, { max: 20, minutes: DAY }]
// Shared by everyone, as an attacker can keep changing address. High enough that a whole
// family's typos won't reach it; if someone uses it up, logging in and invites still work.
const WRONG_PASSPHRASES: Limit[] = [{ max: 100, minutes: DAY }]

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60 * 1000)

/** Limits login and signup form submissions, per email address and per IP address. */
export async function checkRateLimit(
  email: string
): Promise<{ limited: boolean; message?: string }> {
  const forwarded = (await headers()).get("x-forwarded-for")
  const ip = forwarded ? forwarded.split(",")[0].trim() : null

  // Opportunistic cleanup, once no limit looks back that far
  await db.magicLinkRequest.deleteMany({ where: { createdAt: { lt: minutesAgo(DAY) } } })

  const emailAttempt = await startAttempt(`email:${email}`, [PER_EMAIL])
  if (!emailAttempt) {
    return {
      limited: true,
      message: "Too many requests for this email. Please wait 15 minutes.",
    }
  }
  if (ip && !(await startAttempt(`ip:${ip}`, [PER_IP]))) {
    await forgetAttempt(emailAttempt)
    return {
      limited: true,
      message: "Too many requests from your network. Please wait 15 minutes.",
    }
  }
  return { limited: false }
}

/** Caps magic link emails per address, however the send was triggered. */
export const allowMagicLinkSend = async (email: string) =>
  (await startAttempt(`send:${email}`, [PER_EMAIL])) !== null

/** Null once there have been too many wrong codes. Pass the result to forgetAttempt() if the code is right. */
export const startCodeAttempt = (email: string) => startAttempt(`code:${email}`, WRONG_CODES)

/** Null once there have been too many wrong passphrases. Pass the result to forgetAttempt() if it's right. */
export const startPassphraseAttempt = () => startAttempt("passphrase", WRONG_PASSPHRASES)

/**
 * Returns the attempt's id, or null if it's over a limit. Records first, then counts, so
 * concurrent requests can't all slip under the limit.
 */
async function startAttempt(identifier: string, limits: Limit[]): Promise<string | null> {
  const { id } = await db.magicLinkRequest.create({ data: { identifier } })
  for (const { max, minutes } of limits) {
    const count = await db.magicLinkRequest.count({
      where: { identifier, createdAt: { gte: minutesAgo(minutes) } },
    })
    if (count > max) {
      // Don't let blocked attempts extend the lockout
      await forgetAttempt(id)
      return null
    }
  }
  return id
}

/** Stop an attempt from counting towards its limit. */
export async function forgetAttempt(id: string): Promise<void> {
  await db.magicLinkRequest.deleteMany({ where: { id } })
}
