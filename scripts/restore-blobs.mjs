#!/usr/bin/env node
/**
 * Restore photo files: S3 backup → Vercel Blob.
 *
 *   node scripts/restore-blobs.mjs           Check only: what is missing, and can it be restored?
 *   node scripts/restore-blobs.mjs --apply   Restore the missing files
 *   node scripts/restore-blobs.mjs --test 3  Copy 3 backups to temporary names, compare, delete the copies
 *
 * Restore the database first. Only files the database refers to are restored: the backup
 * also holds files from photos that were since deleted, and those should stay deleted.
 * Files already in the store are never overwritten, so it is safe to run again.
 *
 * Required env vars:
 *   DATABASE_URL           - Neon connection string (not needed for --test)
 *   BLOB_READ_WRITE_TOKEN  - Vercel Blob token of the store to restore into
 *   BACKUP_S3_BUCKET       - S3 bucket name
 *   AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_DEFAULT_REGION
 */

import { createHash, randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { del, list, put } from "@vercel/blob";
import {
  S3Client,
  GetObjectCommand,
  ListObjectsV2Command,
} from "@aws-sdk/client-s3";
import { Pool, neonConfig } from "@neondatabase/serverless";
import ws from "ws";

const S3_PREFIX = "blobs/";
const WORKERS = 5;

// The repo's Actions logs are public: no file names or counts there
const isPublicLog = !!process.env.GITHUB_ACTIONS;
const detail = (message) => {
  if (!isPublicLog) console.log(message);
};

/** The file's name in the store: the same in the DB's URLs, the store and the backup. */
export function pathnameOf(url) {
  return decodeURIComponent(new URL(url).pathname.slice(1));
}

/** Sort the files the database needs by what has to happen to them. Sizes are by pathname. */
export function planRestore({ needed, live, backup }) {
  const plan = { present: [], toRestore: [], lost: [], notBackedUp: [], sizeMismatch: [] };
  for (const pathname of new Set(needed)) {
    const isLive = live.has(pathname);
    const isBackedUp = backup.has(pathname);
    if (isLive) plan.present.push(pathname);
    else if (isBackedUp) plan.toRestore.push(pathname);
    else plan.lost.push(pathname);

    if (isLive && !isBackedUp) plan.notBackedUp.push(pathname);
    if (isLive && isBackedUp && live.get(pathname) !== backup.get(pathname)) {
      plan.sizeMismatch.push(pathname);
    }
  }
  return plan;
}

/** The backup doesn't record file types, and the site passes them on to the browser. */
export function contentTypeOf(pathname) {
  const types = { webp: "image/webp", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png" };
  return types[pathname.split(".").pop().toLowerCase()] ?? "application/octet-stream";
}

const sha256 = (data) => createHash("sha256").update(data).digest("hex");

function requireEnv(...names) {
  const missing = names.filter((name) => !process.env[name]);
  if (missing.length > 0) throw new Error(`Missing required env vars: ${missing.join(", ")}`);
}

async function main() {
  const { values: args } = parseArgs({
    options: { apply: { type: "boolean" }, test: { type: "string" } },
  });
  if (args.apply && args.test !== undefined) throw new Error("Use --apply or --test, not both");
  requireEnv("BLOB_READ_WRITE_TOKEN", "BACKUP_S3_BUCKET");

  const token = process.env.BLOB_READ_WRITE_TOKEN;
  const Bucket = process.env.BACKUP_S3_BUCKET;
  const s3 = new S3Client({ region: process.env.AWS_DEFAULT_REGION ?? "ap-southeast-2" });

  async function listBackup() {
    const sizes = new Map();
    let ContinuationToken;
    do {
      const res = await s3.send(
        new ListObjectsV2Command({ Bucket, Prefix: S3_PREFIX, ContinuationToken })
      );
      for (const obj of res.Contents ?? []) sizes.set(obj.Key.slice(S3_PREFIX.length), obj.Size);
      ContinuationToken = res.NextContinuationToken;
    } while (ContinuationToken);
    return sizes;
  }

  async function listLive() {
    const blobs = new Map();
    let cursor;
    do {
      const res = await list({ cursor, limit: 1000, token });
      for (const blob of res.blobs) blobs.set(blob.pathname, blob);
      cursor = res.cursor;
    } while (cursor);
    return blobs;
  }

  async function readBackup(pathname) {
    const res = await s3.send(new GetObjectCommand({ Bucket, Key: S3_PREFIX + pathname }));
    return Buffer.from(await res.Body.transformToByteArray());
  }

  async function readLive(url) {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) throw new Error(`HTTP ${res.status} from Vercel`);
    return { body: Buffer.from(await res.arrayBuffer()), type: res.headers.get("content-type") };
  }

  // Fails rather than overwrites if the name is already taken
  const writeLive = (pathname, body, type) =>
    put(pathname, body, {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: false,
      contentType: type,
      token,
    });

  async function readNeeded() {
    neonConfig.webSocketConstructor = ws;
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    try {
      const { rows } = await pool.query('SELECT "thumbnailUrl", "midSizeUrl", "blobUrl" FROM "Photo"');
      return rows.flatMap((row) => Object.values(row)).filter(Boolean);
    } finally {
      await pool.end();
    }
  }

  async function test() {
    const count = Number(args.test);
    if (!Number.isInteger(count) || count < 1) throw new Error("--test needs a number, e.g. --test 3");

    const [backup, live] = await Promise.all([listBackup(), listLive()]);
    // Only files that are still live, so the copies can be compared with the real thing
    const sample = [...backup.keys()]
      .filter((pathname) => live.has(pathname))
      .sort(() => Math.random() - 0.5)
      .slice(0, count);
    if (sample.length < count) throw new Error("Not enough backed-up files to test with");

    const folder = `restore-test/${randomUUID()}`;
    const copies = [];
    try {
      for (const [i, pathname] of sample.entries()) {
        const saved = await readBackup(pathname);
        const type = contentTypeOf(pathname);
        const copy = await writeLive(`${folder}/${pathname}`, saved, type);
        copies.push(copy.url);

        const [restored, original] = await Promise.all([
          readLive(copy.url),
          readLive(live.get(pathname).url),
        ]);
        if (sha256(restored.body) !== sha256(saved)) throw new Error("Restored copy differs from the backup");
        if (sha256(restored.body) !== sha256(original.body)) throw new Error("Restored copy differs from the live file");
        if (restored.type !== original.type) {
          throw new Error(`Restored copy has type ${restored.type}, the live file has ${original.type}`);
        }
        detail(`  ${pathname}`);
        console.log(`Test file ${i + 1}: restored copy is identical to the live file (${restored.type})`);
      }
    } finally {
      // Exactly the copies made above, nothing else
      if (copies.length > 0) await del(copies, { token });
    }
    const { blobs: left } = await list({ prefix: `${folder}/`, token });
    if (left.length > 0) throw new Error(`Temporary copies were not deleted from ${folder}/`);
    console.log("Restore test passed, temporary copies deleted");
  }

  async function restore() {
    requireEnv("DATABASE_URL");
    const [neededUrls, backup, live] = await Promise.all([readNeeded(), listBackup(), listLive()]);
    if (neededUrls.length === 0) throw new Error("The database has no photos. Restore the database first");

    const plan = planRestore({
      needed: neededUrls.map(pathnameOf),
      live: new Map([...live].map(([pathname, blob]) => [pathname, blob.size])),
      backup,
    });

    detail(`${plan.present.length} files in the store, ${plan.toRestore.length} to restore`);
    const problems = [
      ["missing from both the store and the backup", plan.lost],
      ["in the store but not backed up", plan.notBackedUp],
      ["a different size in the store and the backup", plan.sizeMismatch],
    ].filter(([, files]) => files.length > 0);
    for (const [label, files] of problems) {
      console.error(`Problem: some files are ${label}`);
      files.forEach((pathname) => detail(`  ${pathname}`));
    }

    let failed = 0;
    let storeUrl = live.get(plan.present[0])?.url;
    if (args.apply) {
      const queue = [...plan.toRestore];
      const worker = async () => {
        for (let pathname; (pathname = queue.shift()); ) {
          try {
            const body = await readBackup(pathname);
            storeUrl = (await writeLive(pathname, body, contentTypeOf(pathname))).url;
            detail(`  ✓ ${pathname}`);
          } catch (err) {
            failed++;
            console.error(isPublicLog ? "  ✗ a file failed to restore" : `  ✗ ${pathname}: ${err.message}`);
          }
        }
      };
      await Promise.all(Array.from({ length: WORKERS }, worker));
      detail(`Restored ${plan.toRestore.length - failed}, failed ${failed}`);
    } else if (plan.toRestore.length > 0) {
      console.log("Some files need restoring. Run again with --apply to restore them");
    }

    // A new store has a new address, but the database still holds the old one
    const origin = storeUrl && new URL(storeUrl).origin;
    if (origin && neededUrls.some((url) => new URL(url).origin !== origin)) {
      console.log("\nThe database points to a different Blob store. Once every file is restored, run:\n");
      for (const column of ["thumbnailUrl", "midSizeUrl", "blobUrl"]) {
        detail(`UPDATE "Photo" SET "${column}" = regexp_replace("${column}", '^https://[^/]+', '${origin}');`);
      }
    }

    if (problems.length > 0 || failed > 0) process.exitCode = 1;
    else if (args.apply || plan.toRestore.length === 0) {
      console.log("Every photo file in the database is in the store and backed up");
    }
  }

  await (args.test !== undefined ? test() : restore());
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((err) => {
    console.error("Fatal:", err.message);
    process.exit(1);
  });
}
