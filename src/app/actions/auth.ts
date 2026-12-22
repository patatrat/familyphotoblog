"use server"

import { createHash, timingSafeEqual } from "crypto"
import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { signIn, signOut } from "@/auth"
import { db } from "@/lib/db"
import { createLoginLink, redeemLoginCode } from "@/lib/login-link"
import { checkRateLimit, forgetAttempt, startCodeAttempt, startPassphraseAttempt } from "@/lib/rate-limit"
import { getSettings } from "@/lib/settings"

// Constant-time comparison via fixed-length digests (timingSafeEqual requires equal lengths)
function passphraseMatches(input: string): boolean {
  const expected = process.env.SIGNUP_PASSPHRASE
  if (!expected) return false
  const a = createHash("sha256").update(input).digest()
  const b = createHash("sha256").update(expected).digest()
  return timingSafeEqual(a, b)
}

export type AuthFormState = { error?: string } | undefined

const LOGIN_EMAIL_COOKIE = "login-email"

/** Email the link and code, remembering the address so /verify knows whose code to check. */
async function sendLogin(email: string): Promise<AuthFormState> {
  (await cookies()).set(LOGIN_EMAIL_COOKIE, email, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NEXT_PUBLIC_APP_URL?.startsWith("https") ?? true,
    path: "/",
    maxAge: 60 * 60,
  })
  const url: string = await signIn("nodemailer", { email, redirect: false })
  if (/[?&]error=/.test(url)) return { error: "We couldn't send the email. Please try again." }
  // Not Auth.js's own redirect: that shows this page at an API address, where forms don't work
  redirect("/verify")
}

/** Swaps the code from the email for a one-time link that the page then opens. */
export async function verifyCodeAction(
  prevState: { error?: string; link?: string } | undefined,
  formData: FormData
): Promise<{ error?: string; link?: string }> {
  const email = (await cookies()).get(LOGIN_EMAIL_COOKIE)?.value
  const code = String(formData.get("code") ?? "").replace(/\D/g, "")

  if (!email) return { error: "That took too long. Please enter your email again." }
  if (code.length !== 6) return { error: "Enter the 6-digit code from the email." }
  const attempt = await startCodeAttempt(email)
  if (!attempt) {
    return { error: "Too many tries. Use the link in the email, or try again later." }
  }
  if (!(await redeemLoginCode(email, code))) {
    return { error: "That code is wrong or has expired. Use the one in the latest email." }
  }
  await forgetAttempt(attempt)
  return { link: await createLoginLink(email, 60 * 1000) }
}

export async function loginAction(
  prevState: AuthFormState,
  formData: FormData
): Promise<AuthFormState> {
  const email = (formData.get("email") as string)?.trim().toLowerCase()

  if (!email) return { error: "Email is required." }

  const { limited, message } = await checkRateLimit(email)
  if (limited) return { error: message }

  const user = await db.user.findUnique({ where: { email } })
  if (!user) {
    return { error: "No account found for that email. Please sign up first." }
  }

  return sendLogin(email)
}

export async function signupAction(
  prevState: AuthFormState,
  formData: FormData
): Promise<AuthFormState> {
  const name = (formData.get("name") as string)?.trim()
  const email = (formData.get("email") as string)?.trim().toLowerCase()
  const passphrase = (formData.get("passphrase") as string)?.trim()

  if (!name) return { error: "Name is required." }
  if (name.length > 100) return { error: "Name too long (max 100 characters)." }
  if (!email) return { error: "Email is required." }
  if (!passphrase) return { error: "Family passphrase is required." }

  const settings = await getSettings()
  if (!settings.signupsEnabled) {
    return { error: "Signups are currently closed." }
  }

  // Rate limit BEFORE the passphrase check so failed guesses count against
  // the limit — otherwise the passphrase could be brute-forced without bound
  const { limited, message } = await checkRateLimit(email)
  if (limited) return { error: message }

  const attempt = await startPassphraseAttempt()
  if (!attempt) {
    return { error: "Signing up is paused after too many wrong passphrases. Try again tomorrow, or ask us for an invite." }
  }
  if (!passphraseMatches(passphrase)) {
    return { error: "Incorrect family passphrase." }
  }
  await forgetAttempt(attempt)

  const existing = await db.user.findUnique({ where: { email } })
  if (existing) {
    return {
      error: "An account already exists for that email. Please log in.",
    }
  }

  // Auto-approve only when approval is not required
  await db.user.create({ data: { name, email, approved: !settings.approvalRequired } })

  return sendLogin(email)
}

export async function logoutAction() {
  await signOut({ redirectTo: "/login" })
}
