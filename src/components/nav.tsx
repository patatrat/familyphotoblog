import { logoutAction } from "@/app/actions/auth"
import { getSettings } from "@/lib/settings"
import { getUnreadCountAction } from "@/app/actions/notifications"
import type { AuthSession } from "@/lib/session"
import { MobileMenu } from "./mobile-menu"
import { ThemeToggle } from "./theme-toggle"
import { NotificationBell } from "./notification-bell"
import Link from "next/link"

const linkClass =
  "text-sm text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-50 transition-colors"

export async function Nav({ session }: { session: AuthSession }) {
  const isAdmin = session.user.role === "ADMIN"
  const [settings, unreadCount] = await Promise.all([getSettings(), getUnreadCountAction()])
  const canCreateEvent = isAdmin || settings.userEventsEnabled

  const links = [
    { href: "/events", label: "Archive" },
    ...(canCreateEvent ? [{ href: "/events/new", label: "New event" }] : []),
    ...(isAdmin ? [{ href: "/admin", label: "Admin" }] : []),
    { href: "/account", label: "Account" },
    { href: "/help", label: "Help" },
  ]

  return (
    <header className="border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
      <div className="relative max-w-5xl mx-auto px-4 py-2 md:py-4 flex items-center justify-between">
        <Link
          href="/"
          className="text-lg font-semibold whitespace-nowrap text-zinc-900 dark:text-zinc-50 hover:text-zinc-600 dark:hover:text-zinc-300 transition-colors"
        >
          Radomski Photos
        </Link>
        <div className="flex items-center gap-1 md:gap-4">
          {links.map(({ href, label }) => (
            <Link key={href} href={href} className={`hidden md:block ${linkClass}`}>
              {label}
            </Link>
          ))}
          <NotificationBell initialUnread={unreadCount} />
          <div className="hidden md:flex items-center gap-4">
            <ThemeToggle />
            <form action={logoutAction}>
              <button type="submit" className={linkClass}>
                Sign out
              </button>
            </form>
          </div>
          <MobileMenu links={links} />
        </div>
      </div>
    </header>
  )
}
