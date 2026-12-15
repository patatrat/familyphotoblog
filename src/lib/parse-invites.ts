export type Invitee = { name: string; email: string }

export const MAX_INVITES = 50

const EMAIL = /[^\s<>,;"()]+@[^\s<>,;"()]+\.[^\s<>,;"()]+/

/**
 * Reads one person per line, in whatever form people paste them: "Jo Smith, jo@example.com",
 * "Jo Smith <jo@example.com>" or "jo@example.com Jo Smith".
 */
export function parseInvites(text: string): { people: Invitee[]; problems: string[] } {
  const people = new Map<string, Invitee>()
  const problems: string[] = []

  for (const line of text.split("\n").map((l) => l.trim()).filter(Boolean)) {
    const email = line.match(EMAIL)?.[0]
    const name = line.replace(email ?? "", "").replace(/[<>,;"()\t]+/g, " ").replace(/\s+/g, " ").trim()
    if (!email) problems.push(`"${line}" needs an email address.`)
    else if (name.includes("@")) problems.push(`"${line}" has more than one email address. Put each person on their own line.`)
    else if (!name) problems.push(`"${line}" needs a name.`)
    else if (name.length > 100) problems.push(`The name for ${email} is too long (max 100 characters).`)
    else people.set(email.toLowerCase(), { name, email: email.toLowerCase() })
  }
  if (people.size > MAX_INVITES) problems.push(`That's ${people.size} people. Invite up to ${MAX_INVITES} at a time.`)
  return { people: [...people.values()], problems }
}
