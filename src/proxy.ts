import { auth } from "@/auth"
import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"

const publicPaths = ["/login", "/signup", "/verify", "/pending"]
// Paths where authenticated users should be redirected to / (not /pending — unapproved users need to stay there)
const authRedirectPaths = ["/login", "/signup", "/verify"]

// 'unsafe-eval' is only needed by Next.js fast-refresh in development;
// 'unsafe-inline' stays for the theme anti-flash script and Next's inline bootstrap
const isDev = process.env.NODE_ENV === "development"

const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "SAMEORIGIN",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  "Content-Security-Policy": [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://analytics.radomski.co.nz`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self' https://analytics.radomski.co.nz",
    "frame-ancestors 'self'",
    "form-action 'self'",
    "base-uri 'self'",
    "object-src 'none'",
  ].join("; "),
}

function applySecurityHeaders(response: NextResponse): NextResponse {
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
    response.headers.set(key, value)
  }
  return response
}

// Next.js 16: middleware.ts is renamed to proxy.ts, function renamed to proxy
export const proxy = auth(function proxy(req: NextRequest & { auth: unknown }) {
  // Check for a user, not just a truthy auth object: Auth.js can populate it with an error
  const isAuthenticated = !!(req.auth as { user?: unknown } | null)?.user
  const path = req.nextUrl.pathname
  const isPublic = publicPaths.some((p) => path.startsWith(p))

  if (!isAuthenticated && !isPublic) {
    return applySecurityHeaders(NextResponse.redirect(new URL("/login", req.url)))
  }

  const isAuthRedirect = authRedirectPaths.some((p) => path.startsWith(p))
  if (isAuthenticated && isAuthRedirect) {
    return applySecurityHeaders(NextResponse.redirect(new URL("/", req.url)))
  }

  return applySecurityHeaders(NextResponse.next())
})

export const config = {
  matcher: [
    // api/blob checks the session itself; running this too would double the lookups per photo
    // Browsers fetch the manifest without a login, so it mustn't redirect
    "/((?!api/auth|manifest\\.webmanifest$|api/blob$|_next/static|_next/image|favicon.ico|.*\\.png$).*)",
  ],
}
