import { createHash, createHmac, randomBytes, randomInt } from "crypto"
import { db } from "./db"

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://photos.radomski.co.nz"
const CODE_MINUTES = 15

/**
 * A single-use link that logs someone in, like the one Auth.js sends but with our own
 * expiry. The row has to match what Auth.js looks up: sha256(token + AUTH_SECRET).
 */
export async function createLoginLink(email: string, expiresInMs: number): Promise<string> {
  const token = randomBytes(32).toString("hex")
  await db.verificationToken.create({
    data: {
      identifier: email,
      token: createHash("sha256").update(`${token}${process.env.AUTH_SECRET}`).digest("hex"),
      expires: new Date(Date.now() + expiresInMs),
    },
  })
  const params = new URLSearchParams({ callbackUrl: APP_URL, token, email })
  return `${APP_URL}/api/auth/callback/nodemailer?${params}`
}

// Stored beside the link tokens, but under a name and hash that Auth.js's own link
// endpoint can't match. That endpoint has no limit on guesses; checking a code here does.
const codeRow = (email: string, code: string) => ({
  identifier: `code:${email}`,
  token: createHmac("sha256", process.env.AUTH_SECRET!).update(`${email}:${code}`).digest("hex"),
})

/** A 6-digit code for the login email. Replaces any earlier one. */
export async function createLoginCode(email: string): Promise<string> {
  const code = String(randomInt(1_000_000)).padStart(6, "0")
  const row = codeRow(email, code)
  await db.verificationToken.deleteMany({ where: { identifier: row.identifier } })
  await db.verificationToken.create({
    data: { ...row, expires: new Date(Date.now() + CODE_MINUTES * 60 * 1000) },
  })
  return code
}

/** True once for the right code. Callers must limit attempts: see allowCodeAttempt(). */
export async function redeemLoginCode(email: string, code: string): Promise<boolean> {
  const { count } = await db.verificationToken.deleteMany({
    where: { ...codeRow(email, code), expires: { gt: new Date() } },
  })
  return count === 1
}
