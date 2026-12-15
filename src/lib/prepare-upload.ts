// Vercel rejects request bodies over 4.5 MB before they reach the upload route
export const MAX_UPLOAD_BYTES = 4_000_000

// The server stores at most 1200px wide, so shrinking to these loses nothing visible
const WIDTHS = [2400, 1800, 1200]

/**
 * Build the upload body, shrinking photos too big for Vercel's limit.
 * Shrinking re-encodes the image, which drops EXIF and changes its hash, so the
 * original's date taken and hash are sent alongside.
 */
export async function buildUploadForm(file: File): Promise<FormData> {
  const form = new FormData()
  if (file.size <= MAX_UPLOAD_BYTES) {
    form.append("file", file)
    return form
  }

  const [shrunk, takenAt, hash] = await oneAtATime(async () => [
    await shrinkImage(file),
    await readDateTaken(file),
    await sha256Hex(file),
  ] as const)

  form.append("file", shrunk)
  form.append("originalHash", hash)
  if (takenAt) form.append("originalTakenAt", takenAt)
  return form
}

// Decoding a 48MP photo takes ~200MB, so never do several at once on a phone
let queue: Promise<unknown> = Promise.resolve()
function oneAtATime<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task)
  queue = result.catch(() => {})
  return result
}

async function shrinkImage(file: File): Promise<File> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" })
  } catch {
    // e.g. HEIC outside Safari
    throw new Error("too large, and this browser can't shrink it. Please convert it to JPEG or make it smaller.")
  }

  try {
    for (const maxWidth of WIDTHS) {
      const scale = Math.min(1, maxWidth / bitmap.width)
      const canvas = document.createElement("canvas")
      canvas.width = Math.round(bitmap.width * scale)
      canvas.height = Math.round(bitmap.height * scale)
      const ctx = canvas.getContext("2d")
      if (!ctx) break
      ctx.fillStyle = "#fff" // JPEG has no transparency
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.imageSmoothingQuality = "high"
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", 0.92)
      )
      if (blob && blob.size <= MAX_UPLOAD_BYTES) {
        return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" })
      }
    }
  } finally {
    bitmap.close()
  }
  throw new Error("too large to upload.")
}

/** Raw EXIF string ("2024:12:25 10:00:00"), left unparsed so the server treats it like any other photo's. */
async function readDateTaken(file: File): Promise<string | null> {
  try {
    const { default: exifr } = await import("exifr")
    const exif = await exifr.parse(file, {
      pick: ["DateTimeOriginal", "CreateDate"],
      reviveValues: false,
    })
    const raw = exif?.DateTimeOriginal ?? exif?.CreateDate
    return typeof raw === "string" ? raw : null
  } catch {
    return null // Non-critical: many images have no EXIF
  }
}

async function sha256Hex(file: File): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer())
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("")
}
