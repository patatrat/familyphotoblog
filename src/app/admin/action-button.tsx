"use client"

import { useFormStatus } from "react-dom"

const tones = {
  approve: "text-emerald-600 dark:text-emerald-400",
  warn: "text-amber-600 dark:text-amber-400",
  danger: "text-red-600 dark:text-red-400",
}

/** Submit button for the admin lists. Pass `confirm` for anything that can't be undone. */
export function ActionButton({
  tone,
  confirm: question,
  children,
}: {
  tone: keyof typeof tones
  confirm?: string
  children: React.ReactNode
}) {
  const { pending } = useFormStatus()
  return (
    <button
      type="submit"
      disabled={pending}
      onClick={(e) => { if (question && !window.confirm(question)) e.preventDefault() }}
      className={`px-3 py-1.5 pointer-coarse:py-3 rounded-lg text-sm font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors disabled:opacity-50 ${tones[tone]}`}
    >
      {children}
    </button>
  )
}
