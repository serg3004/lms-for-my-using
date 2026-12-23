-- Every object-storage key that the database still points to (active rows only).
-- Used by create-backup.sh (inventory check) and restore-backup.sh (consistency check).
-- A new column that stores a storage key must be added here.
SELECT key FROM (
  SELECT object_key AS key FROM course_materials WHERE deleted_at IS NULL
  UNION SELECT quarantine_key FROM course_materials WHERE deleted_at IS NULL
  UNION SELECT logo_object_key FROM organization_themes
  UNION SELECT photo_object_key FROM users WHERE deleted_at IS NULL
  UNION SELECT photo_thumb_object_key FROM users WHERE deleted_at IS NULL
  UNION SELECT cover_object_key FROM checklists
  UNION SELECT object_key FROM checklist_photos
  UNION SELECT photo_object_key FROM checklist_item_results
  UNION SELECT object_key FROM checklist_voice_notes
) refs
WHERE key IS NOT NULL
ORDER BY key;
