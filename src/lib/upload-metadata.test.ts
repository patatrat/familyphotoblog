import { expect, it } from "vitest"
import { parseExifDate, parseSha256 } from "./upload-metadata"

it("parses raw EXIF dates as local time", () => {
  expect(parseExifDate("2024:12:25 10:30:05")).toEqual(new Date(2024, 11, 25, 10, 30, 5))
})

it.each([null, "", "junk", "0000:00:00 00:00:00", "2024:13:01 00:00:00"])("rejects date %s", (raw) => {
  expect(parseExifDate(raw)).toBeNull()
})

it("only accepts well-formed SHA-256 hashes", () => {
  expect(parseSha256("a".repeat(64))).toBe("a".repeat(64))
  expect(parseSha256("a".repeat(63))).toBeNull()
  expect(parseSha256("Z".repeat(64))).toBeNull()
  expect(parseSha256(null)).toBeNull()
})
