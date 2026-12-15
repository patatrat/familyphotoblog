"use client"

import { useState, useTransition } from "react"
import { inviteUsersAction, type InviteResult } from "@/app/actions/invites"
import { parseInvites } from "@/lib/parse-invites"

const DEFAULT_MESSAGE = `We've set up a private photo site for the family, and you're invited.

You can look through photos from family events, leave comments and add your own. There's no password to remember.`

const fieldClass =
  "w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2 text-zinc-900 dark:text-zinc-50 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-500"
const labelClass = "block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1"
const hintClass = "text-sm text-zinc-500 dark:text-zinc-400 mt-1"

export function InviteForm() {
  const [people, setPeople] = useState("")
  const [message, setMessage] = useState(DEFAULT_MESSAGE)
  const [result, setResult] = useState<InviteResult | null>(null)
  const [sending, startSending] = useTransition()

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const { people: list, problems } = parseInvites(people)
    if (problems.length > 0) { setResult({ problems }); return }
    if (!confirm(`Email an invite to ${list.length} ${list.length === 1 ? "person" : "people"}?`)) return

    setResult(null)
    startSending(async () => {
      try {
        const outcome = await inviteUsersAction(people, message)
        setResult(outcome)
        // Leave only the ones worth trying again
        if (!outcome.problems) {
          setPeople(list.filter((p) => outcome.failed?.includes(p.email)).map((p) => `${p.name}, ${p.email}`).join("\n"))
        }
      } catch {
        setResult({ problems: ["Something went wrong. Check the Admin page to see who was added before trying again."] })
      }
    })
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 p-6 space-y-5"
    >
      <div>
        <label htmlFor="people" className={labelClass}>People</label>
        <textarea
          id="people"
          rows={5}
          required
          value={people}
          onChange={(e) => setPeople(e.target.value)}
          placeholder={"Jo Smith, jo@example.com\nSam Smith, sam@example.com"}
          className={fieldClass}
        />
        <p className={hintClass}>
          One per line, with a name and an email address. They won&apos;t need the passphrase or
          your approval.
        </p>
      </div>

      <div>
        <label htmlFor="message" className={labelClass}>Message</label>
        <textarea
          id="message"
          rows={7}
          required
          maxLength={2000}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          className={fieldClass}
        />
        <p className={hintClass}>
          The email starts with &ldquo;Hi&rdquo; and their name. After your message comes a button
          that logs them in, which works once within 14 days, and a link to the Help page.
        </p>
      </div>

      <div aria-live="polite" className="text-sm space-y-2 empty:hidden">
        <Results items={result?.problems} className="text-red-600 dark:text-red-400" />
        <Results title="Invited:" items={result?.sent} className="text-emerald-600 dark:text-emerald-400" />
        <Results title="Couldn't send to these. Try again:" items={result?.failed} className="text-red-600 dark:text-red-400" />
        <Results title="Not invited:" items={result?.skipped} className="text-zinc-500 dark:text-zinc-400" />
      </div>

      <button
        type="submit"
        disabled={sending}
        className="px-4 py-2 pointer-coarse:py-3 rounded-lg bg-zinc-900 dark:bg-zinc-50 text-white dark:text-zinc-900 text-sm font-medium hover:bg-zinc-700 dark:hover:bg-zinc-200 transition-colors disabled:opacity-50"
      >
        {sending ? "Sending…" : "Send invites"}
      </button>
    </form>
  )
}

function Results({ title, items, className }: { title?: string; items?: string[]; className: string }) {
  if (!items?.length) return null
  return (
    <div className={className}>
      {title && <p>{title}</p>}
      <ul className="list-disc pl-5 break-words">
        {items.map((item) => <li key={item}>{item}</li>)}
      </ul>
    </div>
  )
}
