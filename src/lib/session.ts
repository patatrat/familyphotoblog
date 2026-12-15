import { cache } from "react"
import { auth } from "@/auth"
import { redirect } from "next/navigation"
import type { Session } from "next-auth"

export type AuthSession = Session & {
  user: {
    id: string
    role: "USER" | "MODERATOR" | "ADMIN"
    approved: boolean
    name?: string | null
    email?: string | null
    image?: string | null
  }
}

// One session lookup per render, however many components (page, nav…) ask for it
const getSession = cache(() => auth())

export async function requireAuth(): Promise<AuthSession> {
  const session = await getSession()
  if (!session?.user) redirect("/login")
  return session as AuthSession
}

export async function requireAdmin(): Promise<AuthSession> {
  // Approval too, not just role: revoking an admin leaves their role in place
  const session = await requireApproved()
  if (session.user.role !== "ADMIN") redirect("/")
  return session
}

export async function requireApproved(): Promise<AuthSession> {
  const session = await requireAuth()
  if (!session.user.approved) redirect("/pending")
  return session
}
