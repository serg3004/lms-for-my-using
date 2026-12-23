# Restore drill of 2026-12-23 (step 28.16)

Run with `scripts/backup/restore-drill.sh` as described in `docs/runbooks/BACKUP_RESTORE_DISASTER_RECOVERY.md`. This is a drill on a local copy of the demo organization, **not** a restore of the Railway production data: the production database was not read or changed.

| Item | Result |
| --- | --- |
| Source | local PostgreSQL 16, copy of the seeded demo database (102 users, 135 tables), migration head `20261224200000_accounts_and_spaces` |
| Objects | two synthetic files referenced by one profile photo and its thumbnail, filesystem mode |
| Target | empty database `lms_drill_restore` on the same server, separate objects folder |
| Backup | encrypted archive created, checksums valid |
| Restore | `pg_restore` finished without an error; 2 of 2 object references found in the snapshot |
| Table comparison | 135 tables compared, 0 differences in row counts |
| Measured restore time (RTO) of the drill | 12 seconds for a database of this size (the real RTO depends on the size of the production data and must be measured on a copy of it) |
| Refusals checked by hand | target equal to `DATABASE_URL` refused; non-empty target refused |
| Automated checks | `pnpm test:backup-restore` covers metadata, a snapshot with a missing object, a missing or wrong target name, a target equal to the source, a protected host, a non-empty target, a newer backup into an older server, the same source and target folder, and the backup age alert |

## Not covered by this drill

- PostgreSQL 18 (the Railway image) was not used: the local server is 16. The guard refuses a backup from a newer major version than the target, so restore a production backup only into PostgreSQL 18 or newer.
- MinIO was replaced by a folder; the S3 path (`BACKUP_S3_URI`, `RESTORE_S3_URI`) is unchanged code that was not run here.
- The production restore time, the off-Railway copy and the backup alert in a monitor need a bucket outside Railway and a worker; see the runbook.

## Railway production on 2026-12-23

Before the step: Postgres had one manual backup (13.12.2026), minio and Redis had none, no schedule on any volume. On 23.12.2026 the owner asked to enable the schedules; Railway answered that backups and schedules are available only for Pro workspaces and the workspace is on the Hobby plan, so nothing was changed in production. Options are in the runbook (switch to Pro, or the encrypted copy outside Railway).
