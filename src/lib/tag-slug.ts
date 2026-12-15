/**
 * Turn a tag name into the key used in links and to spot duplicate tags.
 * Accents on Latin letters are dropped ("Māori" → "maori"); other scripts are kept.
 * Names with no letters or numbers (e.g. "🎉") keep their symbols so they stay distinct.
 * Returns "" only if the name has nothing visible in it.
 */
export function toSlug(name: string): string {
  const cleaned = name
    .normalize("NFKD")
    // Accents, and the invisible characters that switch emoji between text and colour style
    .replace(/[̀-ͯ︎️]/g, "")
    .normalize("NFC")
    .toLowerCase()
    .trim()

  const slug = cleaned.replace(/[^\p{L}\p{N}\p{M}]+/gu, "-").replace(/^-|-$/g, "")
  return slug || cleaned.replace(/\s+/g, "-")
}
