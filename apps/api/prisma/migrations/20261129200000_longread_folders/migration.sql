-- PR 550: folders of the longread list. The longread keeps the folder it lies in (null = the root level); the tree itself is
-- the shared `library_folders` table with the new scope `longread`.
ALTER TABLE "longreads" ADD COLUMN "folder_id" UUID;
ALTER TABLE "longreads"
  ADD CONSTRAINT "longreads_organization_id_folder_id_fkey"
  FOREIGN KEY ("organization_id", "folder_id") REFERENCES "library_folders"("organization_id", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "longreads_organization_id_folder_id_idx" ON "longreads"("organization_id", "folder_id");

ALTER TABLE "library_folders" DROP CONSTRAINT IF EXISTS "library_folders_scope_check";
ALTER TABLE "library_folders" ADD CONSTRAINT "library_folders_scope_check" CHECK ("scope" IN ('course', 'assignment', 'material', 'longread'));
