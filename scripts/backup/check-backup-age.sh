#!/usr/bin/env bash
# Fails when the newest backup artifact is missing or older than BACKUP_MAX_AGE_HOURS (default 26).
# Artifact names carry their UTC time: lms-YYYYMMDDTHHMMSSZ.tar.gpg
set -euo pipefail

max_hours="${BACKUP_MAX_AGE_HOURS:-26}"
if [[ -n "${BACKUP_DIR:-}" ]]; then
  names="$(ls "$BACKUP_DIR" 2>/dev/null || true)"
elif [[ -n "${BACKUP_S3_URI:-}" ]]; then
  command -v aws >/dev/null || { echo "error: aws is required for BACKUP_S3_URI" >&2; exit 2; }
  names="$(aws s3 ls "$BACKUP_S3_URI" | awk '{print $4}')"
else
  echo "error: set BACKUP_DIR or BACKUP_S3_URI" >&2
  exit 2
fi

newest="$(printf '%s\n' "$names" | grep -E '^lms-[0-9]{8}T[0-9]{6}Z\.tar\.gpg$' | sort | tail -1 || true)"
if [[ -z "$newest" ]]; then
  printf '{"event":"backup_age","ok":false,"reason":"no backup found"}\n'
  exit 1
fi

stamp="${newest#lms-}"; stamp="${stamp%.tar.gpg}"
created="$(date -u -d "${stamp:0:4}-${stamp:4:2}-${stamp:6:2}T${stamp:9:2}:${stamp:11:2}:${stamp:13:2}Z" +%s)"
age_hours=$(( (${BACKUP_NOW_EPOCH:-$(date +%s)} - created) / 3600 ))
ok=true; [[ "$age_hours" -le "$max_hours" ]] || ok=false
printf '{"event":"backup_age","ok":%s,"newest":"%s","ageHours":%d,"maxHours":%d}\n' "$ok" "$newest" "$age_hours" "$max_hours"
[[ "$ok" == true ]]
