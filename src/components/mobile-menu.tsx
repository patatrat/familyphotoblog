"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { logoutAction } from "@/app/actions/auth"
import { useTheme } from "./theme-provider"

const itemClass =
  "block w-full text-left px-4 py-3 text-base text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"

/** Everything in the header that doesn't fit on a phone. Hidden on wider screens. */
export function MobileMenu({ links }: { links: { href: string; label: string }[] }) {
  const [open, setOpen] = useState(false)
  const { theme, toggle } = useTheme()

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false) }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open])

  return (
    <div className="md:hidden">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-label="Menu"
        aria-expanded={open}
        className="p-2.5 -mr-2.5 rounded-lg text-zinc-600 dark:text-zinc-300"
      >
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            strokeLinecap="round"
            strokeWidth={2}
            d={open ? "M6 18L18 6M6 6l12 12" : "M4 6h16M4 12h16M4 18h16"}
          />
        </svg>
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <nav className="absolute right-4 top-full mt-1 w-56 z-50 bg-white dark:bg-zinc-900 rounded-xl shadow-lg border border-zinc-200 dark:border-zinc-800 overflow-hidden divide-y divide-zinc-100 dark:divide-zinc-800">
            {links.map(({ href, label }) => (
              <Link key={href} href={href} onClick={() => setOpen(false)} className={itemClass}>
                {label}
              </Link>
            ))}
            <button type="button" onClick={toggle} className={itemClass}>
              {theme === "dark" ? "Light mode" : "Dark mode"}
            </button>
            <form action={logoutAction}>
              <button type="submit" className={itemClass}>Sign out</button>
            </form>
          </nav>
        </>
      )}
    </div>
  )
}
