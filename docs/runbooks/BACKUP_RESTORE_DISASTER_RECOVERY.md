# Backup, restore, and disaster recovery runbook

## Service objectives and ownership

| Scope | RPO | RTO | Owner | Escalation |
| --- | ---: | ---: | --- | --- |
| PostgreSQL and course-material objects | 24 hours | 4 hours | platform on-call | incident commander, then product owner |

The database and object snapshot are one recovery unit. A database-only success
is not a successful backup. Take an additional backup before a risky migration.
Production provider configuration and every drill result remain **LIVE-VERIFY**:
repository files alone must never be presented as evidence that backups ran.

## Backup policy

1. Schedule `scripts/backup/create-backup.sh` at least daily from a restricted
   worker with read access to PostgreSQL and the material bucket.
2. Quiesce material writes for the snapshot, or use provider snapshots with the
   same documented cutoff. This prevents the DB from referring to an object
   created after the object snapshot.
3. Store the resulting GPG artifact in a separate account/region with object
   versioning or immutability. Retain 7 daily, 5 weekly, and 12 monthly copies.
4. Keep the passphrase in a secrets manager, separately from backup artifacts.
   Rotate it annually and after suspected disclosure. Never put it in an
   environment variable, command line, log, or repository.
5. Alert on a missed daily backup and on an artifact older than 26 hours.

Example (the passphrase file should be a short-lived secret-manager mount):

```bash
DATABASE_URL="$DATABASE_URL" \
BACKUP_S3_URI='s3://lms-materials/' \
BACKUP_PASSPHRASE_FILE=/run/secrets/lms-backup-passphrase \
BACKUP_OUTPUT=/secure-transfer/lms-$(date -u +%Y%m%dT%H%M%SZ).tar.gpg \
scripts/backup/create-backup.sh
```

The script creates a PostgreSQL custom-format dump, copies objects, records a
sorted object inventory and SHA-256 manifest, then encrypts the complete archive
with GPG AES-256. Never upload the unencrypted working data.

## Railway production state (read on 2026-12-23)

Project `reasonable-reprieve`, environment `production`, region `us-west2`, one replica per service. Three volumes of 5000 MB each:

| Service | Holds | Backups before 23.12.2026 |
| --- | --- | --- |
| Postgres (`postgres-ssl:18`) | the database | one manual copy of 13.12.2026 (234 MB), no schedule |
| minio | uploaded files (materials, photos, voice notes, logos) | none, no schedule |
| Redis (`redis:8.2`) | rate-limit counters and background-job queue | none, no schedule |

Railway volume backups and their schedules are a Pro plan feature. On 2026-12-23 the workspace is on the Hobby plan (about 5 USD a month plus usage), and Railway refuses to create a schedule or a manual backup ("only available for Pro workspaces"); the one copy of 13.12.2026 stays until it expires on 12.01.2027. Two ways to get daily copies, both need the owner: switch the workspace to Pro (about 20 USD a month; then Postgres daily, weekly and monthly and minio and Redis daily and weekly are enabled in one call), or use the encrypted copy below, which does not depend on the Railway plan. Railway volume backups live in the same account and region, so they cover a mistake or a bad migration but not the loss of the account; the encrypted copy covers both and is required by the policy above.

A copy outside Railway (separate account and region, encrypted with `create-backup.sh`) is required by the policy above. It needs an S3-compatible bucket that is not on Railway; set `BACKUP_S3_URI` for it and run `create-backup.sh` from a worker with read access to the database and the material bucket.

## What is in the snapshot

`create-backup.sh` writes one encrypted archive that holds: the PostgreSQL dump, a copy of every object, the object inventory, `SHA256SUMS` and `metadata.env` (format version, creation time, release SHA from `BACKUP_RELEASE_SHA`, last applied Prisma migration, PostgreSQL version, object counts). The backup is refused when the database points to an object that the snapshot does not hold. The list of columns that point to objects lives in one place, `scripts/backup/object-references.sql` (materials and their quarantine copies, profile photos and thumbnails, organization logo, checklist covers, checklist photos, answer photos, voice notes). Add every new storage-key column there.

## Redis and the job queue

Redis holds two things. Rate-limit counters are rebuilt by themselves within a minute. The queue holds background jobs; most of them come from `outbox_events` in the database. After a Redis loss, events with `published_at IS NULL` are sent again by themselves, and events that were already passed to the queue but not processed must be checked by `published_at` and, if needed, reset to `NULL` (the idempotency key `outbox:<id>` prevents duplicates). One-off assessment exports in the queue are lost and are simply requested again. Restoring a Redis copy older than the database is not needed; start Redis empty after a restore and reset the unprocessed outbox events.

## Restore guard

`restore-backup.sh` refuses to run when any of these is true, before it changes anything:

- `RESTORE_TARGET_NAME` is missing or differs from the target database name (type the name of the database you mean to overwrite);
- the target is the same as `DATABASE_URL`, `SOURCE_DATABASE_URL` or `PRODUCTION_DATABASE_URL`, or its host matches `BACKUP_PROTECTED_HOSTS` (default `*.railway.internal,*.rlwy.net,*.proxy.rlwy.net`);
- the target bucket or folder equals the source bucket or folder;
- the target database is not empty (a drill may set `RESTORE_ALLOW_NONEMPTY=1`);
- the backup comes from a newer PostgreSQL major version than the target server.

## Backup age alert

`scripts/backup/check-backup-age.sh` (set `BACKUP_DIR` or `BACKUP_S3_URI`) prints one JSON line and fails when no artifact named `lms-YYYYMMDDTHHMMSSZ.tar.gpg` exists or the newest one is older than `BACKUP_MAX_AGE_HOURS` (default 26). Run it every hour from a monitor and alert on failure.

## Quarterly restore drill

Use isolated, empty non-production targets. The target credentials must not be
able to access production. Restore is destructive and requires the literal
`CONFIRM_DISASTER_RECOVERY=RESTORE` acknowledgement.

```bash
SOURCE_DATABASE_URL="$SOURCE_DATABASE_URL" \
RESTORE_DATABASE_URL="$RESTORE_DATABASE_URL" \
RESTORE_TARGET_NAME=<name of the isolated database> \
SOURCE_OBJECTS_DIR=/mnt/source-bucket \
RESTORE_OBJECTS_DIR=/mnt/isolated-restore-bucket \
BACKUP_PASSPHRASE_FILE=/run/secrets/lms-backup-passphrase \
RESTORE_HEALTHCHECK_COMMAND=scripts/backup/compare-databases.sh \
scripts/backup/restore-drill.sh | tee restore-drill.jsonl
```

For S3-compatible targets, run `create-backup.sh` with `BACKUP_S3_URI` and
`restore-backup.sh` with `RESTORE_S3_URI`. Configure the AWS CLI endpoint and
credentials using the provider-supported secret mechanism.

The restore verifies archive checksums, makes `pg_restore` stop on the first
error, checks every storage key listed in `object-references.sql` against the
snapshot, and runs the health check (by default `compare-databases.sh`, which
compares the row count of every table with the source). The final JSON event measures
RTO. `snapshotRpoSeconds=0` describes the controlled drill snapshot only; in an
incident, calculate RPO as `incident data cutoff - backup CREATED_AT`.

Record this evidence in the incident/drill ticket:

- artifact ID and `CREATED_AT` (never the passphrase);
- source and isolated target identifiers;
- restore start/end timestamps and measured RTO;
- calculated incident RPO or controlled-drill RPO;
- checksum, DB restore, object-reference, application-start, and key-record
  verification results;
- operator, reviewer, failures, follow-up owner, and due date.

## Disaster procedure

1. Declare an incident, appoint an incident commander, freeze writes, and record
   the suspected failure/data-loss cutoff in UTC.
2. Preserve logs and compromised resources. Rotate DB/S3 credentials if
   compromise is possible; do not destroy forensic evidence.
3. List eligible artifacts, verify offsite accessibility, and select the newest
   artifact strictly before the corruption cutoff.
4. Restore into isolated infrastructure. Do not overwrite the failed production
   database or bucket during diagnosis.
5. Run checksum and DB/object-reference verification, start the API against the
   isolated targets, and verify login, learner reads, assessment submission, and
   representative course-material downloads.
6. Have the incident commander approve cutover. Keep writes disabled during the
   final endpoint/DNS switch, then revoke old credentials and sessions as needed.
7. Monitor errors and missing objects. If validation fails, stop cutover and try
   the preceding known-good artifact. Do not merge two snapshots ad hoc.
8. Publish measured RPO/RTO and a blameless postmortem. Track every failed
   objective or manual gap to closure.

## Required tools and safety notes

The scripts require Bash, PostgreSQL client tools, GPG, GNU tar/coreutils, and
AWS CLI only for S3 mode. Use matching or newer PostgreSQL client versions.
Restore targets should have network egress restricted. Test passphrase recovery
by two authorized operators; loss of the passphrase makes the backup unusable.
