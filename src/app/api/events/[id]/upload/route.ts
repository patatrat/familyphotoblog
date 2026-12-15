import { NextRequest, NextResponse } from "next/server"
import { createHash } from "crypto"
import { put } from "@vercel/blob"
import sharp from "sharp"
import exifr from "exifr"
import { db } from "@/lib/db"
import { auth } from "@/auth"
import { deleteFiles } from "@/lib/delete-content"
import { Prisma } from "@/generated/prisma/client"
import { parseExifDate, parseSha256 } from "@/lib/upload-metadata"

// WASM HEIC decode + large file processing can be slow on cold starts
export const maxDuration = 30

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: eventId } = await params

    // Check auth directly — don't use requireAdmin() since redirect() throws in route handlers
    const session = await auth()
    const user = session?.user as { id?: string; role?: string; approved?: boolean } | undefined
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }
    const isAdmin = user.role === "ADMIN"
    if (!isAdmin && !user.approved) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { getSettings } = await import("@/lib/settings")
    if (!isAdmin) {
      const settings = await getSettings()
      if (!settings.userPhotosEnabled) {
        return NextResponse.json({ error: "Photo uploads are not enabled." }, { status: 403 })
      }
    }

    const event = await db.event.findUnique({ where: { id: eventId } })
    if (!event) {
      return NextResponse.json({ error: "Event not found" }, { status: 404 })
    }
    if (event.status !== "PUBLISHED" && !isAdmin) {
      return NextResponse.json({ error: "Event not found" }, { status: 404 })
    }

    const formData = await req.formData()
    const file = formData.get("file") as File | null
    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 })
    }

    const ext = file.name.split(".").pop()?.toLowerCase() ?? ""
    const IMAGE_EXTS = new Set(["jpg", "jpeg", "png", "gif", "webp", "avif", "tiff", "tif", "heic", "heif"])
    const isImage = file.type.startsWith("image/") || IMAGE_EXTS.has(ext)
    if (!isImage) {
      return NextResponse.json({ error: "File must be an image" }, { status: 400 })
    }

    const buffer = Buffer.from(await file.arrayBuffer())

    // Hash of the original bytes. Photos shrunk in the browser (see prepare-upload.ts)
    // send the original's hash, so duplicates are still caught.
    const hash =
      parseSha256(formData.get("originalHash")) ??
      createHash("sha256").update(buffer).digest("hex")
    const existing = await db.photo.findFirst({ where: { eventId, hash } })
    if (existing) {
      return NextResponse.json({ duplicate: true })
    }

    // Extract EXIF date before any conversion strips it
    let takenAt: Date | null = parseExifDate(formData.get("originalTakenAt"))
    if (!takenAt) {
      try {
        const exif = await exifr.parse(buffer, ["DateTimeOriginal", "CreateDate"])
        const raw = exif?.DateTimeOriginal ?? exif?.CreateDate
        if (raw instanceof Date && !isNaN(raw.getTime())) {
          takenAt = raw
        }
      } catch {
        // Non-critical — some images have no EXIF
      }
    }

    // Vercel's sharp binary includes libheif but without the HEVC codec that Apple HEIC requires.
    // Convert HEIC/HEIF to JPEG first using heic-convert (WASM libheif with HEVC support).
    let processBuffer = buffer
    if (ext === "heic" || ext === "heif" || file.type === "image/heic" || file.type === "image/heif") {
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const heicConvert = require("heic-convert") as (opts: { buffer: Buffer; format: string; quality: number }) => Promise<ArrayBuffer>
        const converted = await heicConvert({ buffer, format: "JPEG", quality: 0.95 })
        processBuffer = Buffer.from(converted)
      } catch (heicErr) {
        const heicMsg = heicErr instanceof Error ? heicErr.message : String(heicErr)
        console.error(`[upload] HEIC conversion failed for "${file.name}" (${file.size} bytes): ${heicMsg}`)
        return NextResponse.json({ error: "Could not process HEIC file. Please convert to JPEG and try again." }, { status: 422 })
      }
    }

    const baseName = `${eventId}/${Date.now()}-${Math.random().toString(36).slice(2)}`

    // Sharp strips EXIF by default; .rotate() applies EXIF orientation before stripping
    // WebP saves ~30% over JPEG at equivalent quality. Quality 80/82 is visually lossless at these sizes.
    // Original is not stored — this is a sharing site, not a backup service
    const [thumbBuf, midBuf] = await Promise.all([
      sharp(processBuffer).rotate().resize({ width: 400, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer(),
      sharp(processBuffer).rotate().resize({ width: 1200, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer(),
    ])

    const uploads = await Promise.allSettled([
      put(`photos/${baseName}-thumb.webp`, thumbBuf, { access: "private", contentType: "image/webp" }),
      put(`photos/${baseName}-mid.webp`, midBuf, { access: "private", contentType: "image/webp" }),
    ])

    let photo
    try {
      const [thumb, mid] = uploads
      if (thumb.status === "rejected") throw thumb.reason
      if (mid.status === "rejected") throw mid.reason

      photo = await db.photo.create({
        data: {
          eventId,
          uploadedBy: user.id,
          thumbnailUrl: thumb.value.url,
          midSizeUrl: mid.value.url,
          takenAt,
          // sortOrder is Int — store Unix seconds (not ms) to stay within 32-bit range
          sortOrder: Math.floor((takenAt ? takenAt.getTime() : Date.now()) / 1000),
          hash,
          status: isAdmin ? "VISIBLE" : "PENDING",
        },
      })
    } catch (err) {
      const dbError = err instanceof Prisma.PrismaClientKnownRequestError ? err.code : null
      // Same photo uploaded twice at once: both pass the check above, and the
      // unique (eventId, hash) constraint stops the second
      const isDuplicate = dbError === "P2002"
      const eventDeleted = dbError === "P2003"

      // Only clean up when the row definitely wasn't saved. After e.g. a dropped
      // connection it might have been, and it would need these files.
      if (isDuplicate || eventDeleted || uploads.some((u) => u.status === "rejected")) {
        await deleteFiles(uploads.flatMap((u) => (u.status === "fulfilled" ? [u.value.url] : [])))
      }
      if (isDuplicate) return NextResponse.json({ duplicate: true })
      throw err
    }

    return NextResponse.json({
      photoId: photo.id,
      thumbnailUrl: photo.thumbnailUrl,
      pending: !isAdmin,
    })
  } catch (err) {
    console.error("[upload] error:", err)
    return NextResponse.json({ error: "Upload failed. Please try again." }, { status: 500 })
  }
}
