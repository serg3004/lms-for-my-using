#!/usr/bin/env bash
# Compares the row count of every public table in two databases (used as the restore drill health check).
set -euo pipefail

: "${SOURCE_DATABASE_URL:?is required}" "${RESTORE_DATABASE_URL:?is required}"
count() { psql "$1" -At -c "SELECT count(*) FROM \"$2\""; }

mismatches=0
tables="$(psql "$SOURCE_DATABASE_URL" -At -c "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1")"
total=0
while IFS= read -r table; do
  [[ -z "$table" ]] && continue
  total=$((total + 1))
  source_rows="$(count "$SOURCE_DATABASE_URL" "$table")"
  restored_rows="$(count "$RESTORE_DATABASE_URL" "$table")"
  if [[ "$source_rows" != "$restored_rows" ]]; then
    echo "error: $table has $source_rows rows in the source and $restored_rows after the restore" >&2
    mismatches=$((mismatches + 1))
  fi
done <<< "$tables"
printf '{"event":"tables_compared","tables":%d,"mismatches":%d}\n' "$total" "$mismatches"
[[ "$mismatches" -eq 0 ]]
