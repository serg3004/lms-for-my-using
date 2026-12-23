#!/usr/bin/env bash
# Refuses a restore whose target could be a live database or bucket.
# Reads only the environment of restore-backup.sh; it changes nothing.
set -euo pipefail

fail() { echo "error: $1" >&2; exit 2; }
strip_query() { printf '%s' "${1%%\?*}"; }

target="$(strip_query "$RESTORE_DATABASE_URL")"
target_db="${target##*/}"
target_host="$(printf '%s' "$target" | sed -E 's#^[a-z]+://([^@]*@)?([^:/?]+).*#\2#')"

[[ -n "${RESTORE_TARGET_NAME:-}" ]] || fail "RESTORE_TARGET_NAME is required: type the name of the database you want to overwrite ($target_db)"
[[ "$RESTORE_TARGET_NAME" == "$target_db" ]] || fail "RESTORE_TARGET_NAME ($RESTORE_TARGET_NAME) does not match the target database ($target_db)"

for live in DATABASE_URL SOURCE_DATABASE_URL PRODUCTION_DATABASE_URL; do
  value="${!live:-}"
  [[ -z "$value" ]] || [[ "$(strip_query "$value")" != "$target" ]] || fail "the restore target is the same as $live"
done

IFS=',' read -ra protected <<< "${BACKUP_PROTECTED_HOSTS:-*.railway.internal,*.rlwy.net,*.proxy.rlwy.net}"
for pattern in "${protected[@]}"; do
  # shellcheck disable=SC2053
  [[ "$target_host" != $pattern ]] || fail "the restore target host $target_host matches the protected pattern $pattern"
done

if [[ -n "${RESTORE_S3_URI:-}" ]]; then
  for live in BACKUP_S3_URI SOURCE_S3_URI PRODUCTION_S3_URI; do
    [[ "${!live:-}" != "$RESTORE_S3_URI" ]] || fail "the restore bucket is the same as $live"
  done
fi
if [[ -n "${RESTORE_OBJECTS_DIR:-}" ]]; then
  for live in BACKUP_OBJECTS_DIR SOURCE_OBJECTS_DIR; do
    [[ "${!live:-}" != "$RESTORE_OBJECTS_DIR" ]] || fail "the restore directory is the same as $live"
  done
fi

tables="$(psql "$RESTORE_DATABASE_URL" -At -c "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'")"
if [[ "$tables" != 0 && "${RESTORE_ALLOW_NONEMPTY:-}" != 1 ]]; then
  fail "the target database already holds $tables tables: restore only into an empty database (or set RESTORE_ALLOW_NONEMPTY=1 for a drill)"
fi
