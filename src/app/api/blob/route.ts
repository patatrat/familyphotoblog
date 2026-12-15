import { NextRequest, NextResponse } from "next/server"
import { get } from "@vercel/blob"
import { auth } from "@/auth"
import { db } from "@/lib/db"
import { canViewPhoto } from "@/lib/photo-access"

export async function GET(req: NextRequest) {
  const session = await auth()
  const user = session?.user as { approved?: boolean } | undefined
  if (!session?.user) {
    return new NextResponse("Unauthorized", { status: 401 })
  }
  if (!user?.approved) {
    return new NextResponse("Forbidden", { status: 403 })
  }

  const url = req.nextUrl.searchParams.get("url")
  if (!url) {
    return new NextResponse("Missing url param", { status: 400 })
  }

  // Only serve images belonging to a photo this user may see. The DB match also
  // means no URL outside our own store is ever fetched.
  const photo = await db.photo.findFirst({
    where: { OR: [{ thumbnailUrl: url }, { midSizeUrl: url }, { blobUrl: url }] },
    select: { status: true, event: { select: { status: true, createdBy: true } } },
  })
  if (!photo || !canViewPhoto(session.user, photo)) {
    return new NextResponse("Not found", { status: 404 })
  }

  const result = await get(url, { access: "private" })
  if (!result) {
    return new NextResponse("Not found", { status: 404 })
  }

  return new NextResponse(result.stream as ReadableStream, {
    headers: {
      "Content-Type": result.blob.contentType || "image/jpeg",
      "X-Content-Type-Options": "nosniff",
      // Blob URLs are immutable — each upload gets a unique URL that never changes.
      // 1-year immutable cache eliminates repeat fetches for returning visitors.
      "Cache-Control": "private, max-age=31536000, immutable",
    },
  })
}
