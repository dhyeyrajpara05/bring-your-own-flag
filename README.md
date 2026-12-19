# Bring Your Own Flag

A private challenge collection and review portal for Deakin GIFT City's Research & Technology Club. The on-campus solving environment is separate.

## Run the local version

Install Node.js 24 with npm. Extract the entire ZIP first. On Windows, double-click Start-BYOF.cmd. Alternatively, open the project directory in a terminal and run:

```sh
npm ci
npm run dev
```

Open http://localhost:3000 and keep the terminal running. Use Ctrl+C to stop. The local server binds to loopback. It uses embedded PostgreSQL (PGlite), stores files and accounts in .local-db and prints password reset links to the local terminal instead of sending email. Use fictional data for testing. Never publish this directory or expose this dev server.

Register with a test address such as creator@deakin.edu.au and a different non-Deakin recovery email. Use the ID shown on Profile to enable the review desk. In Windows PowerShell, stop the server and run:

```powershell
$env:ADMIN_IDS="paste-the-account-uuid-here"
npm run dev
```

Run npm test for database-backed access, uniqueness, recovery, ranking and signing tests. Run npm run build to prepare the frontend and check syntax.

## Rules and content

- Registration is immediate. No OTP is sent. Login and formal contact use the Deakin address. Recovery goes to the personal address only. Both are trimmed, lowercased and individually unique. Primary Deakin addresses cannot contain plus tags. Handles are case-insensitively unique.
- Unverified addresses cannot establish identity or prevent someone from entering another person's email. Different addresses belonging to one person cannot be reliably deduplicated. Establish a manual dispute process before launch. Independently confirm organiser identity and recovery address before granting access by UUID.
- Public identity appears on the signed-in leaderboard. Incognito mode hides the real name from peers. Uploaded avatars can still identify people.
- Edit the guide in public/app.js (guide function). Categories and the IST unlock instant live in public/config.js. The API enforces 2026-12-27 00:00 IST, including for organisers using the ranking endpoint. Organisers can review submissions beforehand. Submissions made before opening count.
- Default flag example is BYOF{lost_in_the_logs}. Change FLAG_PREFIX before the event using letters, digits or underscores only. Avoid changing it after submissions start.
- Submitted, Under review, Approved and Selected count. Rank by submissions, approvals including selections, then unique categories. Drafts, rejected, withdrawn, duplicates and change requests are excluded. Reviewers can send feedback and request attachment edits.
- There is no per-creator total challenge cap. Short-term request limits apply. The default per-file limit is 100 MiB. Files are never unpacked, executed, previewed or scanned. Treat even downloaded files as untrusted and inspect only in a disposable isolated environment. Removal hides an attachment from the entry. Configure an event retention policy for stored objects, old revisions and database backups.

## Deploy on Vercel (all-Vercel setup)

The simplest production setup keeps everything in your Vercel account:

1. Import the repository (framework: Other, Node 24).
2. Database: add **Neon** from the Vercel Marketplace and connect it to the project. It sets `DATABASE_URL`. Run `schema.sql` once against `DATABASE_URL_UNPOOLED`; it also sets the role's default `search_path`, so the pooled URL works without startup options.
3. Files: create a **private** Vercel Blob store (`vercel blob create-store byof-files --access private`) and connect it to the project. It sets `BLOB_READ_WRITE_TOKEN`. Uploads use 10-minute presigned PUT URLs bound to the exact size and path, are write-once, and are verified server-side by size and SHA-256. Downloads use one-minute presigned GET URLs that force an attachment.
4. Set `APP_ORIGIN`, `DEAKIN_DOMAINS`, and later `ADMIN_IDS`. For password-reset email, add Resend (also in the Marketplace) and set `RESEND_API_KEY` and `MAIL_FROM`.

The AWS S3 instructions below still work if `BLOB_READ_WRITE_TOKEN` is not set.

## Deploy on Vercel with AWS S3

1. Import the repository at its root, using Other as the framework. vercel.json builds public and the Node API lives at /api/byof. Use Node 24. Only public is static. Never put credentials or event data there.
2. Create a PostgreSQL database. Run schema.sql once as the application database owner. Use a TLS connection supporting the startup option search_path=byof. Do not expose this schema through public data APIs. Use a separate database for previews.
3. Create a private AWS S3 bucket with a DNS-compatible name without dots, public access blocked, bucket owner enforced and default SSE-S3 encryption. Grant the app only s3:GetObject and s3:PutObject on the bucket's byof/* prefix. Set billing alerts and a retention schedule. Use the correct bucket region. Configure CORS with your exact deployment origin, for example:

```json
[{"AllowedOrigins":["https://your-host.example"],"AllowedMethods":["PUT"],"AllowedHeaders":["content-type","content-disposition","if-none-match","x-amz-checksum-sha256"],"MaxAgeSeconds":300}]
```

4. Set all variables in .env.example through Vercel settings. APP_ORIGIN must be the exact HTTPS origin without a trailing slash. Use a verified Resend sender in MAIL_FROM. ADMIN_IDS may be empty initially. DEAKIN_DOMAINS is a comma-separated list of exact university domains. Confirm campus addresses before opening.
5. Deploy. Register the organiser, confirm the ID independently, set ADMIN_IDS to the comma-separated approved UUIDs, then redeploy. Reviewers have access to private submissions and registration contacts. Keep this group small.
6. Before launch, test real password delivery, both duplicate cases, create a draft with a harmless attachment, submit, verify denial from another account, test admin download and feedback, and rehearse restore from backup. Use HTTPS and a stable production domain. Server logs must not include private request bodies, signed URLs or reset secrets.

Uploads use 10-minute signed PUT requests bound to size, checksum, attachment disposition and a random write-once key. A server-side HEAD verifies size and checksum. Downloads use one-minute signed GET requests forcing attachment delivery. Files bypass the Vercel request body. Avatars are a separate 128px raster upload flow.

## Scope

This build covers participant registration, login, recovery, avatars, guide, drafts, uploads, submissions, creator rankings and organiser review. Creators can change their public identity and password from Profile, filter and search their challenges, duplicate an entry as a new draft, drag and drop attachments and jump between editor steps with a pre-submit checklist. Organisers get status counts, status/category filters, sorting, a CSV export of the filtered submissions and a per-entry activity timeline. It does not implement the earlier optional achievements, admin MFA, bulk exports, scheduled reminders, resumable multipart uploads or a visual event settings editor. There is no automated malware verdict. Production services require independent setup and verification.

