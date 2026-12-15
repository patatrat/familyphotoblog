/** Shared by backup-blobs.mjs and restore-blobs.mjs. */

import { list } from "@vercel/blob";
import { ListObjectsV2Command } from "@aws-sdk/client-s3";
import { Pool, neonConfig } from "@neondatabase/serverless";
import ws from "ws";

/** Backups of current photo files. */
export const BACKUP_PREFIX = "blobs/";
/** Backups of files since deleted from the site. An S3 lifecycle rule empties this after 30 days. */
export const DELETED_PREFIX = "deleted/blobs/";

// The repo's Actions logs are public: no file names or counts there
export const isPublicLog = !!process.env.GITHUB_ACTIONS;
export function detail(message) {
  if (!isPublicLog) console.log(message);
}

export function requireEnv(...names) {
  const missing = names.filter((name) => !process.env[name]);
  if (missing.length > 0) throw new Error(`Missing required env vars: ${missing.join(", ")}`);
}

/** The file's name in the store: the same in the DB's URLs, the store and the backup. */
export function pathnameOf(url) {
  return decodeURIComponent(new URL(url).pathname.slice(1));
}

/** Sizes of the backed-up files under a prefix, by pathname. */
export async function listBackup(s3, Bucket, Prefix) {
  const sizes = new Map();
  let ContinuationToken;
  do {
    const res = await s3.send(new ListObjectsV2Command({ Bucket, Prefix, ContinuationToken }));
    for (const obj of res.Contents ?? []) sizes.set(obj.Key.slice(Prefix.length), obj.Size);
    ContinuationToken = res.NextContinuationToken;
  } while (ContinuationToken);
  return sizes;
}

/** Files in the Vercel Blob store, by pathname. */
export async function listLive(token) {
  const blobs = new Map();
  let cursor;
  do {
    const res = await list({ cursor, limit: 1000, token });
    for (const blob of res.blobs) blobs.set(blob.pathname, blob);
    cursor = res.cursor;
  } while (cursor);
  return blobs;
}

/** URLs of every file the database refers to. */
export async function readDatabaseUrls() {
  requireEnv("DATABASE_URL");
  neonConfig.webSocketConstructor = ws;
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const { rows } = await pool.query('SELECT "thumbnailUrl", "midSizeUrl", "blobUrl" FROM "Photo"');
    const urls = rows.flatMap((row) => Object.values(row)).filter(Boolean);
    if (urls.length === 0) throw new Error("The database has no photos, so something is wrong with it");
    return urls;
  } finally {
    await pool.end();
  }
}
