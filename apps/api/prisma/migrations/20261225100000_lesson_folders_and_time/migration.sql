-- Stage 28.3: the task list keeps folders (the shared `library_folders` table with the new scope `lesson`) and the time of a task.
ALTER TABLE "lessons" ADD COLUMN "duration_minutes" INTEGER;
ALTER TABLE "lessons" ADD COLUMN "folder_id" UUID;
ALTER TABLE "lessons"
  ADD CONSTRAINT "lessons_organization_id_folder_id_fkey"
  FOREIGN KEY ("organization_id", "folder_id") REFERENCES "library_folders"("organization_id", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "lessons_organization_id_folder_id_idx" ON "lessons"("organization_id", "folder_id");

ALTER TABLE "library_folders" DROP CONSTRAINT IF EXISTS "library_folders_scope_check";
ALTER TABLE "library_folders" ADD CONSTRAINT "library_folders_scope_check" CHECK ("scope" IN ('course', 'assignment', 'material', 'longread', 'lesson'));
