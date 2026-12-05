# Backup & Restore Runbook

Owner: Abu Fazal. Applies to the production MongoDB Atlas cluster (`fazaldataconverter`) and the
Cloudflare R2 backup bucket.

Policy (PD-02, decided 2026-12-05):

| Item | Value |
|---|---|
| Schedule | Nightly at **02:00 UTC** (07:00 PKT), plus manual `workflow_dispatch` |
| Method | `mongodump` gzip archive → GPG AES-256 → Cloudflare R2 |
| Retention | **30 days** (workflow prunes older objects; R2 lifecycle rule is a backstop) |
| RPO | **24 hours** |
| RTO | **4 hours** |
| Drill cadence | Quarterly, after any schema change, and after credential rotation |

Atlas M2 keeps only short automatic snapshots, so these independent encrypted dumps are the
recovery source of record. Backups are useless without the passphrase — the passphrase is the
critical escrow item.

## Architecture

1. GitHub Actions (`.github/workflows/mongodb-backup.yml`) runs on the default branch.
2. `mongodump` streams a gzip archive from Atlas using a **read-only** database user.
3. The archive is validated, encrypted with GPG AES-256, then decrypted and re-validated once
   before upload.
4. The `.dump.gz.gpg` object is uploaded to the R2 backup bucket under `mongodb/` and
   size-verified with `HeadObject`.
5. Objects older than 30 days are deleted from the backup bucket only. No application data or
   production files are touched.

## Required GitHub repository secrets

Set these under **Settings → Secrets and variables → Actions** (never commit values):

| Secret | Purpose | Notes |
|---|---|---|
| `MONGODB_URI_BACKUP` | Atlas connection string for `mongodump` | Dedicated backup user with `read` on the app database only |
| `R2_BACKUP_ACCOUNT_ID` | R2 endpoint: `https://<account>.r2.cloudflarestorage.com` | 32-hex account id |
| `R2_BACKUP_BUCKET` | Dedicated backup bucket name | Keep separate from the app's file bucket |
| `R2_BACKUP_ACCESS_KEY_ID` | R2 API token access key | Token scoped to the backup bucket, **Object Read & Write** only |
| `R2_BACKUP_SECRET_ACCESS_KEY` | R2 API token secret | 64-hex; rotate quarterly |
| `BACKUP_ENCRYPTION_PASSPHRASE` | GPG symmetric passphrase | Long random value; escrow in the team password manager |
| `BACKUP_RETENTION_DAYS` (optional) | Override retention, default `30` | Workflow input also overrides it |

Never reuse the application's R2 token. A leaked backup token can delete backups, so scope it to
the backup bucket alone.

## R2 bucket setup (one time)

1. Create a private bucket dedicated to backups (e.g. `fazaldataconverter-backups`).
2. Enable object versioning and server-side encryption at rest.
3. Optional lifecycle rule: delete objects under `mongodb/` after 30 days. The workflow already
   prunes nightly; the lifecycle rule is defence in depth.
4. Create an R2 API token with **Object Read & Write** on that bucket and store the two keys as the
   GitHub secrets above.
5. In Atlas, create a database user with `read` on the application database; store its URI as
   `MONGODB_URI_BACKUP`. Do not use an admin or read-write user.

## Running a backup

- Automatic: nightly cron. Scheduled workflows only run from the **default branch**, so the
  workflow starts working after this file is merged to `main`.
- Manual: Actions → **MongoDB backup** → *Run workflow* (optionally set `retention_days`).

Each run:

1. Fails fast if any required secret is missing (names only are printed).
2. `mongodump --archive --gzip`, validates the gzip stream.
3. Encrypts with AES-256, verifies decrypt + gzip round-trip, deletes the plaintext archive.
4. Uploads to `s3://$R2_BACKUP_BUCKET/mongodb/fazaldataconverter-<UTC timestamp>.dump.gz.gpg`.
5. Verifies the uploaded object's size against the local file.
6. Prunes objects older than the retention window (default 30 days).
7. Always removes runner temp files and the temporary passphrase file.

Pass criterion: the run is green and the step summary lists the object name and size.

### Verifying a backup exists

```bash
aws s3 ls "s3://<backup-bucket>/mongodb/" \
  --endpoint-url "https://<account-id>.r2.cloudflarestorage.com"
```

The newest object's timestamp must be within the last 24 hours (RPO 24h).

## Restore drill (target: complete within 4 hours)

Never restore over the production database. Always restore into a scratch database name.

1. **Pick the backup** (newest, or the one closest to the incident time) and note its timestamp as
   `T0` — RTO is measured from the restore decision.
2. **Download and decrypt** (run locally; never paste the passphrase into CI logs):

   ```bash
   aws s3 cp "s3://<backup-bucket>/mongodb/<object>.dump.gz.gpg" ./restore.dump.gz.gpg \
     --endpoint-url "https://<account-id>.r2.cloudflarestorage.com"
   gpg --batch --decrypt --output restore.dump.gz restore.dump.gz.gpg
   gzip -t restore.dump.gz
   ```

3. **Validate the archive without writing** (tools version 8.0):

   ```bash
   docker run --rm -v "$PWD:/backup" mongo:8.0 mongorestore \
     --uri "<scratch-atlas-uri>" --archive=/backup/restore.dump.gz --gzip --dryRun
   ```

   `--dryRun` parses the archive and reports collections/documents without importing. Any parse
   error means the backup is unusable — try the previous night's object and note it.

4. **Restore into a scratch database** (`fazaldataconverter_restore_drill`), never production:

   ```bash
   docker run --rm -v "$PWD:/backup" mongo:8.0 mongorestore \
     --uri "<scratch-atlas-uri>" --archive=/backup/restore.dump.gz --gzip \
     --nsFrom "fazaldataconverter.*" --nsTo "fazaldataconverter_restore_drill.*"
   ```

5. **Verify content** against the source expectations: collection counts for `users`,
   `conversions`, `files`, `consents`, `reports`, `adminlogs`; spot-check one known user and one
   conversion; confirm indexes exist (`db.<collection>.getIndexes()`).
6. **Record timings** in the sign-off table below (`T0`, restore start/finish, verification done).
7. **Remove the scratch database** once verification is recorded. Drop only
   `fazaldataconverter_restore_drill` — never the production database.
8. Store the drill notes with the release notes.

If the drill exceeds 4 hours, update the runbook (larger dump, Atlas tier, tooling) before the next
drill.

## Credential rotation

- Rotate `R2_BACKUP_*` keys quarterly: create a new R2 token, update the GitHub secrets, delete the
  old token, then run a manual backup to confirm.
- Rotate `MONGODB_URI_BACKUP` password quarterly through Atlas and update the secret.
- Keep the previous encryption passphrase usable for the retention window. When rotating
  `BACKUP_ENCRYPTION_PASSPHRASE`, re-encrypt or retain the old passphrase until all objects
  encrypted with it have expired (30 days).

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| `Missing repository secret` | Secret not set / workflow run from a fork | Add the secret; scheduled runs only use the default branch |
| `Authentication failed` from `mongodump` | Backup DB user or URI wrong | Recreate the read-only Atlas user, update `MONGODB_URI_BACKUP` |
| `Could not connect to server` / TLS errors | Atlas IP access list | Allow GitHub-hosted runner access (or use a wider access list for the backup user) |
| Upload `403` | R2 token missing Object Read & Write, or wrong bucket | Reissue the token scoped to the backup bucket |
| `gpg` decrypt check fails | Wrong passphrase / truncated dump | Rotate nothing yet; rerun; if persistent, check Atlas connectivity |
| Size mismatch on upload | Truncated upload | Rerun the job; R2 versioning keeps evidence |

## Drill sign-off

| Date | Backup object | Restore start | Verified | Elapsed | Performed by | Notes |
|---|---|---|---|---|---|---|
| | | | | | | |
