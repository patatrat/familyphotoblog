// @vitest-environment node
import { expect, it } from "vitest";
import { pathnameOf } from "./lib/backup-store.mjs";
import { contentTypeOf, planRestore } from "./restore-blobs.mjs";

it("restores only missing files that the database still refers to", () => {
  const plan = planRestore({
    needed: ["live", "missing", "missing", "lost", "new", "changed"],
    live: new Map([["live", 1], ["new", 1], ["changed", 1], ["unused", 1]]),
    backup: new Map([["live", 1], ["missing", 1], ["changed", 2], ["deleted-photo", 1]]),
  });
  expect(plan).toEqual({
    present: ["live", "new", "changed"],
    toRestore: ["missing"],
    lost: ["lost"],
    notBackedUp: ["new"],
    sizeMismatch: ["changed"],
  });
});

it("matches database URLs to file names and types", () => {
  expect(pathnameOf("https://s.private.blob.vercel-storage.com/photos/a%20b-mid.webp")).toBe("photos/a b-mid.webp");
  expect(contentTypeOf("photos/a-mid.webp")).toBe("image/webp");
  expect(contentTypeOf("photos/a.JPG")).toBe("image/jpeg");
});
