CREATE TABLE "longread_block_comments" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "document_id" UUID NOT NULL,
  "block_id" UUID NOT NULL,
  "author_id" UUID NOT NULL,
  "text" VARCHAR(2000) NOT NULL,
  "resolved_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "longread_block_comments_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "longread_block_comments_document_id_created_at_idx" ON "longread_block_comments"("document_id", "created_at");
CREATE INDEX "longread_block_comments_organization_id_idx" ON "longread_block_comments"("organization_id");
CREATE INDEX "longread_block_comments_author_id_idx" ON "longread_block_comments"("author_id");
ALTER TABLE "longread_block_comments" ADD CONSTRAINT "longread_block_comments_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "longread_block_comments" ADD CONSTRAINT "longread_block_comments_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "longread_documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "longread_block_comments" ADD CONSTRAINT "longread_block_comments_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
