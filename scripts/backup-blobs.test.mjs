// @vitest-environment node
import { expect, it } from "vitest";
import { findDeleted } from "./backup-blobs.mjs";

const backup = ["a", "b", "c", "d", "e", "f", "g", "h"];

it("picks only files gone from both the store and the database", () => {
  const live = new Map(["a", "b", "c", "d", "e", "f"].map((p) => [p, {}]));
  expect(findDeleted({ backup, live, needed: ["a", "b", "g"] })).toEqual(["h"]);
});

it("keeps the backup if the store is emptied but the database still needs the files", () => {
  expect(findDeleted({ backup, live: new Map(), needed: backup })).toEqual([]);
});

it("stops when an unusual number of files are gone, unless told to go ahead", () => {
  const gone = { backup, live: new Map(), needed: ["a"] };
  expect(() => findDeleted(gone)).toThrow("none were moved");
  expect(findDeleted({ ...gone, allowMany: true })).toHaveLength(7);
});
