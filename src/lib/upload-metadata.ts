/** Parse a raw EXIF date in server-local time, the same way exifr does for directly uploaded photos. */
export function parseExifDate(raw: unknown): Date | null {
  if (typeof raw !== "string") return null
  const match = raw.match(/^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})/)
  if (!match) return null
  const [year, month, day, hour, minute, second] = match.slice(1).map(Number)
  if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) return null
  return new Date(year, month - 1, day, hour, minute, second)
}

export function parseSha256(raw: unknown): string | null {
  return typeof raw === "string" && /^[0-9a-f]{64}$/.test(raw) ? raw : null
}
