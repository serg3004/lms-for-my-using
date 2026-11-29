-- PR 547: a longread can exist without a lesson. Additive: the document's lesson link becomes optional (the unique key
-- stays, a missing link is not a duplicate) and the longread remembers who created it. Nothing existing changes.
ALTER TABLE "longread_documents" ALTER COLUMN "lesson_id" DROP NOT NULL;
ALTER TABLE "longreads" ADD COLUMN "created_by" UUID;
ALTER TABLE "longreads" ADD CONSTRAINT "longreads_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
