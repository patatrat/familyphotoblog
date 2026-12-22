# Family Photo Blog — Project Brief
**URL:** photos.radomski.co.nz  
**Owner:** Radomski family (private, invite-only)  
**Stack:** Next.js (App Router) · Neon (Postgres) · Vercel Blob · Forward Email · Cloudflare DNS  
**Repo:** GitHub (Codespaces dev environment)

---

## Vision

A private, family-focused photo blog. Users must be authenticated to see anything. Structured around "events" (e.g. Christmas 2024) that contain photos, comments, and reactions. Designed for ~50–200 users, predominantly NZ/AU-based, with low concurrency. This is a bespoke family tool, not a product — but should be built with open-source portability in mind (configurable storage, auth, email providers).

---

## Architecture

```
Browser → Cloudflare DNS/CDN → Vercel (Next.js App Router)
                                    ├── Neon Postgres     (users, events, photos, comments, reactions, tags)
                                    ├── Vercel Blob       (thumbnail + mid-size WebP versions; originals NOT stored)
                                    └── Forward Email     (magic links, notifications)
```

### Key Decisions (locked in)

**Database:** Neon (Postgres) with Prisma ORM for type-safe access and migrations in version control.

**Photo processing:** Server-side on upload using `sharp`.
- Upload hits a Next.js API route (`/api/events/[id]/upload`)
- EXIF date (`DateTimeOriginal`/`CreateDate`) extracted via `exifr` for sorting, then sharp strips all EXIF (privacy — GPS coordinates in phone photos); `.rotate()` applies orientation before stripping
- HEIC/HEIF converted to JPEG first via `heic-convert` (Vercel's sharp lacks the HEVC codec)
- sharp generates WebP: thumbnail (400px wide, q=80) + mid-size (1200px wide, q=82)
- **Originals are NOT stored** — this is a sharing site, not a backup service (`Photo.blobUrl` is a legacy nullable column)
- SHA-256 hash of original bytes stored for per-event duplicate detection
- Photos over 4 MB are shrunk in the browser first (`src/lib/prepare-upload.ts`), because Vercel rejects request bodies over 4.5 MB. The original's hash and date taken are sent alongside
- Rationale: instant page loads, controlled dimensions, cheaper than on-demand optimisation, EXIF strip in same pipeline; WebP saves ~30% bandwidth over JPEG

**Pre-merge testing:** Vercel preview deployments per PR (no separate staging environment).
- Each PR builds a preview at a unique URL on the production Vercel project — click around before merging
- `prisma migrate deploy` only runs on production builds (`VERCEL_ENV` guard in `scripts/migrate-deploy-production.mjs`), so previews can never alter the production schema; they do share the production DB at runtime
- Playwright browser tests run on every PR, and locally with `npm run test:e2e`. `playwright/server.mjs` starts the site with a throwaway database, photo store and mail server, so they need no setup or secrets and can't reach live data
- History: a separate staging project/branch existed until June 2026; removed as over-sized for a solo-dev family site

**Working process:** solo owner, so keep it light.
- Group small related changes into one PR. Use a separate PR for anything touching login, deletes, the database, backups or major dependency upgrades
- Until the family is invited, the owner tests on the live site: Claude may merge changes once CI passes, including visible ones. Check with the owner first on login, deletes, the database and backups
- Other accounts exist. Before anyone tests publishing, remind the owner to turn off new event emails (Admin → Settings). That doesn't stop mention emails
- When the family is invited: clear out test content, and go back to checking visible changes on a preview before merging
- No staging site, separate preview database, required reviewers or release versions

**Testing:** Vitest + React Testing Library + Playwright, used selectively.
- Access rules: `src/test/access.test.ts` checks who can call every server action. New actions must be listed there or the test fails
- Vitest/RTL: utility functions, auth helpers, image processing logic, components with real branching logic
- Playwright E2E: sign up, login, upload photo, view event, admin approval flows, phone gestures. Chrome only: Safari's own long-press behaviour needs a real iPhone or the simulator
- Philosophy: confidence on critical paths over coverage numbers

**Auth:** Auth.js (NextAuth v5) with email magic link provider.

**Region:** Vercel functions run in Sydney (`syd1`, set in `vercel.json`), next to the Neon database. Keep them together: every page makes several queries in sequence.

**Styling:** Tailwind CSS. Dark mode toggle matching radomski.co.nz. Mobile-first.

---

## Environment Variables

```
DATABASE_URL                  # Neon Postgres pooled connection string (app runtime)
DATABASE_DIRECT_URL           # Neon direct (non-pooler) URL — Prisma migrations only
BLOB_READ_WRITE_TOKEN         # Vercel Blob token
AUTH_SECRET                   # NextAuth secret (generate: openssl rand -base64 32)
AUTH_TRUST_HOST               # true (required on Vercel)
SMTP_HOST                     # Forward Email SMTP host (smtp.forwardemail.net)
SMTP_PORT                     # 587
SMTP_USER                     # SMTP username
SMTP_PASS                     # SMTP password
EMAIL_FROM                    # noreply@radomski.co.nz
NEXT_PUBLIC_APP_URL           # https://photos.radomski.co.nz
SIGNUP_PASSPHRASE             # Family passphrase required on signup
ADMIN_EMAIL                   # Admin user seeded via npm run seed
ADMIN_NAME                    # Admin user display name
```

All vars must be documented in `.env.example` with placeholder values and comments. Never commit real values.

---

## Feature Backlog

Priority scale:  
**P1** = MVP — required before any family members are invited  
**P2** = Initial launch — required before sharing broadly  
**P3** = Soon after launch  
**P4** = Nice to have / future

---

### Authentication & Users

| # | Feature | Priority | Notes |
|---|---------|----------|-------|
| A1 | ✓ Magic link signup — name + email + family passphrase → email link → logged in | P1 | Via Auth.js; passphrase checked server-side |
| A2 | ✓ Magic link login — email only → link → logged in | P1 | |
| A3 | ✓ Persistent session until explicit logout | P1 | Ends after a year without a visit (`session.maxAge` in `src/auth.ts`). Revoking someone ends theirs at once |
| A4 | ✓ Rate limiting on magic link requests | P1 | Per-IP and per-email; prevent email spam abuse |
| A5 | ✓ EXIF stripping from photos before storage | P1 | Privacy — GPS data in phone photos |
| A6 | ✓ Admin role — full access to all functions | P1 | Seeded on first deploy via seed script |
| A7 | ✓ Revoke / delete user | P1 | Admin only; invalidates all sessions |
| A8 | ✓ Allow new signups toggle (on/off) | P2 | Admin setting; default on |
| A9 | ✓ New users require approval toggle (on/off) | P2 | Admin setting; default on |
| A10 | ✓ Approve new user | P2 | Admin panel action |
| A11 | Moderator role — can approve photos, events, handle removal requests | P3 | The role can be assigned today but grants nothing extra |
| A12 | ✓ Assign moderator role | P3 | Admin only |
| A13 | ✓ Invite people by email, one or many, with a message that can be edited | P4 | Admin → Invite people. Sets up an approved account and emails a 14-day login link, so no passphrase or approval. Inviting again resends to anyone who hasn't joined. Nobody gets emails or notifications until they've logged in once: use `HAS_JOINED` (`src/lib/members.ts`) to pick recipients |
| A14 | Remove user's ability to comment | P4 | Soft mute. `User.canComment` exists but nothing checks it |
| A15 | ✓ 6-digit code in the login email, as well as the link | P2 | `src/lib/login-link.ts`. Lasts 15 minutes; 5 wrong guesses per address every 15 minutes, 20 a day |

---

### Events (Blog Posts)

| # | Feature | Priority | Notes |
|---|---------|----------|-------|
| E1 | ✓ Create event with title, date, description | P1 | |
| E2 | ✓ Event defaults to draft on creation | P1 | Only admin/creator can see drafts |
| E3 | ✓ Publish event (makes it visible to all users) | P1 | |
| E4 | ✓ Home page event card: title, date, photo count, featured photo thumbnail | P1 | |
| E5 | ✓ Click card → open event page | P1 | |
| E6 | ✓ Photos sorted by EXIF time taken by default (oldest first) | P1 | Critical for multi-contributor events |
| E7 | ✓ Tag events on creation | P2 | |
| E8 | ✓ Browse / filter events by tag | P2 | |
| E9 | ✓ Select featured image for event card | P2 | |
| E10 | ✓ Archive / all events list page | P3 | |
| E11 | ✓ Users create new events (pending approval) | P3 | |
| E12 | ✓ New user-submitted events require admin approval before visible | P3 | |
| E13 | ✓ Bulk photo upload to event | P3 | Concurrent (3 workers), progress counter, cancel, duplicate detection |
| E14 | ✓ Reorder photos during create/edit (drag-and-drop) | P3 | |
| E15 | ✓ Users suggest or add tags to others' events | P4 | Any approved user can add tags to PUBLISHED events via inline input on event page |
| E16 | Restrict event visibility to specific users or groups | P4 | |
| E17 | ✓ Edit event details (title, date, description) by creator after submission | P4 | Creators can edit PENDING events via inline form on event page |
| E18 | ✓ Unpublish / Delete events | P2 | Admin only; delete cascades photos+blobs |
| E19 | ✓ Creators can open their own submitted event from the home page | P2 | While pending, and once approved until it's published |
| E20 | ✓ Only tell everyone the first time an event is published | P3 | Emails and in-app notifications. `Event.firstPublishedAt`; counts as told even if new event emails were off at the time |

---

### Photos

| # | Feature | Priority | Notes |
|---|---------|----------|-------|
| PH1 | ✓ Upload photos to event (admin/creator) | P1 | |
| PH2 | ✓ Server-side processing on upload: EXIF strip, thumbnail (400px), mid-size (1200px) | P1 | Using sharp |
| PH3 | ✓ Serve thumbnails on event page, mid-size in lightbox | P1 | Thumbnails done; lightbox is PH5 |
| PH4 | ✓ Signed/protected blob URLs — photos inaccessible without valid session | P1 | Proxied via /api/blob with session check |
| PH5 | ✓ Full-size photo viewer — lightbox overlay with ← → navigation and X to close | P2 | |
| PH6 | ✓ Photo removal request — hides photo immediately; admin reviews in panel | P2 | |
| PH7 | ✓ Admin resolves removal request (delete permanently or restore) | P2 | |
| PH8 | ✓ Display who took the photo (uploader attribution) | P3 | Shown in lightbox |
| PH9 | ✓ Users upload photos to existing events (pending approval) | P3 | |
| PH10 | ✓ New user-submitted photos require approval before visible | P3 | |
| PH11 | ✓ Download photo | P3 | `src/lib/save-photo.ts`. JPEG, up to 1200px wide as originals aren't stored. iPhones get the share sheet, as downloads there go to Files instead of Photos |
| PH12 | ✓ Add caption to photo on upload / edit | P3 | Inline per-photo caption input in admin edit form; blur-to-save |
| PH13 | ✓ Duplicate photo detection | P3 | SHA-256 hash per event; skipped count shown in UI |
| PH14 | Simple photo manipulation — rotate, crop, flip | P4 | |
| PH15 | ✓ Toggle: allow users to upload photos (on/off) | P4 | Admin setting |
| PH16 | Extract location from EXIF before stripping (optional, user opt-in) | P5 | |
| PH17 | Tag photos | P4 | |
| PH18 | ✓ Upload photos over Vercel's 4.5 MB limit | P2 | Shrunk in the browser first; errors now show the reason |
| PH19 | ✓ Photo reordering that works on phones | P3 | Hold a photo or use its handle, `src/hooks/use-touch-reorder.ts`. Mouse still uses HTML drag events; tiles must not be `draggable` for touch, as the browser's own long-press drag takes over |
| PH20 | HEIC over 4 MB outside Safari | P4 | Other browsers can't decode HEIC, so users are asked for a JPEG |
| PH21 | Limit repeat removal requests | P4 | Any user can hide a photo again after an admin restores it |
| PH22 | ✓ Pinch or double tap zooms only the photo | P3 | `src/hooks/use-pinch-zoom.ts` |

---

### Comments & Reactions

| # | Feature | Priority | Notes |
|---|---------|----------|-------|
| CR1 | ✓ Per-photo comments — show author, timestamp, content | P3 | |
| CR2 | ✓ Delete comment | P3 | Admin only |
| CR3 | ✓ Per-photo emoji reactions with counts | P3 | 6 emoji, optimistic toggle |
| CR4 | ✓ Display total comment count and reaction count on event card | P3 | |
| CR5 | ✓ Hover emoji to see list of users who reacted | P4 | Tooltip above button; optimistic on toggle |
| CR6 | ✓ Tag other users in comments with @name | P4 | @[Name](userId) format; autocomplete dropdown on @ |
| CR7 | ✓ Email notification when mentioned in a comment | P4 | Fire-and-forget; respects emailMentions setting |
| CR8 | ✓ User setting: opt out of mention emails | P4 | Toggle in /account |
| CR9 | ✓ Profanity filter on comments | P4 | Regex blocklist in addCommentAction; returns error (no auto-censor) |
| CR10 | ✓ Email notification to uploader when their submitted photo is approved or rejected | P4 | Admins review one person's photos for an event together, so each decision sends one email |
| CR11 | ✓ Email notification to submitter when their event is approved or rejected | P4 | Approving moves it to draft, so the email says it's still to be published |
| CR12 | ✓ In app notifications, displaying reactions, tags, comment mentions | P4 | Bell icon in nav; NEW_EVENT, MENTION, REACTION; mark-all-read |
| CR13 | Report comment | P4 | |
| CR14 | ✓ Notification and email links open the photo | P2 | `PhotoGrid` opens the photo named in `#photo-<id>` |

---

### Admin Panel

| # | Feature | Priority | Notes |
|---|---------|----------|-------|
| AD1 | ✓ User list — view, approve, revoke, delete, assign roles | P1 | |
| AD2 | ✓ Site settings — all toggles in one place | P2 | Signups, approval required, user uploads |
| AD3 | ✓ Photo removal request queue with photo preview | P2 | Approve (delete permanently) or restore |
| AD4 | ✓ New user approval queue | P2 | When approval-required toggle is on |
| AD5 | ✓ New event approval queue | P3 | When user-submitted events enabled |
| AD6 | ✓ New photo approval queue | P3 | When user-submitted photos enabled |
| AD7 | Storage usage display (blob usage, photo count, DB size) | P4 | |
| AD8 | Usage stats — most viewed photo/event, active users | P4 | |

---

### Email Notifications

| # | Feature | Priority | Notes |
|---|---------|----------|-------|
| EM1 | ✓ Magic link email — signup | P1 | |
| EM2 | ✓ Magic link email — login | P1 | |
| EM3 | ✓ Email sent when new event is published | P3 | |
| EM4 | ✓ User setting: opt out of new event emails (opt-in default) | P3 | |
| EM5 | ✓ Email when mentioned in a comment | P4 | |
| EM6 | ✓ User setting: opt out of mention emails | P4 | |
| EM7 | ✓ Email when an account is approved | P2 | The pending page promises it. Also sent when a revoked account is approved again |

---

### Tags

| # | Feature | Priority | Notes |
|---|---------|----------|-------|
| TG1 | ✓ Creator tags events | P2 | |
| TG2 | ✓ Browse / filter events by tag | P2 | |
| TG3 | ✓ Users suggest tags on others' events | P4 | |
| TG5 | Tag people (users) in photos | P4 | |
| TG6 | ✓ Tag slugs handle macrons, other scripts and emoji | P2 | `src/lib/tag-slug.ts`, shared by server and browser |
| TG7 | Remove a tag from the event page; cap tags per event | P4 | Users can add tags but only admins can remove them, via the edit form |

---

### Security

| # | Feature | Priority | Notes |
|---|---------|----------|-------|
| SE1 | ✓ Security headers — CSP, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy | P1 | Set via next.config.ts headers() |
| SE2 | ✓ Auth-gated photo proxy — blob URLs never exposed directly to browser | P1 | /api/blob route checks session |
| SE3 | ✓ EXIF stripping on upload | P1 | GPS data removed before storage |
| SE4 | ✓ Rate limiting on magic link requests | P1 | Per-IP and per-email |
| SE5 | Subresource Integrity for any external scripts | P4 | Only the Umami script, from our own server |
| SE6 | ✓ Blob proxy requires approved session | P1 | Unapproved users blocked from /api/blob even with valid session |
| SE7 | ✓ Auth.js magic-link guard — sendVerificationRequest checks user exists | P1 | Prevents email spam via POST /api/auth/signin/nodemailer |
| SE8 | ✓ Generic error responses from upload route | P1 | Prevents Prisma/Blob schema leakage via error messages |
| SE9 | ✓ Photo removal action validates event is PUBLISHED | P1 | Prevents hiding photos from draft events or re-hiding after restore |
| SE10 | ✓ Signup rate-limited before passphrase check; constant-time compare | P1 | Also 100 wrong passphrases a day in total, from anywhere. Limits record an attempt before counting, so many at once can't slip through (`src/lib/rate-limit.ts`) |
| SE11 | ✓ Comments/reactions validate photo+event status; emoji allowlist; mention IDs verified | P2 | Non-admins can only interact with VISIBLE photos on PUBLISHED events |
| SE12 | ✓ CSP drops 'unsafe-eval' in production | P2 | Only emitted in development (Next.js fast-refresh needs it) |
| SE13 | ✓ Session token never returned to browser JS | P1 | Session callback returns an explicit field list; never spread the raw session row |
| SE14 | ✓ Blob proxy enforces photo and event visibility | P1 | Hidden, pending and draft photos blocked; only URLs in the DB are served |
| SE15 | ✓ Magic link sends capped per address | P2 | Covers direct POSTs to the Auth.js endpoint, not just our forms |
| SE16 | ✓ Admin access requires approval as well as role | P1 | Revoking an admin now removes their access |

---

### UI / Design

| # | Feature | Priority | Notes |
|---|---------|----------|-------|
| UI1 | ✓ Dark mode toggle | P2 | Class-based via ThemeProvider; localStorage persistence; anti-flash inline script |
| UI2 | ✓ Photo frame favicon | P2 | PNG generated via sharp |
| UI3 | ✓ Loading skeleton for photo grid | P3 | Improve perceived performance on slow connections |
| UI4 | "Back to top" button on long event pages | P4 | |
| UI5 | Thumbnail blur-up placeholder (base64 LQIP) | P4 | Further reduce perceived load time for photo grid |
| UI6 | Pull-to-refresh on mobile | P4 | |
| UI7 | ✓ Phone usability review | P3 | December 2026. Controls must not depend on hover: use Tailwind's `pointer-coarse:` to show them on touch screens |
| UI8 | ✓ Install the site as an app on a phone or computer | P4 | `src/app/manifest.ts`. On iPhones the app has its own login, and email links open in Safari, so logging in there needs A15 |
| UI9 | ✓ Help page, and a word on the report button | P4 | `src/app/help/page.tsx`. Update it when something it describes changes |

---

### Infrastructure & Dev Practice

| # | Feature | Priority | Notes |
|---|---------|----------|-------|
| IN1 | ✓ GitHub branch protection on `main` — PRs required, no direct push | P1 | GitHub ruleset `main`: PR and passing CI required, no reviewer. The only deploy gate, as Vercel deploys on push regardless of CI. Found switched off and re-enabled in December 2026 |
| IN2 | ✓ Pre-merge testing via Vercel PR preview deployments | P1 | Replaced separate staging project/branch (removed June 2026) |
| IN3 | ✓ CI: lint, type-check, unit tests on every PR via GitHub Actions | P1 | |
| IN4 | ✓ Vitest + React Testing Library (unit/component tests) | P1 | |
| IN5 | ✓ `.env.example` with all vars documented | P1 | |
| IN6 | ✓ Prisma migrations tracked in version control | P1 | |
| IN7 | ✓ Seed script: admin user + sample events for local dev | P1 | |
| IN8 | ✓ Playwright E2E tests for critical flows | P2 | |
| IN12 | ✓ Move Next.js app from family-photos/ subfolder to repo root | P1 | Update Vercel root directory (prod + staging) and GitHub Actions workflow path |
| IN13 | ✓ `prisma migrate deploy` runs automatically on every Vercel build | P1 | Added to npm build script |
| IN9 | ✓ Scheduled DB backup to AWS S3 (Standard-IA) | P3 | pg_dump --format=custom → S3; daily via GitHub Actions; row counts verified before upload |
| IN10 | ✓ Scheduled Vercel Blob export/backup | P3 | Incremental sync to S3; scripts/backup-blobs.mjs. Nothing is deleted for good by the script, only by S3 lifecycle rules |
| IN11 | Open-source portability — storage, email, auth configurable via env vars | P4 | |
| IN14 | ✓ Restore from backup | P3 | Both tested December 2026; steps in README. `pg_restore` for the DB, `scripts/restore-blobs.mjs` for photo files |
| IN15 | ✓ Backup monitoring via Healthchecks.io | P1 | Alerts if a backup fails or never runs |
| IN16 | ✓ Run functions in the same region as the database | P2 | `syd1` in `vercel.json` |
| IN17 | ✓ Access rule tests for server actions, photo proxy and upload | P2 | `src/test/access.test.ts`; page-level checks not covered |
| IN18 | ✓ Script and test for restoring photo files | P2 | `scripts/restore-blobs.mjs`; test with `gh workflow run "Photo Restore Test"` |
| IN19 | ✓ Old DB dumps expire in S3 after 90 days | P3 | Dumps contain personal data and login sessions. S3 lifecycle rule, see README |
| IN20 | Separate database for previews | P4 | Decided against for now (December 2026): tried before and not used. Revisit if testing on the live site causes problems |
| IN21 | ✓ Run Playwright in CI | P3 | "Browser tests" job in `ci.yml`. The old tests had stopped running (login setup wasn't connected) and skipped themselves without events, so they were rewritten |
| IN22 | ✓ Remove leftover config | P4 | The `@hono/node-server` override (no longer installed) |
| IN23 | ✓ Remove deleted photos from the S3 backup after 30 days | P3 | Daily backup moves them to `deleted/`, which an S3 lifecycle rule empties |
| IN24 | Convert existing photos to WebP | P4 | Photos uploaded before the WebP change are still JPEG. `scripts/convert-to-webp.mjs` deletes the old files, so run its `--dry-run` and test it first |

---

## Data Model (Prisma schema)

```prisma
// Auth.js models (Account, Session, VerificationToken) also exist — see prisma/schema.prisma

model User {
  id              String     @id @default(cuid())
  name            String
  email           String     @unique
  emailVerified   DateTime?
  image           String?
  role            Role       @default(USER)
  approved        Boolean    @default(false)
  canComment      Boolean    @default(true)  // NOTE: not yet enforced anywhere (A14 pending)
  emailNewEvents  Boolean    @default(true)
  emailMentions   Boolean    @default(true)
  createdAt       DateTime   @default(now())
  accounts        Account[]
  sessions        Session[]
  events          Event[]
  photos          Photo[]
  comments        Comment[]
  reactions       Reaction[]
  notifications     Notification[] @relation("notif_recipient")
  sentNotifications Notification[] @relation("notif_actor")
}

enum Role { USER MODERATOR ADMIN }

model Event {
  id              String      @id @default(cuid())
  title           String
  date            DateTime
  description     String?
  status          EventStatus @default(DRAFT)
  featuredPhotoId String?
  createdBy       String
  creator         User        @relation(fields: [createdBy], references: [id])
  photos          Photo[]
  tags            EventTag[]
  firstPublishedAt DateTime? // set once: everyone is told about the event only then
  createdAt       DateTime    @default(now())
  updatedAt       DateTime    @updatedAt
}

enum EventStatus { DRAFT PENDING PUBLISHED }

model Photo {
  id             String      @id @default(cuid())
  eventId        String
  event          Event       @relation(fields: [eventId], references: [id])
  uploadedBy     String
  uploader       User        @relation(fields: [uploadedBy], references: [id])
  blobUrl        String?     // legacy — originals are no longer stored
  thumbnailUrl   String
  midSizeUrl     String
  caption        String?
  takenAt        DateTime?
  sortOrder      Int         @default(0)
  status         PhotoStatus @default(VISIBLE)
  hash           String?     // SHA-256 of original bytes, for duplicate detection
  comments       Comment[]
  reactions      Reaction[]
  removalRequest RemovalRequest?
  notifications  Notification[]
  createdAt      DateTime    @default(now())
  @@unique([eventId, hash])
  @@index([eventId, status])
}

enum PhotoStatus { PENDING VISIBLE HIDDEN }

model RemovalRequest {
  id          String        @id @default(cuid())
  photoId     String        @unique
  photo       Photo         @relation(fields: [photoId], references: [id])
  requestedBy String
  reason      String?
  status      RemovalStatus @default(PENDING)
  createdAt   DateTime      @default(now())
}

enum RemovalStatus { PENDING REMOVED RESTORED }

model Comment {
  id        String   @id @default(cuid())
  photoId   String
  photo     Photo    @relation(fields: [photoId], references: [id])
  userId    String
  user      User     @relation(fields: [userId], references: [id])
  content   String
  createdAt DateTime @default(now())
}

model Reaction {
  id        String   @id @default(cuid())
  photoId   String
  photo     Photo    @relation(fields: [photoId], references: [id])
  userId    String
  user      User     @relation(fields: [userId], references: [id])
  emoji     String
  createdAt DateTime @default(now())
  @@unique([photoId, userId, emoji])
}

model Tag {
  id     String     @id @default(cuid())
  name   String     @unique
  slug   String     @unique
  events EventTag[]
}

model EventTag {
  eventId String
  tagId   String
  event   Event  @relation(fields: [eventId], references: [id])
  tag     Tag    @relation(fields: [tagId], references: [id])
  @@id([eventId, tagId])
}

enum NotificationType { NEW_EVENT MENTION REACTION }

model Notification {
  id        String           @id @default(cuid())
  userId    String
  user      User             @relation("notif_recipient", fields: [userId], references: [id], onDelete: Cascade)
  type      NotificationType
  read      Boolean          @default(false)
  actorId   String?
  actor     User?            @relation("notif_actor", fields: [actorId], references: [id], onDelete: SetNull)
  eventId   String?
  photoId   String?
  commentId String?
  createdAt DateTime         @default(now())
  @@index([userId, read, createdAt(sort: Desc)])
}

// Rate-limiting ledger for magic link requests (identifier = email or IP)
model MagicLinkRequest {
  id         String   @id @default(cuid())
  identifier String
  createdAt  DateTime @default(now())
  @@index([identifier, createdAt])
}

// Single-row site-wide settings (id = "global")
model SiteSettings {
  id                  String  @id @default("global")
  signupsEnabled      Boolean @default(true)
  approvalRequired    Boolean @default(true)
  userEventsEnabled   Boolean @default(false)
  userPhotosEnabled   Boolean @default(false)
  eventEmailsEnabled  Boolean @default(true)
}
```

---

## Design Notes

- Dark mode toggle matching radomski.co.nz style
- Simple and clean — photos are the hero, UI gets out of the way
- Mobile-first (most family members on phones)
- Tailwind CSS + custom components (no heavy UI library)

---

## Current Status

Last reviewed 15 December 2026. Site is live and healthy. The original P1 and P2 features are complete, as are most P3. The December review found some new P2 items, listed under Remaining work.

### Infrastructure notes
- Backups: GitHub disables scheduled workflows after 60 days without repo activity (this stopped backups from 19 October to 15 December 2026). Healthchecks.io now emails if a backup fails or doesn't run; re-enable with `gh workflow enable "Daily Backup"`
- The repo is public, so Actions logs are too: never print family data or counts in a workflow
- Work that continues after a response (emails, notifications) must use Next's `after()`, or Vercel may freeze it partway
- `prisma migrate deploy` runs as part of `npm run build` **only when `VERCEL_ENV=production`** (`scripts/migrate-deploy-production.mjs`) — preview and local builds never apply migrations
- Analytics: self-hosted Umami, live site only. Custom events are listed in `src/lib/analytics.ts`. Send counts and fixed values, never names, tags or comment text. Event titles are the exception: they name photos ("Beach day 2025, photo 3") and replace the ID in page addresses, so any new page under `/events/[id]` needs `<EventName>`
- `family-photos/` subfolder fully removed; repo root is the Next.js app
- Dark mode: class-based via ThemeProvider + localStorage, anti-flash inline script, defaults to system preference
- Browser tests: starting data is in `playwright/seed.mjs`. Tests that change things should create their own event
- Dependabot configured: monthly grouped npm + GitHub Actions updates; major version bumps ignored for nodemailer, typescript, eslint, @types/node.
- `scripts/vercel-ignored-build-step.sh` skips Vercel preview builds for dependabot PRs (set as "Ignored Build Step" in Vercel project settings).

### Dependency overrides (checked December 2026)
`npm audit` reports 0 vulnerabilities. That relies on `overrides` in `package.json`, which force patched versions that upstream packages don't allow yet. Remove each one once upstream catches up:
- `nodemailer` 10 for `next-auth` and `@auth/core`, which officially accept only 7 or 8. Safe here because `src/auth.ts` and `src/lib/email.ts` send every email themselves, so Auth.js's own nodemailer code never runs
- `zod` for `@vercel/cli-config` (via `@vercel/blob`)
- `effect` for `@prisma/config` (Prisma CLI). After changing it, check that `prisma migrate deploy` still runs: production builds depend on it
- `mysql2` for `prisma` (Prisma CLI), which pins an exact version. Never used here, as the site runs on Postgres

### Remaining work
In suggested order:
1. **Remaining P3 features:** A11 (moderator role)
2. P4 features, in the backlog tables above

Routine upkeep, every 2 to 3 months:
- Merge dependency updates and run `npm audit`. Dependabot opens security PRs individually, so one `npm update` PR is usually quicker
- Check whether any of the dependency overrides above can be removed. After a nodemailer update, log in by email on the preview before merging
- Confirm Healthchecks.io shows recent backups, and about once a year test-restore a dump and run the Photo Restore Test workflow

### Recently completed

**December 2026 review (PRs #59–#81)**
- Phones: header menu, admin and edit controls that relied on hover (#80); touch reordering, full-screen photo viewer with comments on demand, tag filters on one row (#81)
- Bugs: notification links open the photo, creators can open pending events, tags handle macrons and emoji (#73)
- Backups: the DB backup had been uploading empty files and reporting success, because of a misnamed secret and a hidden `pg_dump` failure. Now verified, monitored, and test-restored (#59, #64, #71)
- Security: session token no longer exposed to browser JS; blob proxy enforces visibility; magic link sends capped; mentions only reach approved users; event text length limits (#60). Revoked admins lose access (#70)
- Dependencies: 42 flagged packages (5 critical) down to 0; Vite CVE-2026-140097 patched (#59, #61, #74); GitHub Actions updated (#44)
- Photo file restore script, tested against the real backup (#75); deleted photos and old dumps now expire from S3 (#77)
- Umami moved to its own website ID, with events for key actions (#76) and event titles in place of IDs (#78)
- Performance: functions moved to Sydney (#62); home page and archive covers and counts done in SQL, `src/lib/event-cards.ts` (#67); queries per request cut from 21 to 16 on the home page, 26 to 17 on event pages and 6 to 4 per photo (#68)
- Reliability: notifications and emails finish via `after()` (#63); large photo uploads (#66); deletes are all-or-nothing, `src/lib/delete-content.ts`, and simultaneous duplicate uploads are handled (#69)
- Tests: 5 to 150 unit tests, including who can call every server action (#70)

**Earlier**
- Security review pass ✓ — SE10/SE11/SE12 (see Security table); `deleteUserAction` no longer FK-errors on users with content (blocks with admin banner, cleans up comments/reactions otherwise); caption/reason/name length caps; reaction emoji list shared via `src/lib/emojis.ts`
- Bandwidth/perf ✓ — New photos are WebP (thumb q=80, mid q=82); originals no longer stored; immutable 1-year cache on blob proxy responses; lazy loading; one-shot migration script (`scripts/convert-to-webp.mjs`) for existing photos, which has not been run on production (IN24)
- PH12/E17/E15/CR9 ✓ — Photo captions (inline per-photo input in edit form, blur-to-save); creators can view/edit PENDING events (inline form with amber notice); any user can add tags to PUBLISHED events; profanity filter on comments (blocklist regex, returns error)
- CR6/CR7/CR8/CR12 ✓ — @mentions in comments (autocomplete, @[Name](userId) storage, highlighted render); MENTION + REACTION + NEW_EVENT in-app notifications (bell icon in nav with unread badge + dropdown); mention emails; emailMentions opt-out in /account
- E14 ✓ — Drag-and-drop photo reorder in event edit page
- IN9/IN10 ✓ — Daily DB backup (pg_dump → S3 STANDARD_IA) + incremental blob sync (Vercel → S3); `.github/workflows/backup.yml`; requires 6 GitHub Actions secrets (see README)
- Branch cleanup ✓ — Deleted 4 stale merged branches; added vercel-ignored-build-step.sh
- Security ✓ — 5 vulnerabilities resolved: blob proxy approval check; upload error message leakage; Auth.js magic-link rate-limit bypass via `POST /api/auth/signin/nodemailer`; photo removal action event-status guard; conflicting CSP headers between proxy.ts and next.config.ts
- E13 ✓ — Bulk photo upload: concurrent (3 workers), progress counter, cancel button, duplicate detection (SHA-256)
- E18 ✓ — Unpublish + delete event (admin only); delete cascades all photos and blobs
- PH13 ✓ — Duplicate photo detection: SHA-256 hash per event, skipped count in UI
- IN8 ✓ — Playwright E2E tests (19 tests: auth, events, lightbox, admin) originally in CI on staging pushes; run locally on demand since June 2026
- PH8 ✓ — Uploader attribution shown in lightbox
- E10 ✓ — Archive / all events page (grouped by year, linked from nav)
- UI1 ✓ — Dark mode toggle (class-based, localStorage persistence)
- UI3 ✓ — Loading skeletons for home and event pages + image fade-in
- E11/E12 + AD5 ✓ — User-submitted events with approval queue
- PH9/PH10 + AD6 ✓ — User-submitted photos with approval queue
- EM3/EM4 ✓ — New event publish emails + per-user opt-out in /account
