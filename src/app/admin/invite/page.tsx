import Link from "next/link"
import { Nav } from "@/components/nav"
import { requireAdmin } from "@/lib/session"
import { InviteForm } from "./invite-form"

export const metadata = { title: "Invite people" }

export default async function InvitePage() {
  const session = await requireAdmin()

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950">
      <Nav session={session} />

      <main className="max-w-2xl mx-auto px-4 py-10">
        <div className="flex items-center gap-3 mb-8">
          <Link
            href="/admin"
            className="text-sm text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 transition-colors"
          >
            ← Admin
          </Link>
          <h1 className="text-xl font-bold text-zinc-900 dark:text-zinc-50">Invite people</h1>
        </div>
        <InviteForm />
      </main>
    </div>
  )
}
