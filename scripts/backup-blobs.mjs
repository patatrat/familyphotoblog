#!/usr/bin/env node
/**
 * Incremental Vercel Blob → S3 backup.
 *
 * 1. Uploads files that aren't in S3 yet.
 * 2. Moves backups of files deleted from the site to deleted/, so photos people asked to
 *    remove don't stay in S3 forever. This script never deletes a file for good: an S3
 *    lifecycle rule empties deleted/ after 30 days. Until then restore-blobs.mjs can use it.
 *
 * Required env vars:
 *   DATABASE_URL           - Neon connection string (read only)
 *   BLOB_READ_WRITE_TOKEN  - Vercel Blob token
 *   BACKUP_S3_BUCKET       - S3 bucket name
 *   AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_DEFAULT_REGION
 * Optional:
 *   ALLOW_MANY_DELETED     - "true" to go ahead when an unusual number of files were deleted
 */

import { pathToFileURL } from "node:url";
import {
  S3Client,
  CopyObjectCommand,
  DeleteObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import {
  BACKUP_PREFIX,
  DELETED_PREFIX,
  detail,
  isPublicLog,
  listBackup,
  listLive,
  pathnameOf,
  readDatabaseUrls,
  requireEnv,
} from "./lib/backup-store.mjs";

/** More than this share of the backup disappearing at once looks like a fault, not a deletion. */
const MAX_DELETED_SHARE = 0.25;

/**
 * Backups of files that are gone from both the store and the database. Needing both means
 * that losing either one by accident can't empty the backup.
 */
export function findDeleted({ backup, live, needed, allowMany = false }) {
  const neededSet = new Set(needed);
  const deleted = [...backup].filter((pathname) => !live.has(pathname) && !neededSet.has(pathname));
  if (!allowMany && deleted.length > backup.length * MAX_DELETED_SHARE) {
    throw new Error(
      "Over a quarter of the backed-up files are gone from the site, so none were moved. If you " +
        'deleted them on purpose, run: gh workflow run "Daily Backup" -f allow_many_deleted=true'
    );
  }
  return deleted;
}

async function withRetry(label, action) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await action();
    } catch (err) {
      if (attempt === 3) throw err;
      detail(`  ↻ ${label}: ${err.message} (retry ${attempt}/2)`);
      await new Promise((r) => setTimeout(r, attempt * 2000));
    }
  }
}

async function main() {
  requireEnv("DATABASE_URL", "BLOB_READ_WRITE_TOKEN", "BACKUP_S3_BUCKET");
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  const Bucket = process.env.BACKUP_S3_BUCKET;
  const s3 = new S3Client({ region: process.env.AWS_DEFAULT_REGION ?? "ap-southeast-2" });

  /** Run an action for each file, carrying on past failures. Returns how many failed. */
  async function forEachFile(pathnames, action) {
    let failed = 0;
    for (const pathname of pathnames) {
      try {
        await withRetry(pathname, () => action(pathname));
        detail(`  ✓ ${pathname}`);
      } catch (err) {
        failed++;
        // err.name is safe to show publicly (e.g. AccessDenied); messages can include file names
        console.error(isPublicLog ? `  ✗ a file failed: ${err.name}` : `  ✗ ${pathname}: ${err.message}`);
      }
    }
    return failed;
  }

  const backup = await listBackup(s3, Bucket, BACKUP_PREFIX);
  const live = await listLive(token);

  const toUpload = [...live.keys()].filter((pathname) => !backup.has(pathname));
  detail(`${live.size} files in the store, ${toUpload.length} to back up`);
  const uploadsFailed = await forEachFile(toUpload, async (pathname) => {
    const blob = live.get(pathname);
    const res = await fetch(blob.url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) throw new Error(`HTTP ${res.status} from Vercel`);
    await s3.send(
      new PutObjectCommand({
        Bucket,
        Key: BACKUP_PREFIX + pathname,
        Body: Buffer.from(await res.arrayBuffer()),
        ContentType: res.headers.get("content-type") ?? "application/octet-stream",
        StorageClass: "STANDARD_IA",
        Metadata: {
          "vercel-url": blob.url,
          "blob-size": String(blob.size),
          "blob-uploaded-at": blob.uploadedAt?.toISOString() ?? "",
        },
      })
    );
  });
  if (uploadsFailed === 0) console.log("Every file in the store is backed up");

  const deleted = findDeleted({
    backup: [...backup.keys()],
    live,
    needed: (await readDatabaseUrls()).map(pathnameOf),
    allowMany: process.env.ALLOW_MANY_DELETED === "true",
  });
  // Copying again would restart the 30 days, so skip files already copied by a run that
  // failed before it could remove the original
  const alreadyMoved = await listBackup(s3, Bucket, DELETED_PREFIX);
  detail(`${deleted.length} backups of deleted files to move`);
  const movesFailed = await forEachFile(deleted, async (pathname) => {
    const Key = BACKUP_PREFIX + pathname;
    if (!alreadyMoved.has(pathname)) {
      await s3.send(
        new CopyObjectCommand({
          Bucket,
          Key: DELETED_PREFIX + pathname,
          CopySource: encodeURIComponent(`${Bucket}/${Key}`),
          StorageClass: "STANDARD_IA",
        })
      );
      alreadyMoved.set(pathname, backup.get(pathname));
    }
    await s3.send(new DeleteObjectCommand({ Bucket, Key }));
  });
  if (movesFailed === 0) console.log("No backups of deleted files are left outside deleted/");

  if (uploadsFailed + movesFailed > 0) process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((err) => {
    console.error("Fatal:", err.message);
    process.exit(1);
  });
}
