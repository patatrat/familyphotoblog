"use client"

import { useActionState, useEffect } from "react"
import { verifyCodeAction } from "@/app/actions/auth"

export function CodeForm() {
  const [state, action, pending] = useActionState(verifyCodeAction, undefined)
  const link = state?.link

  // A full page load, as the link is an API route that logs you in and then redirects
  useEffect(() => { if (link) window.location.replace(link) }, [link])

  return (
    <form action={action} className="space-y-3 mb-6">
      <input
        name="code"
        aria-label="6-digit code"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={10}
        required
        // A phone's number pad covers the button and has no enter key
        onChange={(e) => {
          if (e.target.value.replace(/\D/g, "").length === 6) e.target.form?.requestSubmit()
        }}
        placeholder="000000"
        className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-3 text-center text-2xl! tracking-[0.3em] text-zinc-900 dark:text-zinc-50 placeholder-zinc-300 dark:placeholder-zinc-700 focus:outline-none focus:ring-2 focus:ring-zinc-500"
      />
      {state?.error && (
        <p className="text-sm text-red-600 dark:text-red-400">{state.error}</p>
      )}
      <button
        type="submit"
        disabled={pending || !!link}
        className="w-full rounded-lg bg-zinc-900 dark:bg-zinc-50 px-4 py-2.5 text-sm font-medium text-white dark:text-zinc-900 hover:bg-zinc-700 dark:hover:bg-zinc-200 disabled:opacity-50 transition-colors"
      >
        {pending || link ? "Signing in…" : "Sign in"}
      </button>
    </form>
  )
}
