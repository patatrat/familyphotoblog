"use server"

import { revalidatePath } from "next/cache"
import { db } from "@/lib/db"
import { sendInviteEmails } from "@/lib/email"
import { createLoginLink } from "@/lib/login-link"
import { parseInvites } from "@/lib/parse-invites"
import { requireAdmin } from "@/lib/session"

const INVITE_DAYS = 14
const MAX_MESSAGE_LENGTH = 2000

export type InviteResult = {
  problems?: string[] // nothing was sent
  sent?: string[]
  failed?: string[]
  skipped?: string[]
}

/**
 * Sets up an approved account for each person and emails them a link that logs them in, so
 * they need neither the passphrase nor approval. Inviting someone who hasn't joined yet
 * sends them a new link.
 */
export async function inviteUsersAction(peopleText: string, messageText: string): Promise<InviteResult> {
  await requireAdmin()

  const { people, problems } = parseInvites(String(peopleText))
  const message = String(messageText).trim()
  if (people.length === 0 && problems.length === 0) problems.push("Add at least one person.")
  if (!message) problems.push("Write a message.")
  if (message.length > MAX_MESSAGE_LENGTH) {
    problems.push(`The message is too long (max ${MAX_MESSAGE_LENGTH} characters).`)
  }
  if (problems.length > 0) return { problems }

  const existing = new Map(
    (await db.user.findMany({
      where: { email: { in: people.map((p) => p.email) } },
      select: { email: true, approved: true, emailVerified: true },
    })).map((u) => [u.email, u])
  )

  const skipped: string[] = []
  const invitees = people.filter(({ email }) => {
    const user = existing.get(email)
    if (!user) return true
    // Never approve anyone as a side effect: they may have been revoked on purpose
    if (!user.approved) skipped.push(`${email} already has an account without access. Approve it on the Admin page.`)
    else if (user.emailVerified) skipped.push(`${email} has already joined.`)
    return user.approved && !user.emailVerified
  })

  await db.user.createMany({
    data: invitees.filter((p) => !existing.has(p.email)).map((p) => ({ ...p, approved: true })),
    skipDuplicates: true,
  })
  const withLinks = await Promise.all(
    invitees.map(async (p) => ({
      ...p,
      link: await createLoginLink(p.email, INVITE_DAYS * 24 * 60 * 60 * 1000),
    }))
  )
  const failed = await sendInviteEmails(withLinks, message, INVITE_DAYS)

  revalidatePath("/admin")
  return {
    sent: invitees.map((p) => p.email).filter((email) => !failed.includes(email)),
    failed,
    skipped,
  }
}
