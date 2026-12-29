ALTER TABLE "longread_documents" ADD COLUMN "publish_at" TIMESTAMPTZ, ADD COLUMN "publish_by_id" UUID;
CREATE INDEX "longread_documents_publish_at_idx" ON "longread_documents"("publish_at");
