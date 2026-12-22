# Family Photos

A private, invite-only photo blog for the Radomski family. Built around "events" (e.g. Christmas 2024) that contain photos, comments, and emoji reactions. Only authenticated, approved family members can see anything.

**Production:** [photos.radomski.co.nz](https://photos.radomski.co.nz)  
**Pre-merge testing:** Vercel preview deployments on every PR

---

## Stack

| Layer | Technology |
|-------|-----------|
| Framework | Next.js (App Router, TypeScript) |
| Database | Neon (Postgres) via Prisma ORM |
| File storage | Vercel Blob (private store, auth-gated proxy) |
| Auth | Auth.js v5 — magic link (no passwords) |
| Email | Forward Email (SMTP) |
| Image processing | sharp — EXIF strip, thumbnail (400px), mid-size (1200px) |
| Styling | Tailwind CSS |
| DNS / CDN | Cloudflare |
| Hosting | Vercel (production + PR previews) |

---

## Features

- **Magic link auth** — sign up with name, email, and a family passphrase; log in with email only
- **Admin approval** — new signups require admin approval before they can view anything; toggle on/off
- **Events** — create, draft, tag, publish, unpublish, and delete photo albums; user-submitted events require approval
- **Bulk photo upload** — concurrent (3 workers), progress counter, cancel button, duplicate detection (SHA-256)
- **HEIC support** — iOS HEIC photos converted server-side before processing
- **Photos** — automatic EXIF stripping, thumbnail generation, sorted by time taken; user-submitted photos require approval
- **Lightbox** — full photo viewer with keyboard/swipe navigation, uploader attribution
- **Comments & reactions** — per-photo comments and 6 emoji reactions with hover tooltips showing who reacted
- **Photo reporting** — any member can flag a photo; admin reviews and deletes or restores
- **Tag filtering** — events tagged and filterable on the home page
- **Archive page** — all events grouped by year
- **Dark mode** — matches radomski.co.nz; localStorage persistence, anti-flash inline script
- **Email notifications** — new event published emails; per-user opt-out in /account
- **Admin panel** — user management, site settings, removal queue, event/photo approval queues
- **Security headers** — CSP, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy
- **Auth-gated blob proxy** — photo URLs never exposed; session + approval checked on every request

---

## Local Development

### Prerequisites

- Node.js 20+
- A Neon Postgres database
- A Vercel Blob store (private)
- An SMTP server (Forward Email or similar)

### Setup

```bash
# Install dependencies
npm install

# Copy and fill in environment variables
cp .env.example .env.local

# Run database migrations
npx prisma migrate dev

# Seed an admin user
npm run seed

# Start the dev server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Environment Variables

See [`.env.example`](.env.example) for all required variables with descriptions.

| Variable | Purpose |
|----------|---------|
| `DATABASE_URL` | Neon pooled connection string (app runtime) |
| `DATABASE_DIRECT_URL` | Neon direct connection string (migrations only) |
| `BLOB_READ_WRITE_TOKEN` | Vercel Blob token |
| `AUTH_SECRET` | NextAuth secret (`openssl rand -base64 32`) |
| `AUTH_TRUST_HOST` | Set to `true` on Vercel |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | SMTP server for magic links and notifications |
| `EMAIL_FROM` | Sender address for magic link emails |
| `NEXT_PUBLIC_APP_URL` | Public URL (e.g. `https://photos.radomski.co.nz`) |
| `SIGNUP_PASSPHRASE` | Family passphrase required on signup |
| `ADMIN_EMAIL`, `ADMIN_NAME` | Admin account created by the seed script |

---

## Project Structure

```
/
├── prisma/
│   ├── schema.prisma          # Data model
│   └── migrations/            # Migration history
├── scripts/
│   └── vercel-ignored-build-step.sh  # Skips Vercel builds for dependabot PRs
├── src/
│   ├── app/
│   │   ├── actions/           # Server actions (events, photos, auth, admin)
│   │   ├── admin/             # Admin panel pages
│   │   ├── api/               # API routes (blob proxy, photo upload, auth)
│   │   ├── (auth)/            # Sign in / sign up pages
│   │   └── events/[id]/       # Event page + edit page + photo grid
│   ├── components/            # Shared UI components (Nav)
│   └── lib/                   # Utilities (db, session, blob-url, tags, settings)
└── next.config.ts
```

---

## Deployment

One Vercel project, deployed from `main`:

| Branch | Project | URL |
|--------|---------|-----|
| `main` | familyphotoblog | photos.radomski.co.nz |

**Workflow:** develop on feature branch → open PR → CI runs (lint, typecheck, unit tests) and Vercel builds a preview deployment → click around the preview URL → merge to `main` → production deploys automatically.

`prisma migrate deploy` runs as part of `npm run build` **only on production builds** (guarded by `VERCEL_ENV` in `scripts/migrate-deploy-production.mjs`). Preview and local builds never apply migrations. Note: preview deployments connect to the production database at runtime, so a PR that adds a migration will not be fully functional on its preview URL — test schema changes locally instead.

After deploying to a new environment, run the seed script to create the initial admin user:

```bash
npm run seed
```

### Vercel Ignored Build Step

Set `scripts/vercel-ignored-build-step.sh` as the "Ignored Build Step" command in Vercel project settings to skip builds triggered by Dependabot PRs (they lack env vars and must not run migrations).

---

## Backups

Daily backups run via `.github/workflows/backup.yml` at 01:00 UTC:

- **Database (IN9):** `pg_dump --format=custom`, checked against the live row counts, then uploaded to `s3://bucket/db/photos-YYYY-MM-DD.dump` with `STANDARD_IA` storage class.
- **Blobs (IN10):** Incremental sync of all Vercel Blob objects to `s3://bucket/blobs/`. Only new blobs are uploaded on each run; existing ones are skipped. Backups of files deleted from the site move to `s3://bucket/deleted/`, as long as the files are gone from both Vercel Blob and the database. If over a quarter of the files are gone at once, nothing is moved and the run fails.
- **Expiry:** S3 lifecycle rules delete dumps after 90 days and everything in `deleted/` after 30 days (see below).
- **Monitoring:** Healthchecks.io emails if a backup fails or never runs. GitHub disables the schedule after 60 days without repo activity; turn it back on with `gh workflow enable "Daily Backup"`.

### Required GitHub Actions secrets

| Secret | Value |
|--------|-------|
| `BACKUP_DATABASE_DIRECT_URL` | Neon direct (non-pooler) connection string for the read-only `backup_reader` login (see below) |
| `BLOB_READ_WRITE_TOKEN` | Vercel Blob token (already set for CI) |
| `BACKUP_S3_BUCKET` | S3 bucket name |
| `BACKUP_AWS_ACCESS_KEY_ID` | AWS IAM key with `s3:PutObject`, `s3:GetObject`, `s3:ListBucket` on the backup bucket, and `s3:DeleteObject` on `blobs/*` only |
| `BACKUP_AWS_SECRET_ACCESS_KEY` | AWS IAM secret |
| `BACKUP_AWS_REGION` | AWS region, e.g. `ap-southeast-2` |
| `BACKUP_HEALTHCHECK_URL` | Healthchecks.io ping URL. Set the check to a 1 day period with 12 hours grace, as GitHub often starts scheduled runs hours late |

### Read-only database login

Backups use their own login, so a leaked secret can't change or delete anything. Create it in Neon's SQL Editor, as roles added with Neon's "Add role" button can also change data. Do this again after restoring into a new database.

```sql
CREATE ROLE backup_reader WITH LOGIN PASSWORD 'PASSWORD'; -- openssl rand -hex 24
GRANT USAGE ON SCHEMA public TO backup_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO backup_reader;
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO backup_reader;
-- Tables added later
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO backup_reader;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON SEQUENCES TO backup_reader;
```

The daily backup shows a warning if its login can change data.

### Required S3 lifecycle rules

The scripts never delete a backup for good; these rules do. In the AWS console: bucket → Management → Lifecycle rules.

| Prefix | Expire current versions after |
|--------|-------|
| `db/` | 90 days |
| `deleted/` | 30 days |

If bucket versioning is on, expired and moved files are kept as old versions. Add a third rule for the whole bucket that permanently deletes noncurrent versions after 7 days.

### Restoring the database

```bash
# Download the dump
aws s3 cp s3://your-bucket/db/photos-YYYY-MM-DD.dump ./restore.dump

# Restore into a target database (needs pg_restore 17 or newer; --clean replaces existing tables)
pg_restore --clean --if-exists --no-owner --no-privileges \
  -d "postgresql://USER:PASSWORD@host/dbname?sslmode=require" \
  ./restore.dump
```

Last test restore: 15 December 2026, into an empty Postgres 17 database. All 15 tables matched production exactly.

### Restoring photo files

Restore the database first: only files it refers to are restored, so photos people have deleted stay deleted. If you restore an older database, its photos can be restored for up to 30 days after they were deleted. Existing files are never overwritten, and it is safe to run again if some files fail.

Set `DATABASE_URL`, `BLOB_READ_WRITE_TOKEN` (for the store you're restoring into), `BACKUP_S3_BUCKET`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` and `AWS_DEFAULT_REGION`, then:

```bash
# Check what's missing, without changing anything
node scripts/restore-blobs.mjs

# Restore the missing files
node scripts/restore-blobs.mjs --apply
```

A new Blob store has a different address from the one saved in the database. If so, the script prints the SQL to update it.

To test the backups without touching existing photos, run `gh workflow run "Photo Restore Test"`. It checks every photo file is backed up, restores 3 as temporary copies, compares them with the live files, then deletes the copies. Last passed: 15 December 2026.

---

## Testing

```bash
# Type check
npx tsc --noEmit

# Lint
npm run lint

# Unit tests
npm run test
```

### Browser tests (Playwright)

```bash
npx playwright install chromium   # first time only
npm run test:e2e
```

This builds the site and runs it with a throwaway database, photo store and mail server (`playwright/server.mjs`), so there is nothing to set up and it can't reach live data. It takes about a minute, and also runs on every PR.

If a test fails in CI, download `playwright-report` from the workflow run, unzip it and run `npx playwright show-report <folder>` to step through what happened.

---

## Known Vulnerabilities

See "Known npm audit vulnerabilities" in [CLAUDE.md](CLAUDE.md).
