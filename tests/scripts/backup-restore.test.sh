#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/bin" "$tmp/source-objects/nested" "$tmp/restored-objects"
printf secret > "$tmp/passphrase"
printf 'course material\n' > "$tmp/source-objects/nested/lesson.txt"

cat > "$tmp/bin/pg_dump" <<'EOF'
#!/usr/bin/env bash
for arg in "$@"; do [[ "$arg" == --file=* ]] && output="${arg#--file=}"; done
printf 'logical database backup\n' > "$output"
EOF
cat > "$tmp/bin/pg_restore" <<'EOF'
#!/usr/bin/env bash
cp "${*: -1}" "$FAKE_RESTORED_DATABASE"
EOF
cat > "$tmp/bin/psql" <<'EOF'
#!/usr/bin/env bash
case "$*" in
  *server_version_num*) echo "${FAKE_PG_VERSION:-160015}" ;;
  *_prisma_migrations*) echo 20261224200000_accounts_and_spaces ;;
  *information_schema.tables*) echo "${FAKE_TABLE_COUNT:-0}" ;;
  *) printf '%s\n' "${FAKE_OBJECT_KEY:-nested/lesson.txt}" ;;
esac
EOF
cat > "$tmp/bin/gpg" <<'EOF'
#!/usr/bin/env bash
while (($#)); do
  case "$1" in --output) output="$2"; shift 2;; --decrypt) decrypt=1; shift;; --symmetric) symmetric=1; shift;; *) input="$1"; shift;; esac
done
cp "$input" "$output"
EOF
chmod +x "$tmp/bin"/*
export PATH="$tmp/bin:$PATH" FAKE_RESTORED_DATABASE="$tmp/restored.dump"

DATABASE_URL=postgres://source BACKUP_OBJECTS_DIR="$tmp/source-objects" BACKUP_RELEASE_SHA=abc1234 \
  BACKUP_PASSPHRASE_FILE="$tmp/passphrase" BACKUP_OUTPUT="$tmp/backup.gpg" \
  "$root/scripts/backup/create-backup.sh"

metadata="$(tar -xOf "$tmp/backup.gpg" ./metadata.env)"
grep -q '^BACKUP_FORMAT_VERSION=2$' <<< "$metadata"
grep -q '^RELEASE_SHA=abc1234$' <<< "$metadata"
grep -q '^MIGRATION_HEAD=20261224200000_accounts_and_spaces$' <<< "$metadata"
grep -q '^SOURCE_PG_VERSION_NUM=160015$' <<< "$metadata"

if FAKE_OBJECT_KEY=missing-object.txt DATABASE_URL=postgres://source BACKUP_OBJECTS_DIR="$tmp/source-objects" \
  BACKUP_PASSPHRASE_FILE="$tmp/passphrase" BACKUP_OUTPUT="$tmp/bad.gpg" \
  "$root/scripts/backup/create-backup.sh" >/dev/null 2>&1; then
  echo 'backup accepted a database that points to an object missing from the snapshot' >&2
  exit 1
fi

RESTORE_DATABASE_URL=postgres://u@restore-host/restore_db RESTORE_TARGET_NAME=restore_db RESTORE_OBJECTS_DIR="$tmp/restored-objects" \
  BACKUP_PASSPHRASE_FILE="$tmp/passphrase" BACKUP_INPUT="$tmp/backup.gpg" \
  CONFIRM_DISASTER_RECOVERY=RESTORE RESTORE_HEALTHCHECK_COMMAND="test -s '$tmp/restored.dump'" \
  "$root/scripts/backup/restore-backup.sh"

cmp "$tmp/source-objects/nested/lesson.txt" "$tmp/restored-objects/nested/lesson.txt"
test -s "$tmp/restored.dump"

if RESTORE_DATABASE_URL=postgres://u@restore-host/restore_db BACKUP_PASSPHRASE_FILE="$tmp/passphrase" \
  BACKUP_INPUT="$tmp/backup.gpg" CONFIRM_DISASTER_RECOVERY=NO \
  "$root/scripts/backup/restore-backup.sh" >/dev/null 2>&1; then
  echo 'restore accepted without destructive-operation acknowledgement' >&2
  exit 1
fi

export FAKE_OBJECT_KEY=missing-object.txt
if RESTORE_DATABASE_URL=postgres://u@restore-host/restore_db RESTORE_TARGET_NAME=restore_db RESTORE_OBJECTS_DIR="$tmp/restored-objects" \
  BACKUP_PASSPHRASE_FILE="$tmp/passphrase" BACKUP_INPUT="$tmp/backup.gpg" \
  CONFIRM_DISASTER_RECOVERY=RESTORE "$root/scripts/backup/restore-backup.sh" >/dev/null 2>&1; then
  echo 'restore accepted an inconsistent database/object snapshot' >&2
  exit 1
fi
unset FAKE_OBJECT_KEY

# The restore guard: every unsafe target is refused before anything is changed.
refused() {
  local why="$1"; shift
  if env RESTORE_OBJECTS_DIR="$tmp/restored-objects" BACKUP_PASSPHRASE_FILE="$tmp/passphrase" BACKUP_INPUT="$tmp/backup.gpg" \
    CONFIRM_DISASTER_RECOVERY=RESTORE "$@" "$root/scripts/backup/restore-backup.sh" >/dev/null 2>&1; then
    echo "restore was accepted: $why" >&2
    exit 1
  fi
}
safe=(RESTORE_DATABASE_URL=postgres://u@restore-host/restore_db RESTORE_TARGET_NAME=restore_db)
refused 'no typed target name' RESTORE_DATABASE_URL=postgres://u@restore-host/restore_db
refused 'wrong typed target name' RESTORE_DATABASE_URL=postgres://u@restore-host/restore_db RESTORE_TARGET_NAME=other
refused 'target equals DATABASE_URL' "${safe[@]}" DATABASE_URL=postgres://u@restore-host/restore_db
refused 'target equals SOURCE_DATABASE_URL' "${safe[@]}" SOURCE_DATABASE_URL=postgres://u@restore-host/restore_db
refused 'protected host' RESTORE_DATABASE_URL=postgres://u@db.railway.internal/restore_db RESTORE_TARGET_NAME=restore_db
refused 'non-empty target' "${safe[@]}" FAKE_TABLE_COUNT=7
refused 'newer backup into an older server' "${safe[@]}" FAKE_PG_VERSION=150004
refused 'restore directory equals the source directory' "${safe[@]}" SOURCE_OBJECTS_DIR="$tmp/restored-objects"

# Backup age: a fresh artifact passes, an old one and an empty folder fail.
mkdir "$tmp/artifacts"
touch "$tmp/artifacts/lms-20261223T020000Z.tar.gpg"
BACKUP_DIR="$tmp/artifacts" BACKUP_NOW_EPOCH="$(date -u -d 2026-12-23T20:00:00Z +%s)" "$root/scripts/backup/check-backup-age.sh" >/dev/null
if BACKUP_DIR="$tmp/artifacts" BACKUP_NOW_EPOCH="$(date -u -d 2026-12-25T02:00:00Z +%s)" "$root/scripts/backup/check-backup-age.sh" >/dev/null; then
  echo 'a 48-hour-old backup passed the age check' >&2
  exit 1
fi
mkdir "$tmp/empty"
if BACKUP_DIR="$tmp/empty" "$root/scripts/backup/check-backup-age.sh" >/dev/null; then
  echo 'an empty backup folder passed the age check' >&2
  exit 1
fi

echo 'backup/restore tests passed'
